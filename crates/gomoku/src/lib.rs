//! Gomoku on a 15x15 board, ZeroLuck rulesets 1.0.
//!
//! * Players put one stone on any empty cell in turn. Stones never move.
//! * [`Ruleset::Freestyle`]: a line of five or more wins.
//! * [`Ruleset::Standard`]: only a line of exactly five wins. A longer line
//!   (an overline) is worth nothing and the game goes on.
//! * A full board without a winner is a draw.
//!
//! There is no opening rule, so the first player has a large advantage.
//!
//! Cells are numbered row by row from the top-left corner: 0 is `a15`, 14 is
//! `o15`, 112 is the centre `h8`, 224 is `o1`.

pub mod patterns;
mod search;
mod threats;

pub use search::{HOPELESS, Limits, MATE, Report, Table, search};

use game_core::{Game, GameError, Outcome, Player, mix};

pub const SIZE: usize = 15;
pub const CELLS: usize = SIZE * SIZE;
const ROW: u16 = (1 << SIZE) - 1;
const BYTES: usize = 2 + 2 * 2 * SIZE;

const ZOBRIST: [[u64; CELLS]; 2] = {
    let mut z = [[0; CELLS]; 2];
    let mut i = 0;
    while i < 2 * CELLS {
        z[i / CELLS][i % CELLS] = mix(0x676f_6d6f_6b75_0000 + i as u64);
        i += 1;
    }
    z
};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Ruleset {
    /// Five or more in a row wins.
    #[default]
    Freestyle,
    /// Exactly five in a row wins.
    Standard,
}

