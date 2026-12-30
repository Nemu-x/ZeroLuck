//! Hex, ZeroLuck ruleset 1.0.
//!
//! * The board is a rhombus of 7, 9, 11 or 13 cells a side. Players place one stone
//!   in turn; stones never move and are never captured.
//! * [`Player::First`] connects the top and bottom rows, [`Player::Second`] the left
//!   and right columns. That never changes, not even after a swap.
//! * A full board always has exactly one winner, so there are no draws.
//! * Pie rule (optional): instead of a first stone, the second player may swap. The
//!   lone stone becomes theirs and moves to its mirror cell: column and row change
//!   places. The first player is on move again.
//!
//! The neighbours of a cell are left, right, up, down, up-right and down-left.

mod ai;
mod board;
mod connect;
mod eval;

pub use ai::{Limits, Report, search};
#[doc(hidden)]
pub use ai::{Tuning, search_tuned};

use game_core::{Game, GameError, Outcome, Player, mix};
use std::collections::VecDeque;

/// Board sizes offered to players. Other sizes from [`MIN_SIZE`] to [`MAX_SIZE`]
/// work too and serve lessons and tests.
pub const SIZES: [u8; 4] = [7, 9, 11, 13];
pub const MIN_SIZE: u8 = 3;
pub const MAX_SIZE: u8 = 13;

