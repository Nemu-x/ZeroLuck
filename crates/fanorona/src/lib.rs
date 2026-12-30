//! Fanorona-Tsivy on the 9x5 board, ZeroLuck standard ruleset 1.0.
//!
//! * A step captures one unbroken enemy line, by approach or by withdrawal, never both.
//! * Capturing is mandatory; going on with the same piece afterwards is optional.
//! * Within a turn the piece never revisits a point and never makes two steps in a
//!   row in the same direction.
//! * A player with no pieces or with no legal move loses.
//! * Draw: third occurrence of a position, or 100 turns in a row without a capture.
//!
//! Points are numbered row by row from `a1` = 0 to `i5` = 44. The first player
//! starts on rows 1 and 2. Sources and alternatives: `docs/games/fanorona.md`.

mod board;
mod eval;

pub use board::{Capture, Lines, STRONG, adjacent, bits, shift};
pub use eval::{EVAL_LIMIT, Weights, evaluate_with};

use board::{ALL, direction, line};
use game_core::{Game, GameError, Outcome, Player, mix};

pub const FILES: usize = 9;
pub const RANKS: usize = 5;
pub const POINTS: usize = FILES * RANKS;
pub const PIECES: u32 = 22;
pub const QUIET_LIMIT: u16 = 100;

const START: [u64; 2] = {
    let rows = (1 << (2 * FILES)) - 1;
    // Middle row, a to i: second, first, second, first, empty, second, first, second, first.
    let row3 = 2 * FILES;
    [
        rows | 0b1_0100_1010 << row3,
        rows << (3 * FILES) | 0b0_1010_0101 << row3,
    ]
};

/// Every variant that moves holds the source and target points.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Move {
    /// A step without capture, legal only when the player has no capture.
    Paika(u8, u8),
    /// A step that captures the line in front of the piece.
    Approach(u8, u8),
    /// A step that captures the line behind the piece.
    Withdraw(u8, u8),
    /// Ends a capture sequence that could go on.
    End,
}

/// The board and the unfinished sequence, without history.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Core {
    pieces: [u64; 2],
    side: Player,
    /// Points used in this turn, the current one included. Zero between turns.
    visited: u64,
    /// The moving piece and its last direction. Zero between turns.
    piece: u8,
    dir: u8,
    quiet: u16,
    /// Index in `history` of the first position after the last capture.
    since: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fanorona {
    core: Core,
    history: Vec<u64>,
}

pub struct Undo {
    core: Core,
    history_len: usize,
}

impl Core {
    fn mine(&self) -> u64 {
        self.pieces[self.side.index()]
    }
    fn theirs(&self) -> u64 {
        self.pieces[self.side.other().index()]
    }
    fn empty(&self) -> u64 {
        ALL & !(self.pieces[0] | self.pieces[1])
    }
    fn in_sequence(&self) -> bool {
        self.visited != 0
    }

    /// Captures open to the player on move, the sequence rules included.
    fn lines(&self) -> Lines {
        if self.in_sequence() {
            Lines::new(
                1 << self.piece,
                self.theirs(),
                self.empty() & !self.visited,
                Some(self.dir),
            )
        } else {
            Lines::new(self.mine(), self.theirs(), self.empty(), None)
        }
    }

    /// The longest captured lines first, which is a good order for searching.
    fn captures_by_size(&self, lines: &Lines) -> Vec<Capture> {
        let enemy = self.theirs();
        let mut steps: Vec<Capture> = lines.iter().collect();
        steps.sort_by_key(|s| std::cmp::Reverse(s.cleared(enemy).count_ones()));
        steps
    }

    /// Applies a legal action to the board. Returns true if the turn is over.
    fn step(&mut self, mv: Move) -> bool {
        let (me, foe) = (self.side.index(), self.side.other().index());
        let (from, to, approach) = match mv {
            Move::Paika(from, to) => {
                self.pieces[me] ^= 1 << from | 1 << to;
                self.quiet += 1;
                return self.end_turn();
            }
            Move::End => return self.end_turn(),
            Move::Approach(from, to) => (from, to, true),
            Move::Withdraw(from, to) => (from, to, false),
        };
        let dir = direction(from, to).expect("a legal step follows a line");
        self.pieces[me] ^= 1 << from | 1 << to;
        self.pieces[foe] &= !if approach {
            line(self.pieces[foe], to, dir)
        } else {
            line(self.pieces[foe], from, dir ^ 4)
        };
        self.visited |= 1 << from | 1 << to;
        self.piece = to;
        self.dir = dir;
        self.quiet = 0;
        if self.lines().any() {
            false
        } else {
            self.end_turn()
        }
    }

    fn end_turn(&mut self) -> bool {
        self.visited = 0;
        self.piece = 0;
        self.dir = 0;
        self.side = self.side.other();
        true
    }

