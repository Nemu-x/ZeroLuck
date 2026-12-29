//! Nine Men's Morris, ZeroLuck standard ruleset 1.0.
//!
//! * A mill closed by an action grants exactly one capture, even if two close at once.
//! * A piece in a mill may be captured only if every opposing piece is in a mill.
//! * With an empty reserve and three pieces, a player may fly (unless disabled).
//! * A player with an empty reserve loses with two pieces or with no legal move.
//! * Draw: third occurrence of a position, or 100 turns in a row without a capture
//!   once both reserves are empty.
//!
//! Points are numbered clockwise from the top-left corner: outer ring 0-7,
//! middle ring 8-15, inner ring 16-23.

mod eval;

use game_core::{Game, GameError, Outcome, Player, mix};

pub const POINTS: usize = 24;
pub const PIECES: u8 = 9;
pub const QUIET_LIMIT: u16 = 100;
const ALL: u32 = (1 << POINTS) - 1;

const NAMES: [&str; POINTS] = [
    "a7", "d7", "g7", "g4", "g1", "d1", "a1", "a4", "b6", "d6", "f6", "f4", "f2", "d2", "b2", "b4",
    "c5", "d5", "e5", "e4", "e3", "d3", "c3", "c4",
];

pub const MILLS: [u32; 16] = {
    let mut m = [0; 16];
    let mut i = 0;
    while i < 12 {
        let (ring, k) = (i / 4 * 8, i % 4 * 2);
        m[i] = 1 << (ring + k) | 1 << (ring + k + 1) | 1 << (ring + (k + 2) % 8);
        i += 1;
    }
    while i < 16 {
        let k = (i - 12) * 2 + 1;
        m[i] = 1 << k | 1 << (k + 8) | 1 << (k + 16);
        i += 1;
    }
    m
};