const STRIDE: usize = MAX_SIZE as usize;
const CELLS: usize = STRIDE * STRIDE;
/// Four virtual stones, one per side of the board.
const NODES: usize = CELLS + 4;
const SWAP: u32 = 1 << 8;
/// Column and row steps to the six neighbours, in circular order.
const STEPS: [(i8, i8); 6] = [(0, -1), (1, -1), (1, 0), (0, 1), (-1, 1), (-1, 0)];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Move {
    Place { col: u8, row: u8 },
    Swap,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Config {
    size: u8,
    pie: bool,
}
impl Config {
    /// `None` if the size is not supported.
    pub const fn new(size: u8, pie: bool) -> Option<Self> {
        if size >= MIN_SIZE && size <= MAX_SIZE {
            Some(Self { size, pie })
        } else {
            None
        }
    }
    pub const fn size(self) -> u8 {
        self.size
    }
    pub const fn pie(self) -> bool {
        self.pie
    }
}
impl Default for Config {
    fn default() -> Self {
        Self {
            size: 11,
            pie: true,
        }
    }
}

#[derive(Clone, Debug)]
pub struct Hex {
    config: Config,
    cells: [Option<Player>; CELLS],
    stones: [u8; 2],
    swapped: bool,
    winner: Option<Player>,
    zobrist: u64,
    /// Union-find without path compression, so that a union can be undone.
    parent: [u8; NODES],
    weight: [u8; NODES],
}

/// The union-find layout depends on move order and is not part of the state.
impl PartialEq for Hex {
    fn eq(&self, other: &Self) -> bool {
        (self.config, self.swapped, self.cells) == (other.config, other.swapped, other.cells)
    }
}
impl Eq for Hex {}

pub struct Undo {
    mv: Move,
    /// A placed stone, or the stone that was on the board before a swap.
    cell: u8,
    joined: [u8; 4],
    joins: u8,
}

fn index(col: u8, row: u8) -> usize {
    usize::from(row) * STRIDE + usize::from(col)
}
fn mirror(cell: usize) -> usize {
    cell % STRIDE * STRIDE + cell / STRIDE
}
fn stone_key(cell: usize, p: Player) -> u64 {
    mix((cell * 2 + p.index()) as u64 + 1)
}

impl Hex {
    pub fn config(&self) -> Config {
        self.config
    }
    pub fn size(&self) -> u8 {
        self.config.size
    }
    /// The owner of a cell; `None` if it is empty or not on the board.
    pub fn stone(&self, col: u8, row: u8) -> Option<Player> {
        if col < self.size() && row < self.size() {
            self.cells[index(col, row)]
        } else {
            None
        }
    }
    pub fn stones(&self, p: Player) -> u8 {
        self.stones[p.index()]
    }
    /// True if the second player used the pie rule.
    pub fn swapped(&self) -> bool {
        self.swapped
    }
    pub fn can_swap(&self) -> bool {
        self.config.pie && !self.swapped && self.stones == [1, 0]
    }

    /// Stones `p` still needs to join its sides if the opponent passes.
    pub fn need(&self, p: Player) -> i32 {
        let geo = board::Geometry::new(usize::from(self.size()));
        eval::shortest(&geo, &board::Board::new(self), board::colour(p))
    }

    /// Builds a position for puzzles, tutorials and tests. `cells` goes row by row
    /// from the top-left corner. Only positions that can occur in a game are accepted.
    pub fn from_position(
        config: Config,
        cells: &[Option<Player>],
        swapped: bool,
    ) -> Result<Self, GameError> {
        let size = usize::from(config.size);
        if cells.len() != size * size {
            return Err(GameError::InvalidData);
        }
        let mut game = Self::new(config);
        game.swapped = swapped;
        for (i, p) in cells.iter().enumerate() {
            if let Some(p) = p {
                game.put(i / size * STRIDE + i % size, *p);
            }
        }
        game.check()?;
        Ok(game)
    }

    fn check(&self) -> Result<(), GameError> {
        let [a, b] = self.stones;
        let counts_ok = if self.swapped {
            self.config.pie && b > 0 && (a == b || a + 1 == b)
        } else {
            a == b || a == b + 1
        };
        // The game ends at once, so the last stone of the winner must be what
        // completed the chain, and nobody can have moved after it.
        let end_ok = self.winner.is_none_or(|w| {
            self.current_player() != w
                && (0..CELLS).any(|c| self.cells[c] == Some(w) && self.path(w, Some(c)).is_empty())
        });
        if counts_ok && end_ok {
            Ok(())
        } else {
            Err(GameError::InvalidData)
        }
    }

    fn neighbours(&self, cell: usize) -> impl Iterator<Item = usize> + use<> {
        let size = self.config.size as i8;
        let (col, row) = ((cell % STRIDE) as i8, (cell / STRIDE) as i8);
        let on_board = move |x: i8| (0..size).contains(&x);
        let near = STEPS.into_iter().map(move |(dc, dr)| (col + dc, row + dr));
        near.filter(move |(c, r)| on_board(*c) && on_board(*r))
            .map(|(c, r)| index(c as u8, r as u8))
    }

    /// The position of a cell between the two sides `p` connects.
    fn progress(cell: usize, p: Player) -> usize {
        match p {
            Player::First => cell / STRIDE,
            Player::Second => cell % STRIDE,
        }
    }

    /// A shortest chain of `p` between its two sides, ignoring the cell `without`.
    fn path(&self, p: Player, without: Option<usize>) -> Vec<usize> {
        let last = usize::from(self.config.size) - 1;
        let mut from = [usize::MAX; CELLS];
        let mut queue = VecDeque::new();
        for i in 0..=last {
            let c = match p {
                Player::First => i,
                Player::Second => i * STRIDE,
            };
            if self.cells[c] == Some(p) && Some(c) != without {
                from[c] = c;
                queue.push_back(c);
            }
        }
        while let Some(mut c) = queue.pop_front() {
            if Self::progress(c, p) == last {
                let mut path = vec![c];
                while from[c] != c {
                    c = from[c];
                    path.push(c);
                }
                path.reverse();
                return path;
            }
            for n in self.neighbours(c) {
                if self.cells[n] == Some(p) && Some(n) != without && from[n] == usize::MAX {
                    from[n] = c;
                    queue.push_back(n);
                }
            }
        }
        vec![]
    }

    /// The winner's shortest chain as move codes, from one side to the other.
    /// Empty while the game goes on.
    pub fn winning_path(&self) -> Vec<u32> {
        let path = self.winner.map_or(vec![], |w| self.path(w, None));
        let code = |c: usize| (c / STRIDE) as u32 * 16 + (c % STRIDE) as u32;
        path.into_iter().map(code).collect()
    }

    /// What a board needs to draw: size, whether a swap is legal now, whether one was
    /// made, then one byte per cell, row by row: 0 empty, 1 first, 2 second, plus 4
    /// on the winning chain.
    pub fn board_view(&self) -> Vec<u8> {
        let mut view = vec![
            self.size(),
            u8::from(self.can_swap()),
            u8::from(self.swapped),
        ];
        let path = self.winner.map_or(vec![], |w| self.path(w, None));
        for c in self.board_cells() {
            let owner = self.cells[c].map_or(0, |p| p.index() as u8 + 1);
            view.push(owner | u8::from(path.contains(&c)) << 2);
        }
        view
    }

    /// Internal indices of the cells on the board, row by row.
    fn board_cells(&self) -> impl Iterator<Item = usize> + use<> {
        let size = usize::from(self.config.size);
        (0..size * size).map(move |i| i / size * STRIDE + i % size)
    }

    fn root(&self, mut node: usize) -> usize {
        while usize::from(self.parent[node]) != node {
            node = usize::from(self.parent[node]);
        }
        node
    }

    /// Puts a stone on an empty cell and joins it to its neighbours. Returns the roots
    /// that lost their place, in order: at most three groups and one side.
    fn put(&mut self, cell: usize, p: Player) -> ([u8; 4], u8) {
        self.cells[cell] = Some(p);
        self.stones[p.index()] += 1;
        self.zobrist ^= stone_key(cell, p);
        let sides = CELLS + 2 * p.index();
        let at = Self::progress(cell, p);
        let side = if at == 0 {
            Some(sides)
        } else if at + 1 == usize::from(self.config.size) {
            Some(sides + 1)
        } else {
            None
        };
        let (mut joined, mut joins) = ([0; 4], 0);
        let near = self.neighbours(cell);
        let friends = near.filter(|n| self.cells[*n] == Some(p));
        for other in friends.chain(side).collect::<Vec<_>>() {
            let (mut a, mut b) = (self.root(cell), self.root(other));
            if a == b {
                continue;
            }
            if self.weight[a] < self.weight[b] {
                (a, b) = (b, a);
            }
            self.parent[b] = a as u8;
            self.weight[a] += self.weight[b];
            joined[usize::from(joins)] = b as u8;
            joins += 1;
        }
        if self.root(sides) == self.root(sides + 1) {
            self.winner = Some(p);
        }
        (joined, joins)
    }

    fn lift(&mut self, cell: usize, joined: [u8; 4], joins: u8) {
        for b in joined[..usize::from(joins)].iter().rev() {
            let b = usize::from(*b);
            let a = usize::from(self.parent[b]);
            self.weight[a] -= self.weight[b];
            self.parent[b] = b as u8;
        }
        let p = self.cells[cell].take().expect("a stone to take back");
        self.stones[p.index()] -= 1;
        self.zobrist ^= stone_key(cell, p);
        self.winner = None;
    }
}

impl Game for Hex {
    type Move = Move;
    type Config = Config;
    type Undo = Undo;

    const ID: &'static str = "hex";
    const RULESET_VERSION: &'static str = "1.0";

    fn new(config: Config) -> Self {
        let seed = u64::from(config.size) << 32;
        Self {
            config,
            cells: [None; CELLS],
            stones: [0; 2],
            swapped: false,
            winner: None,
            zobrist: mix(seed),
            parent: std::array::from_fn(|i| i as u8),
            weight: [1; NODES],
        }
    }

    fn current_player(&self) -> Player {
        // A swap counts as the second player's turn and leaves one stone, so from
        // then on an odd number of stones means the first player is on move.
        if ((self.stones[0] + self.stones[1]) % 2 == 1) == self.swapped {
            Player::First
        } else {
            Player::Second
        }
    }

    fn legal_moves(&self, out: &mut Vec<Move>) {
        if self.winner.is_some() {
            return;
        }
        let empty = self.board_cells().filter(|c| self.cells[*c].is_none());
        out.extend(empty.map(|c| Move::Place {
            col: (c % STRIDE) as u8,
            row: (c / STRIDE) as u8,
        }));
        if self.can_swap() {
            out.push(Move::Swap);
        }
    }

    fn make(&mut self, mv: Move) -> Undo {
        let me = self.current_player();
        let (cell, (joined, joins)) = match mv {
            Move::Place { col, row } => {
                let cell = index(col, row);
                (cell, self.put(cell, me))
            }
            Move::Swap => {
                let stone = self.cells.iter().position(Option::is_some);
                let cell = stone.expect("a stone to swap");
                let config = self.config;
                *self = Self::new(config);
                self.swapped = true;
                (cell, self.put(mirror(cell), me))
            }
        };
        Undo {
            mv,
            cell: cell as u8,
            joined,
            joins,
        }
    }

    fn unmake(&mut self, undo: Undo) {
        let cell = usize::from(undo.cell);
        if undo.mv == Move::Swap {
            *self = Self::new(self.config);
            self.put(cell, Player::First);
        } else {
            self.lift(cell, undo.joined, undo.joins);
        }
    }

    fn outcome(&self) -> Outcome {
        self.winner
            .map_or(Outcome::Ongoing, |p| Outcome::Win(p, "connected"))
    }

    /// The stones and a past swap tell who is on move. The pie rule counts only while
    /// a swap can still happen.
    fn position_key(&self) -> u64 {
        let pie = self.config.pie && !self.swapped && self.stones[0] + self.stones[1] < 2;
        let flags = u64::from(self.swapped) << 1 | u64::from(pie);
        self.zobrist ^ mix(flags << 40)
    }

    /// Stones never leave the board, so nothing repeats.
    fn is_repeated(&self) -> bool {
        false
    }

    /// `row * 16 + column` for a stone, 256 for a swap.
    fn encode_move(mv: Move) -> u32 {
        match mv {
            Move::Place { col, row } => u32::from(row) << 4 | u32::from(col),
            Move::Swap => SWAP,
        }
    }

    fn decode_move(code: u32) -> Option<Move> {
        let (col, row) = ((code & 15) as u8, (code >> 4 & 15) as u8);
        match code {
            SWAP => Some(Move::Swap),
            0..SWAP if col < MAX_SIZE && row < MAX_SIZE => Some(Move::Place { col, row }),
            _ => None,
        }
    }

    /// Column letter and row number, counted from the top-left corner: `f6`.
    fn notation(mv: Move) -> String {
        match mv {
            Move::Place { col, row } => {
                format!("{}{}", char::from(b'a' + col % 26), u16::from(row) + 1)
            }
            Move::Swap => "swap".to_owned(),
        }
    }

    /// Version, size, pie rule, swapped, then two bits per cell, row by row.
    fn serialize(&self) -> Vec<u8> {
        let mut out = vec![
            1,
            self.config.size,
            u8::from(self.config.pie),
            u8::from(self.swapped),
        ];
        let cells: Vec<usize> = self.board_cells().collect();
        out.extend(cells.chunks(4).map(|four| {
            four.iter().enumerate().fold(0, |byte, (i, c)| {
                byte | self.cells[*c].map_or(0, |p| p.index() as u8 + 1) << (2 * i)
            })
        }));
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        let bad = GameError::InvalidData;
        let &[1, size, pie @ 0..=1, swapped @ 0..=1, ref board @ ..] = data else {
            return Err(bad);
        };
        let config = Config::new(size, pie == 1).ok_or(bad)?;
        let count = usize::from(size) * usize::from(size);
        if board.len() != count.div_ceil(4) {
            return Err(bad);
        }
        let mut cells = Vec::with_capacity(count + 3);
        for i in 0..board.len() * 4 {
            cells.push(match board[i / 4] >> (2 * (i % 4)) & 3 {
                0 => None,
                1 if i < count => Some(Player::First),
                2 if i < count => Some(Player::Second),
                _ => return Err(bad),
            });
        }
        cells.truncate(count);
        Self::from_position(config, &cells, swapped == 1)
    }
}
