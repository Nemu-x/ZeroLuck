//! Bagh-Chal ("tigers and goats"), ZeroLuck ruleset 1.0.
//!
//! * Four tigers start on the corners, twenty goats start in hand. Goats move first
//!   and are [`Player::First`]; tigers are [`Player::Second`].
//! * Goats enter one per turn. No goat on the board moves until all twenty have entered.
//! * A tiger steps along a line or jumps one adjacent goat along a line to the empty
//!   point right behind it. One jump per turn, never compulsory.
//! * Tigers win with the fifth captured goat, or if goats must step and cannot.
//! * Goats win when no tiger can step or jump.
//! * Draw: third occurrence of a position, or 100 turns in a row (both sides counted)
//!   without a placement or a capture.
//!
//! Points are numbered row by row from a1 (0) to e5 (24); a1 is the bottom left corner.
//! See `docs/games/bagh-chal.md` for sources.

mod eval;

use game_core::{Game, GameError, Outcome, Player, mix};

pub const SIZE: usize = 5;
pub const POINTS: usize = SIZE * SIZE;
pub const TIGERS: u8 = 4;
pub const GOATS: u8 = 20;
pub const CAPTURES_TO_WIN: u8 = 5;
pub const QUIET_LIMIT: u8 = 100;
const ALL: u32 = (1 << POINTS) - 1;
const CORNERS: u32 = 1 | 1 << 4 | 1 << 20 | 1 << 24;

/// Points exactly `distance` steps away in a straight line. Diagonals are drawn
/// only through points whose row and column add up to an even number.
const fn lines(distance: i32) -> [u32; POINTS] {
    let size = SIZE as i32;
    let mut table = [0; POINTS];
    let mut p = 0;
    while p < POINTS as i32 {
        let (row, col) = (p / size, p % size);
        let mut d = 0;
        while d < 9 {
            let (dr, dc) = (d / 3 - 1, d % 3 - 1);
            let (r, c) = (row + dr * distance, col + dc * distance);
            let drawn = dr == 0 || dc == 0 || (row + col) % 2 == 0;
            if d != 4 && drawn && r >= 0 && r < size && c >= 0 && c < size {
                table[p as usize] |= 1 << (r * size + c);
            }
            d += 1;
        }
        p += 1;
    }
    table
}

/// Points one step away along a board line.
pub const ADJACENT: [u32; POINTS] = lines(1);
/// Points a jump can land on. The jumped point is [`between`] the two ends.
pub const LANDINGS: [u32; POINTS] = lines(2);

/// The point a jump passes over.
pub const fn between(from: u8, to: u8) -> u8 {
    (from + to) / 2
}