pub const ADJACENT: [u32; POINTS] = {
    let mut a = [0; POINTS];
    let mut p = 0;
    while p < POINTS {
        let (ring, k) = (p / 8, p % 8);
        a[p] = 1 << (ring * 8 + (k + 1) % 8) | 1 << (ring * 8 + (k + 7) % 8);
        if k % 2 == 1 {
            if ring > 0 {
                a[p] |= 1 << (p - 8);
            }
            if ring < 2 {
                a[p] |= 1 << (p + 8);
            }
        }
        p += 1;
    }
    a
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Move {
    Place(u8),
    Slide(u8, u8),
    Capture(u8),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Config {
    pub flying: bool,
}
impl Default for Config {
    fn default() -> Self {
        Self { flying: true }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Core {
    pieces: [u32; 2],
    reserve: [u8; 2],
    side: Player,
    capturing: bool,
    quiet: u16,
    /// Index in `history` of the first position after the last irreversible action.
    since: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Morris {
    config: Config,
    core: Core,
    history: Vec<u64>,
}

pub struct Undo {
    core: Core,
    history_len: usize,
}

fn bits(mut set: u32) -> impl Iterator<Item = u8> {
    std::iter::from_fn(move || {
        (set != 0).then(|| {
            let p = set.trailing_zeros() as u8;
            set &= set - 1;
            p
        })
    })
}

/// All points of `pieces` that belong to a closed mill.
pub fn milled(pieces: u32) -> u32 {
    MILLS
        .iter()
        .filter(|m| pieces & **m == **m)
        .fold(0, |acc, m| acc | m)
}

impl Morris {
    pub fn pieces(&self, p: Player) -> u32 {
        self.core.pieces[p.index()]
    }
    pub fn reserve(&self, p: Player) -> u8 {
        self.core.reserve[p.index()]
    }
    pub fn capturing(&self) -> bool {
        self.core.capturing
    }
    pub fn flying(&self, p: Player) -> bool {
        self.config.flying && self.reserve(p) == 0 && self.pieces(p).count_ones() == 3
    }
    fn empty(&self) -> u32 {
        ALL & !(self.core.pieces[0] | self.core.pieces[1])
    }

    /// Builds a position for puzzles, tutorials and tests.
    pub fn from_position(
        config: Config,
        pieces: [&[u8]; 2],
        reserve: [u8; 2],
        side: Player,
    ) -> Result<Self, GameError> {
        let mut sets = [0u32; 2];
        for (set, points) in sets.iter_mut().zip(pieces) {
            for &p in points {
                if usize::from(p) >= POINTS || *set & (1 << p) != 0 {
                    return Err(GameError::InvalidData);
                }
                *set |= 1 << p;
            }
        }
        let core = Core {
            pieces: sets,
            reserve,
            side,
            capturing: false,
            quiet: 0,
            since: 0,
        };
        let mut game = Self {
            config,
            core,
            history: vec![],
        };
        game.check()?;
        game.history.push(game.position_key());
        Ok(game)
    }

    fn check(&self) -> Result<(), GameError> {
        let c = &self.core;
        let counts_ok = (0..2).all(|i| {
            c.pieces[i] & !ALL == 0
                && c.reserve[i] <= PIECES
                && c.pieces[i].count_ones() + u32::from(c.reserve[i]) <= u32::from(PIECES)
        });
        let capture_ok = !c.capturing
            || (milled(c.pieces[c.side.index()]) != 0 && c.pieces[c.side.other().index()] != 0);
        if counts_ok && capture_ok && c.pieces[0] & c.pieces[1] == 0 {
            Ok(())
        } else {
            Err(GameError::InvalidData)
        }
    }

    fn can_move(&self, p: Player) -> bool {
        if self.reserve(p) > 0 || self.flying(p) {
            return true;
        }
        let empty = self.empty();
        bits(self.pieces(p)).any(|q| ADJACENT[usize::from(q)] & empty != 0)
    }

    fn end_turn(&mut self) {
        self.core.capturing = false;
        self.core.side = self.core.side.other();
        self.history.push(self.position_key());
    }
}

impl Game for Morris {
    type Move = Move;
    type Config = Config;
    type Undo = Undo;

    const ID: &'static str = "morris";
    const RULESET_VERSION: &'static str = "1.0";

    fn new(config: Config) -> Self {
        Self::from_position(config, [&[], &[]], [PIECES; 2], Player::First)
            .expect("the initial position is valid")
    }

    fn current_player(&self) -> Player {
        self.core.side
    }

    fn legal_moves(&self, out: &mut Vec<Move>) {
        if self.outcome() != Outcome::Ongoing {
            return;
        }
        let me = self.core.side;
        if self.core.capturing {
            let theirs = self.pieces(me.other());
            let free = theirs & !milled(theirs);
            out.extend(bits(if free != 0 { free } else { theirs }).map(Move::Capture));
        } else if self.reserve(me) > 0 {
            out.extend(bits(self.empty()).map(Move::Place));
        } else {
            let (empty, flying) = (self.empty(), self.flying(me));
            for from in bits(self.pieces(me)) {
                let to = if flying {
                    empty
                } else {
                    empty & ADJACENT[usize::from(from)]
                };
                out.extend(bits(to).map(|t| Move::Slide(from, t)));
            }
        }
    }

    fn make(&mut self, mv: Move) -> Undo {
        let undo = Undo {
            core: self.core,
            history_len: self.history.len(),
        };
        let me = self.core.side.index();
        let landed = match mv {
            Move::Place(p) => {
                self.core.pieces[me] |= 1 << p;
                self.core.reserve[me] -= 1;
                self.core.quiet = 0;
                self.core.since = self.history.len() as u32;
                p
            }
            Move::Slide(from, to) => {
                self.core.pieces[me] ^= 1 << from | 1 << to;
                self.core.quiet += 1;
                to
            }
            Move::Capture(p) => {
                self.core.pieces[1 - me] &= !(1 << p);
                self.core.quiet = 0;
                self.core.since = self.history.len() as u32;
                self.end_turn();
                return undo;
            }
        };
        if milled(self.core.pieces[me]) & (1 << landed) != 0 && self.core.pieces[1 - me] != 0 {
            self.core.capturing = true;
        } else {
            self.end_turn();
        }
        undo
    }

    fn unmake(&mut self, undo: Undo) {
        self.core = undo.core;
        self.history.truncate(undo.history_len);
    }

    fn outcome(&self) -> Outcome {
        if self.core.capturing {
            return Outcome::Ongoing;
        }
        let me = self.core.side;
        if self.reserve(me) == 0 && self.pieces(me).count_ones() < 3 {
            return Outcome::Win(me.other(), "pieces");
        }
        if !self.can_move(me) {
            return Outcome::Win(me.other(), "blocked");
        }
        if self.core.quiet >= QUIET_LIMIT {
            return Outcome::Draw("quiet");
        }
        let key = self.history.last();
        let seen = self.history[self.core.since as usize..]
            .iter()
            .filter(|k| Some(*k) == key);
        if seen.count() >= 3 {
            return Outcome::Draw("repetition");
        }
        Outcome::Ongoing
    }

    fn position_key(&self) -> u64 {
        let c = &self.core;
        let board = u64::from(c.pieces[0]) | u64::from(c.pieces[1]) << 24;
        let rest = u64::from(c.reserve[0])
            | u64::from(c.reserve[1]) << 4
            | (c.side.index() as u64) << 8
            | u64::from(c.capturing) << 9
            | u64::from(self.config.flying) << 10;
        mix(board | rest << 48)
    }

    fn is_repeated(&self) -> bool {
        if self.core.capturing {
            return false;
        }
        let Some((last, earlier)) = self.history[self.core.since as usize..].split_last() else {
            return false;
        };
        earlier.contains(last)
    }

    fn encode_move(mv: Move) -> u32 {
        match mv {
            Move::Place(p) => u32::from(p),
            Move::Slide(a, b) => 1 << 10 | u32::from(a) << 5 | u32::from(b),
            Move::Capture(p) => 2 << 10 | u32::from(p),
        }
    }

    fn decode_move(code: u32) -> Option<Move> {
        let (a, b) = ((code >> 5 & 31) as u8, (code & 31) as u8);
        if usize::from(a) >= POINTS || usize::from(b) >= POINTS {
            return None;
        }
        match code >> 10 {
            0 if a == 0 => Some(Move::Place(b)),
            1 => Some(Move::Slide(a, b)),
            2 if a == 0 => Some(Move::Capture(b)),
            _ => None,
        }
    }

    fn notation(mv: Move) -> String {
        let n = |p: u8| NAMES[usize::from(p)];
        match mv {
            Move::Place(p) => n(p).to_owned(),
            Move::Slide(a, b) => format!("{}-{}", n(a), n(b)),
            Move::Capture(p) => format!("x{}", n(p)),
        }
    }

    fn serialize(&self) -> Vec<u8> {
        let c = &self.core;
        let mut out = vec![1, u8::from(self.config.flying)];
        out.extend(c.pieces[0].to_le_bytes());
        out.extend(c.pieces[1].to_le_bytes());
        out.extend(c.reserve);
        out.extend([c.side.index() as u8, u8::from(c.capturing)]);
        out.extend(c.quiet.to_le_bytes());
        // Older positions can never repeat, so only the reversible tail matters.
        for key in &self.history[c.since as usize..] {
            out.extend(key.to_le_bytes());
        }
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        const HEAD: usize = 16;
        let bad = GameError::InvalidData;
        if data.len() < HEAD || !(data.len() - HEAD).is_multiple_of(8) || data[0] != 1 {
            return Err(bad);
        }
        let flag = |b: u8| if b < 2 { Ok(b == 1) } else { Err(bad) };
        let word = |i: usize| u32::from_le_bytes([data[i], data[i + 1], data[i + 2], data[i + 3]]);
        let core = Core {
            pieces: [word(2), word(6)],
            reserve: [data[10], data[11]],
            side: if flag(data[12])? {
                Player::Second
            } else {
                Player::First
            },
            capturing: flag(data[13])?,
            quiet: u16::from_le_bytes([data[14], data[15]]),
            since: 0,
        };
        let history: Vec<u64> = data[HEAD..]
            .chunks_exact(8)
            .map(|c| u64::from_le_bytes(c.try_into().expect("chunks of eight")))
            .collect();
        let game = Self {
            config: Config {
                flying: flag(data[1])?,
            },
            core,
            history,
        };
        game.check()?;
        let tail_ok = game.core.capturing || game.history.last() == Some(&game.position_key());
        if core.quiet > QUIET_LIMIT || game.history.len() > usize::from(QUIET_LIMIT) + 1 || !tail_ok
        {
            return Err(bad);
        }
        Ok(game)
    }
}