    fn check(&self) -> Result<(), GameError> {
        let [a, b] = self.pieces;
        let mut ok = (a | b) & !ALL == 0
            && a & b == 0
            && a.count_ones() <= PIECES
            && b.count_ones() <= PIECES
            // Only the player on move can have lost the last piece.
            && self.theirs() != 0
            && self.quiet <= QUIET_LIMIT;
        if self.in_sequence() {
            ok = ok
                && self.visited & !ALL == 0
                && usize::from(self.piece) < POINTS
                && self.dir < 8
                && self.quiet == 0
                && self.mine() & (1 << self.piece) != 0
                && self.theirs().count_ones() < PIECES;
            if ok {
                let here = 1u64 << self.piece;
                let back = shift(here, self.dir ^ 4);
                ok = self.visited & here != 0
                    && (self.dir.is_multiple_of(2) || here & STRONG != 0)
                    && self.visited & back != 0
                    && self.visited & !here & !self.empty() == 0
                    && self.lines().any();
            }
        } else {
            ok = ok && self.piece == 0 && self.dir == 0;
        }
        if ok {
            Ok(())
        } else {
            Err(GameError::InvalidData)
        }
    }
}

impl Fanorona {
    /// Bit set of the points a player occupies.
    pub fn pieces(&self, p: Player) -> u64 {
        self.core.pieces[p.index()]
    }
    /// The piece that may go on capturing, if a sequence is unfinished.
    pub fn moving_piece(&self) -> Option<u8> {
        self.core.in_sequence().then_some(self.core.piece)
    }
    /// Points the moving piece has used in this turn, its own point included.
    pub fn visited(&self) -> u64 {
        self.core.visited
    }
    /// Direction of the last step of an unfinished sequence: 0 east, then
    /// counter-clockwise in eighths of a circle.
    pub fn last_direction(&self) -> Option<u8> {
        self.core.in_sequence().then_some(self.core.dir)
    }
    /// Turns in a row without a capture.
    pub fn quiet_turns(&self) -> u16 {
        self.core.quiet
    }

    /// Points a legal capturing step would clear. `None` for any other action.
    pub fn captured_by(&self, mv: Move) -> Option<u64> {
        let mut moves = Vec::new();
        self.legal_moves(&mut moves);
        if !moves.contains(&mv) || matches!(mv, Move::Paika(..) | Move::End) {
            return None;
        }
        let mut after = self.core;
        let foe = self.core.side.other().index();
        after.step(mv);
        Some(self.core.pieces[foe] & !after.pieces[foe])
    }

    /// Builds a position at the start of a turn, for puzzles, tutorials and tests.
    pub fn from_position(pieces: [u64; 2], side: Player) -> Result<Self, GameError> {
        let core = Core {
            pieces,
            side,
            visited: 0,
            piece: 0,
            dir: 0,
            quiet: 0,
            since: 0,
        };
        core.check()?;
        let mut game = Self {
            core,
            history: vec![],
        };
        game.history.push(game.position_key());
        Ok(game)
    }

    fn tail(&self) -> &[u64] {
        &self.history[self.core.since as usize..]
    }
}

impl Game for Fanorona {
    type Move = Move;
    type Config = ();
    type Undo = Undo;

    const ID: &'static str = "fanorona";
    const RULESET_VERSION: &'static str = "1.0";

    fn new((): ()) -> Self {
        Self::from_position(START, Player::First).expect("the initial position is valid")
    }

    fn current_player(&self) -> Player {
        self.core.side
    }

    /// Ending a sequence comes first, then captures by size. Ties and paikas are
    /// ordered by direction and target.
    fn legal_moves(&self, out: &mut Vec<Move>) {
        if self.outcome() != Outcome::Ongoing {
            return;
        }
        let c = &self.core;
        if c.in_sequence() {
            out.push(Move::End);
        }
        let lines = c.lines();
        if lines.any() {
            let first = out.len();
            out.extend(c.captures_by_size(&lines).iter().map(|step| step.action()));
            // The shared search takes a first action that keeps the turn for an
            // unfinished turn and extends. Leading with one that ends the turn,
            // where there is one, stops it from chasing every capture sequence.
            let ends = |mv: &Move| {
                let mut after = *c;
                after.step(*mv)
            };
            if !c.in_sequence()
                && let Some(i) = out[first..].iter().position(ends)
            {
                out[first..=first + i].rotate_right(1);
            }
            return;
        }
        for dir in 0..8u8 {
            let targets = shift(board::movers(c.mine(), dir), dir) & c.empty();
            out.extend(bits(targets).map(|to| Move::Paika(board::back(to, dir), to)));
        }
    }

    fn make(&mut self, mv: Move) -> Undo {
        let undo = Undo {
            core: self.core,
            history_len: self.history.len(),
        };
        let over = self.core.step(mv);
        if matches!(mv, Move::Approach(..) | Move::Withdraw(..)) {
            // Pieces never come back, so older positions cannot repeat.
            self.core.since = self.history.len() as u32;
        }
        if over {
            self.history.push(self.position_key());
        }
        undo
    }