/// Coordinate of a point, such as `c3`.
pub fn point_name(p: u8) -> String {
    let size = SIZE as u8;
    format!(
        "{}{}",
        char::from(b'a' + p % size),
        char::from(b'1' + p / size)
    )
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Move {
    /// A goat enters the board.
    Place(u8),
    /// A tiger, or a goat once all have entered, moves to a neighbouring point.
    Step(u8, u8),
    /// A tiger captures the goat [`between`] the two points.
    Jump(u8, u8),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Core {
    tigers: u32,
    goats: u32,
    reserve: u8,
    side: Player,
    /// Steps since the last placement or capture.
    quiet: u8,
    /// Index in `history` of the first position after the last irreversible action.
    since: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BaghChal {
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

/// Every point next to at least one point of `set`.
fn neighbours(set: u32) -> u32 {
    bits(set).fold(0, |acc, p| acc | ADJACENT[usize::from(p)])
}

impl BaghChal {
    pub fn tigers(&self) -> u32 {
        self.core.tigers
    }
    pub fn goats(&self) -> u32 {
        self.core.goats
    }
    /// Goats that have not entered the board yet.
    pub fn reserve(&self) -> u8 {
        self.core.reserve
    }
    pub fn captured(&self) -> u8 {
        GOATS - self.core.reserve - self.core.goats.count_ones() as u8
    }
    /// Tigers that can neither step nor jump right now.
    pub fn trapped_tigers(&self) -> u32 {
        bits(self.core.tigers)
            .filter(|&t| !self.tiger_can_move(t))
            .fold(0, |acc, t| acc | 1 << t)
    }
    fn empty(&self) -> u32 {
        ALL & !(self.core.tigers | self.core.goats)
    }

    /// Landing points of every capture available to the tiger on `from`.
    fn jumps(&self, from: u8) -> impl Iterator<Item = u8> {
        let goats = self.core.goats;
        bits(LANDINGS[usize::from(from)] & self.empty())
            .filter(move |&to| goats & (1 << between(from, to)) != 0)
    }

    fn tiger_can_move(&self, t: u8) -> bool {
        ADJACENT[usize::from(t)] & self.empty() != 0 || self.jumps(t).next().is_some()
    }

    /// Builds a position for puzzles, tutorials and tests. Goats that are neither on
    /// the board nor in `reserve` count as captured.
    pub fn from_position(
        tigers: &[u8],
        goats: &[u8],
        reserve: u8,
        side: Player,
    ) -> Result<Self, GameError> {
        let mut sets = [0u32; 2];
        for (set, points) in sets.iter_mut().zip([tigers, goats]) {
            for &p in points {
                if usize::from(p) >= POINTS || *set & (1 << p) != 0 {
                    return Err(GameError::InvalidData);
                }
                *set |= 1 << p;
            }
        }
        let core = Core {
            tigers: sets[0],
            goats: sets[1],
            reserve,
            side,
            quiet: 0,
            since: 0,
        };
        let mut game = Self {
            core,
            history: vec![],
        };
        game.check()?;
        game.history.push(game.position_key());
        Ok(game)
    }

    fn check(&self) -> Result<(), GameError> {
        let c = &self.core;
        let known = u32::from(c.reserve) + c.goats.count_ones();
        let ok = (c.tigers | c.goats) & !ALL == 0
            && c.tigers & c.goats == 0
            && c.tigers.count_ones() == u32::from(TIGERS)
            && known <= u32::from(GOATS)
            && known >= u32::from(GOATS - CAPTURES_TO_WIN)
            && c.quiet <= QUIET_LIMIT
            // While goats are entering, at most one step separates two placements.
            && (c.reserve == 0 || c.quiet <= 1);
        if ok {
            Ok(())
        } else {
            Err(GameError::InvalidData)
        }
    }
}

impl Game for BaghChal {
    type Move = Move;
    type Config = ();
    type Undo = Undo;

    const ID: &'static str = "bagh-chal";
    const RULESET_VERSION: &'static str = "1.0";

    fn new((): ()) -> Self {
        let corners: Vec<u8> = bits(CORNERS).collect();
        Self::from_position(&corners, &[], GOATS, Player::First)
            .expect("the initial position is valid")
    }

    fn current_player(&self) -> Player {
        self.core.side
    }

    fn legal_moves(&self, out: &mut Vec<Move>) {
        if self.outcome() != Outcome::Ongoing {
            return;
        }
        let empty = self.empty();
        let movers = match self.core.side {
            Player::First if self.core.reserve > 0 => {
                out.extend(bits(empty).map(Move::Place));
                return;
            }
            Player::First => self.core.goats,
            Player::Second => {
                for from in bits(self.core.tigers) {
                    out.extend(self.jumps(from).map(|to| Move::Jump(from, to)));
                }
                self.core.tigers
            }
        };
        for from in bits(movers) {
            let to = ADJACENT[usize::from(from)] & empty;
            out.extend(bits(to).map(|to| Move::Step(from, to)));
        }
    }

    fn make(&mut self, mv: Move) -> Undo {
        let undo = Undo {
            core: self.core,
            history_len: self.history.len(),
        };
        let c = &mut self.core;
        match mv {
            Move::Place(p) => {
                c.goats |= 1 << p;
                c.reserve -= 1;
            }
            Move::Step(from, to) => {
                let movers = match c.side {
                    Player::First => &mut c.goats,
                    Player::Second => &mut c.tigers,
                };
                *movers ^= 1 << from | 1 << to;
            }
            Move::Jump(from, to) => {
                c.tigers ^= 1 << from | 1 << to;
                c.goats ^= 1 << between(from, to);
            }
        }
        if matches!(mv, Move::Step(..)) {
            c.quiet += 1;
        } else {
            c.quiet = 0;
            c.since = self.history.len() as u32;
        }
        c.side = c.side.other();
        self.history.push(self.position_key());
        undo
    }

    fn unmake(&mut self, undo: Undo) {
        self.core = undo.core;
        self.history.truncate(undo.history_len);
    }

    fn outcome(&self) -> Outcome {
        let c = &self.core;
        if self.captured() >= CAPTURES_TO_WIN {
            return Outcome::Win(Player::Second, "captures");
        }
        if !bits(c.tigers).any(|t| self.tiger_can_move(t)) {
            return Outcome::Win(Player::First, "trapped");
        }
        if c.side == Player::First && c.reserve == 0 && neighbours(self.empty()) & c.goats == 0 {
            return Outcome::Win(Player::Second, "blocked");
        }
        if c.quiet >= QUIET_LIMIT {
            return Outcome::Draw("quiet");
        }
        // A third occurrence takes at least eight steps.
        if c.quiet >= 8 {
            let key = self.history.last();
            let seen = self.history[c.since as usize..]
                .iter()
                .filter(|k| Some(*k) == key);
            if seen.count() >= 3 {
                return Outcome::Draw("repetition");
            }
        }
        Outcome::Ongoing
    }

    /// Board, reserve and side to move fit into 56 bits and `mix` is a bijection, so
    /// two different positions never share a key.
    fn position_key(&self) -> u64 {
        let c = &self.core;
        mix(u64::from(c.tigers)
            | u64::from(c.goats) << 25
            | u64::from(c.reserve) << 50
            | (c.side.index() as u64) << 55)
    }

    fn is_repeated(&self) -> bool {
        let tail = &self.history[self.core.since as usize..];
        tail.split_last()
            .is_some_and(|(last, earlier)| earlier.contains(last))
    }

    fn encode_move(mv: Move) -> u32 {
        match mv {
            Move::Place(p) => u32::from(p),
            Move::Step(a, b) => 1 << 10 | u32::from(a) << 5 | u32::from(b),
            Move::Jump(a, b) => 2 << 10 | u32::from(a) << 5 | u32::from(b),
        }
    }

    fn decode_move(code: u32) -> Option<Move> {
        let (a, b) = ((code >> 5 & 31) as u8, (code & 31) as u8);
        if usize::from(a) >= POINTS || usize::from(b) >= POINTS {
            return None;
        }
        let joined = |table: &[u32; POINTS]| table[usize::from(a)] & (1 << b) != 0;
        match code >> 10 {
            0 if a == 0 => Some(Move::Place(b)),
            1 if joined(&ADJACENT) => Some(Move::Step(a, b)),
            2 if joined(&LANDINGS) => Some(Move::Jump(a, b)),
            _ => None,
        }
    }

    fn notation(mv: Move) -> String {
        match mv {
            Move::Place(p) => point_name(p),
            Move::Step(a, b) => format!("{}-{}", point_name(a), point_name(b)),
            Move::Jump(a, b) => format!("{}x{}", point_name(a), point_name(b)),
        }
    }

    fn serialize(&self) -> Vec<u8> {
        let c = &self.core;
        let mut out = vec![1];
        out.extend(c.tigers.to_le_bytes());
        out.extend(c.goats.to_le_bytes());
        out.extend([c.reserve, c.side.index() as u8, c.quiet]);
        // Older positions can never repeat, so only the reversible tail matters.
        for key in &self.history[c.since as usize..] {
            out.extend(key.to_le_bytes());
        }
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        const HEAD: usize = 12;
        let bad = GameError::InvalidData;
        if data.len() < HEAD || data[0] != 1 {
            return Err(bad);
        }
        let word = |i: usize| u32::from_le_bytes([data[i], data[i + 1], data[i + 2], data[i + 3]]);
        let core = Core {
            tigers: word(1),
            goats: word(5),
            reserve: data[9],
            side: match data[10] {
                0 => Player::First,
                1 => Player::Second,
                _ => return Err(bad),
            },
            quiet: data[11],
            since: 0,
        };
        // The tail holds the position after the last irreversible action and one per step.
        if data.len() != HEAD + 8 * (usize::from(core.quiet) + 1) {
            return Err(bad);
        }
        let history = data[HEAD..]
            .chunks_exact(8)
            .map(|c| u64::from_le_bytes(c.try_into().expect("chunks of eight")))
            .collect();
        let game = Self { core, history };
        game.check()?;
        if game.history.last() != Some(&game.position_key()) {
            return Err(bad);
        }
        Ok(game)
    }
}