impl Ruleset {
    pub const fn wins(self, length: usize) -> bool {
        match self {
            Self::Freestyle => length >= 5,
            Self::Standard => length == 5,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Config {
    pub ruleset: Ruleset,
}

/// A stone placed on a cell, by index.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Move(u8);

impl Move {
    pub const fn new(cell: usize) -> Option<Self> {
        if cell < CELLS {
            Some(Self(cell as u8))
        } else {
            None
        }
    }
    /// Reads `h8` style notation.
    pub fn parse(text: &str) -> Option<Self> {
        let column = usize::from(text.bytes().next()?.checked_sub(b'a')?);
        let digits = text.get(1..)?;
        let rank: usize = digits.parse().ok()?;
        let canonical = digits.bytes().all(|b| b.is_ascii_digit()) && !digits.starts_with('0');
        (canonical && column < SIZE && (1..=SIZE).contains(&rank))
            .then(|| Self(((SIZE - rank) * SIZE + column) as u8))
    }
    pub const fn cell(self) -> usize {
        self.0 as usize
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Gomoku {
    config: Config,
    /// Bit `c` of `stones[player][r]` is the stone in row `r`, column `c`.
    stones: [[u16; SIZE]; 2],
    count: u8,
    winner: Option<Player>,
    key: u64,
}

pub struct Undo(Move);

impl Gomoku {
    pub fn ruleset(&self) -> Ruleset {
        self.config.ruleset
    }
    pub fn stones_played(&self) -> usize {
        usize::from(self.count)
    }
    /// Out-of-range cells are reported as empty.
    pub fn stone(&self, cell: usize) -> Option<Player> {
        if cell >= CELLS {
            return None;
        }
        [Player::First, Player::Second]
            .into_iter()
            .find(|p| self.has(*p, cell))
    }
    fn has(&self, p: Player, cell: usize) -> bool {
        self.stones[p.index()][cell / SIZE] >> (cell % SIZE) & 1 == 1
    }
    fn is_empty(&self, cell: usize) -> bool {
        (self.stones[0][cell / SIZE] | self.stones[1][cell / SIZE]) >> (cell % SIZE) & 1 == 0
    }

    /// Builds a position for puzzles, tutorials and tests. The side to move
    /// follows from the number of stones.
    pub fn from_position(
        config: Config,
        first: &[Move],
        second: &[Move],
    ) -> Result<Self, GameError> {
        let mut stones = [[0u16; SIZE]; 2];
        for (rows, list) in stones.iter_mut().zip([first, second]) {
            for m in list {
                let (row, bit) = (&mut rows[m.cell() / SIZE], 1 << (m.cell() % SIZE));
                if *row & bit != 0 {
                    return Err(GameError::InvalidData);
                }
                *row |= bit;
            }
        }
        Self::from_stones(config, stones)
    }

    /// The only way in from untrusted data. Accepts nothing that play cannot reach
    /// by its stone counts or by its winning lines.
    fn from_stones(config: Config, stones: [[u16; SIZE]; 2]) -> Result<Self, GameError> {
        let bad = Err(GameError::InvalidData);
        let clean = (0..SIZE)
            .all(|r| (stones[0][r] | stones[1][r]) & !ROW == 0 && stones[0][r] & stones[1][r] == 0);
        let total = |i: usize| stones[i].iter().map(|r| r.count_ones()).sum::<u32>();
        let (a, b) = (total(0), total(1));
        if !clean || (a != b && a != b + 1) {
            return bad;
        }
        let mut g = Self {
            config,
            stones,
            count: (a + b) as u8,
            winner: None,
            key: Self::empty_key(config),
        };
        for (keys, p) in ZOBRIST.iter().zip([Player::First, Player::Second]) {
            for (cell, key) in keys.iter().enumerate() {
                if g.has(p, cell) {
                    g.key ^= key;
                }
            }
        }
        let last = g.current_player().other();
        if g.any_line(last.other()) {
            return bad;
        }
        if g.any_line(last) {
            // One last stone must account for every winning line.
            let reachable = (0..CELLS).filter(|c| g.has(last, *c)).any(|c| {
                let mut before = g.clone();
                before.stones[last.index()][c / SIZE] &= !(1 << (c % SIZE));
                !before.any_line(last)
            });
            if !reachable {
                return bad;
            }
            g.winner = Some(last);
        }
        Ok(g)
    }

    fn empty_key(config: Config) -> u64 {
        mix(0x7a65_726f_0000 + config.ruleset as u64)
    }

    fn any_line(&self, p: Player) -> bool {
        (0..CELLS).any(|c| self.has(p, c) && self.wins_through(p, c))
    }

    /// The first and last cell of the run through `cell`, along one direction.
    fn run(&self, p: Player, cell: usize, (dr, dc): (isize, isize)) -> (usize, usize, usize) {
        let walk = |sign: isize| {
            let (mut r, mut c) = ((cell / SIZE) as isize, (cell % SIZE) as isize);
            let (mut end, mut n) = (cell, 0);
            loop {
                r += dr * sign;
                c += dc * sign;
                let on_board = (0..SIZE as isize).contains(&r) && (0..SIZE as isize).contains(&c);
                if !on_board || !self.has(p, r as usize * SIZE + c as usize) {
                    return (end, n);
                }
                end = r as usize * SIZE + c as usize;
                n += 1;
            }
        };
        let ((from, before), (to, after)) = (walk(-1), walk(1));
        (from, to, before + after + 1)
    }

    fn wins_through(&self, p: Player, cell: usize) -> bool {
        DIRECTIONS
            .iter()
            .any(|d| self.config.ruleset.wins(self.run(p, cell, *d).2))
    }

    /// Every cell of the winning line or lines, in ascending order. Empty while
    /// nobody has won. Meant for highlighting.
    pub fn winning_cells(&self) -> Vec<usize> {
        let Some(p) = self.winner else {
            return vec![];
        };
        (0..CELLS)
            .filter(|c| self.has(p, *c) && self.wins_through(p, *c))
            .collect()
    }
}

/// Row, column, falling and rising diagonal, as (row, column) steps.
const DIRECTIONS: [(isize, isize); 4] = [(0, 1), (1, 0), (1, 1), (-1, 1)];

impl Game for Gomoku {
    type Move = Move;
    type Config = Config;
    type Undo = Undo;

    const ID: &'static str = "gomoku";
    const RULESET_VERSION: &'static str = "1.0";

    fn new(config: Config) -> Self {
        Self {
            config,
            stones: [[0; SIZE]; 2],
            count: 0,
            winner: None,
            key: Self::empty_key(config),
        }
    }

    fn current_player(&self) -> Player {
        if self.count.is_multiple_of(2) {
            Player::First
        } else {
            Player::Second
        }
    }

    fn legal_moves(&self, out: &mut Vec<Move>) {
        if self.outcome() == Outcome::Ongoing {
            out.extend(
                (0..CELLS)
                    .filter(|c| self.is_empty(*c))
                    .map(|c| Move(c as u8)),
            );
        }
    }

    fn make(&mut self, mv: Move) -> Undo {
        let (me, cell) = (self.current_player(), mv.cell());
        self.stones[me.index()][cell / SIZE] |= 1 << (cell % SIZE);
        self.key ^= ZOBRIST[me.index()][cell];
        self.count += 1;
        if self.wins_through(me, cell) {
            self.winner = Some(me);
        }
        Undo(mv)
    }

    fn unmake(&mut self, Undo(mv): Undo) {
        self.count -= 1;
        let (me, cell) = (self.current_player(), mv.cell());
        self.stones[me.index()][cell / SIZE] &= !(1 << (cell % SIZE));
        self.key ^= ZOBRIST[me.index()][cell];
        // Nobody moves after a win, so there was no winner before this move.
        self.winner = None;
    }

    fn outcome(&self) -> Outcome {
        match self.winner {
            Some(p) => Outcome::Win(p, "five"),
            None if self.stones_played() == CELLS => Outcome::Draw("full"),
            None => Outcome::Ongoing,
        }
    }

    fn position_key(&self) -> u64 {
        self.key
    }

    /// Stones are never removed, so no position can come back.
    fn is_repeated(&self) -> bool {
        false
    }

    fn encode_move(mv: Move) -> u32 {
        u32::from(mv.0)
    }

    fn decode_move(code: u32) -> Option<Move> {
        Move::new(code as usize)
    }

    fn notation(mv: Move) -> String {
        let column = char::from(b'a' + (mv.cell() % SIZE) as u8);
        format!("{column}{}", SIZE - mv.cell() / SIZE)
    }

    /// Version, ruleset, then fifteen little-endian rows for each player.
    fn serialize(&self) -> Vec<u8> {
        let mut out = vec![1, self.config.ruleset as u8];
        out.extend(self.stones.iter().flatten().flat_map(|r| r.to_le_bytes()));
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        let ruleset = match data {
            [1, 0, ..] if data.len() == BYTES => Ruleset::Freestyle,
            [1, 1, ..] if data.len() == BYTES => Ruleset::Standard,
            _ => return Err(GameError::InvalidData),
        };
        let mut stones = [[0; SIZE]; 2];
        for (row, b) in stones.iter_mut().flatten().zip(data[2..].chunks_exact(2)) {
            *row = u16::from_le_bytes([b[0], b[1]]);
        }
        Self::from_stones(Config { ruleset }, stones)
    }
}