    fn unmake(&mut self, undo: Undo) {
        self.core = undo.core;
        self.history.truncate(undo.history_len);
    }

    fn outcome(&self) -> Outcome {
        let c = &self.core;
        if c.in_sequence() {
            return Outcome::Ongoing;
        }
        if c.mine() == 0 {
            return Outcome::Win(c.side.other(), "pieces");
        }
        if !board::can_step(c.mine(), c.empty()) {
            return Outcome::Win(c.side.other(), "blocked");
        }
        if c.quiet >= QUIET_LIMIT {
            return Outcome::Draw("quiet");
        }
        let tail = self.tail();
        if tail.iter().filter(|k| Some(*k) == tail.last()).count() >= 3 {
            return Outcome::Draw("repetition");
        }
        Outcome::Ongoing
    }

    fn position_key(&self) -> u64 {
        let c = &self.core;
        let first = c.pieces[0]
            | (c.side.index() as u64) << 45
            | u64::from(c.piece) << 46
            | u64::from(c.dir) << 52;
        let key = mix(mix(first) ^ c.pieces[1]);
        if c.in_sequence() {
            mix(key ^ c.visited)
        } else {
            key
        }
    }

    fn is_repeated(&self) -> bool {
        if self.core.in_sequence() {
            return false;
        }
        let Some((last, earlier)) = self.tail().split_last() else {
            return false;
        };
        earlier.contains(last)
    }

    /// Bits 12-13: 0 paika, 1 approach, 2 withdrawal, 3 end. Then six bits for
    /// the source and six for the target.
    fn encode_move(mv: Move) -> u32 {
        let pack = |kind: u32, a: u8, b: u8| kind << 12 | u32::from(a) << 6 | u32::from(b);
        match mv {
            Move::Paika(a, b) => pack(0, a, b),
            Move::Approach(a, b) => pack(1, a, b),
            Move::Withdraw(a, b) => pack(2, a, b),
            Move::End => pack(3, 0, 0),
        }
    }

    fn decode_move(code: u32) -> Option<Move> {
        if code == 3 << 12 {
            return Some(Move::End);
        }
        let (a, b) = ((code >> 6 & 63) as u8, (code & 63) as u8);
        if usize::from(a) >= POINTS || adjacent(a) & (1 << b) == 0 {
            return None;
        }
        match code >> 12 {
            0 => Some(Move::Paika(a, b)),
            1 => Some(Move::Approach(a, b)),
            2 => Some(Move::Withdraw(a, b)),
            _ => None,
        }
    }

    /// `d3-e3A` approaches, `d3-e3W` withdraws, `d3-e3` is a paika.
    fn notation(mv: Move) -> String {
        let step = |a: u8, b: u8| format!("{}-{}", point_name(a), point_name(b));
        match mv {
            Move::Paika(a, b) => step(a, b),
            Move::Approach(a, b) => step(a, b) + "A",
            Move::Withdraw(a, b) => step(a, b) + "W",
            Move::End => "end".to_owned(),
        }
    }

    fn serialize(&self) -> Vec<u8> {
        let c = &self.core;
        let mut out = vec![1, c.side.index() as u8, c.piece, c.dir];
        out.extend(c.quiet.to_le_bytes());
        for set in [c.pieces[0], c.pieces[1], c.visited] {
            out.extend(set.to_le_bytes());
        }
        // Inside a sequence the turn has captured, so nothing older matters.
        if !c.in_sequence() {
            out.extend(self.tail().iter().flat_map(|k| k.to_le_bytes()));
        }
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        const HEAD: usize = 30;
        let bad = GameError::InvalidData;
        if data.len() < HEAD || data[0] != 1 || data[1] > 1 {
            return Err(bad);
        }
        let (words, rest) = data[6..].as_chunks::<8>();
        if !rest.is_empty() {
            return Err(bad);
        }
        let mut words = words.iter().map(|w| u64::from_le_bytes(*w));
        let mut next = || words.next().ok_or(bad);
        let core = Core {
            pieces: [next()?, next()?],
            visited: next()?,
            side: [Player::First, Player::Second][usize::from(data[1])],
            piece: data[2],
            dir: data[3],
            quiet: u16::from_le_bytes([data[4], data[5]]),
            since: 0,
        };
        core.check()?;
        let game = Self {
            core,
            history: words.collect(),
        };
        // One position is stored for the last capture and one per quiet turn since.
        let history_ok = if core.in_sequence() {
            game.history.is_empty()
        } else {
            game.history.len() == usize::from(core.quiet) + 1
                && game.history.last() == Some(&game.position_key())
        };
        if history_ok { Ok(game) } else { Err(bad) }
    }
}

/// `a1` to `i5`: files run along the long side.
pub fn point_name(p: u8) -> String {
    let (file, rank) = (p % FILES as u8, p / FILES as u8);
    format!("{}{}", char::from(b'a' + file), rank + 1)
}
