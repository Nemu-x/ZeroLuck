//! What a stone on each empty cell would create, kept up to date move by move.
//!
//! Along one line, everything that matters about a move is decided by the five
//! cells on either side of it: a five through the move reaches four cells away,
//! and one more cell tells five from an overline. Those ten cells, each empty,
//! own or blocked (opponent or edge), index a table with one entry per
//! arrangement, built separately for each ruleset. An overline is therefore
//! never mistaken for a five, nor for a threat to make one.

use crate::{CELLS, Gomoku, Move, Ruleset, SIZE};
use game_core::{Game, Player};
use std::sync::OnceLock;

/// The best shape a move makes along one line, counting only fives through it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u8)]
pub enum Shape {
    Nothing,
    One,
    OpenOne,
    Two,
    /// One more stone makes an open three.
    OpenTwo,
    /// One more stone makes a four: a three closed on one side.
    Three,
    /// One more stone makes an open four, with or without a gap.
    OpenThree,
    /// Exactly one cell completes a five.
    Four,
    /// Two different cells complete a five, so one reply cannot stop it.
    OpenFour,
    Five,
}
use Shape::*;

const SHAPES: [Shape; 10] = [
    Nothing, One, OpenOne, Two, OpenTwo, Three, OpenThree, Four, OpenFour, Five,
];
/// Worth of a cell to a player, by the shape a stone there makes.
/// First-draft weights, chosen by hand.
const WORTH: [i32; 10] = [0, 1, 2, 5, 14, 18, 60, 70, 400, 2000];

const WINDOW: usize = 10;
const TABLE: usize = 3usize.pow(WINDOW as u32);
const PAD: usize = 5;
const LINES: usize = 2 * SIZE + 2 * (2 * SIZE - 1);
const STEP: [isize; 4] = [1, SIZE as isize, SIZE as isize + 1, 1 - SIZE as isize];

/// For each cell and direction: which line it is on, and its bit there.
const PLACE: [[(u8, u8); 4]; CELLS] = {
    let mut t = [[(0, 0); 4]; CELLS];
    let mut i = 0;
    while i < CELLS {
        let (r, c) = (i / SIZE, i % SIZE);
        let (x, y) = ((c + PAD) as u8, (r + PAD) as u8);
        t[i] = [
            (r as u8, x),
            ((SIZE + c) as u8, y),
            ((2 * SIZE + r + SIZE - 1 - c) as u8, x),
            ((4 * SIZE - 1 + r + c) as u8, x),
        ];
        i += 1;
    }
    t
};

/// Bits of each line that are off the board.
const WALL: [u32; LINES] = {
    let mut w = [u32::MAX; LINES];
    let mut i = 0;
    while i < CELLS * 4 {
        let (line, bit) = PLACE[i / 4][i % 4];
        w[line as usize] &= !(1 << bit);
        i += 1;
    }
    w
};

/// Base-3 value of ten bits, each read as a digit 0 or 1.
const TERNARY: [u16; 1 << WINDOW] = {
    let mut t = [0; 1 << WINDOW];
    let mut i = 1;
    while i < t.len() {
        t[i] = t[i / 2] * 3 + (i % 2) as u16;
        i += 1;
    }
    t
};

fn table(ruleset: Ruleset) -> &'static [u8] {
    static TABLES: [OnceLock<Vec<u8>>; 2] = [OnceLock::new(), OnceLock::new()];
    TABLES[ruleset as usize].get_or_init(|| {
        // Filling an empty cell with an own stone raises the index, so going
        // down means every continuation is already known.
        let mut shapes = vec![0u8; TABLE];
        for index in (0..TABLE).rev() {
            let digit = |i: usize| index / 3usize.pow(i as u32) % 3;
            let left = (0..5).rev().take_while(|i| digit(*i) == 1).count();
            let right = (5..10).take_while(|i| digit(*i) == 1).count();
            shapes[index] = if ruleset.wins(left + right + 1) {
                Five as u8
            } else {
                let next: Vec<u8> = (0..WINDOW)
                    .filter(|i| digit(*i) == 0)
                    .map(|i| shapes[index + 3usize.pow(i as u32)])
                    .collect();
                let fives = next.iter().filter(|s| **s == Five as u8).count();
                let can = |s: Shape| next.contains(&(s as u8));
                (match fives {
                    0 if can(OpenFour) => OpenThree,
                    0 if can(Four) => Three,
                    0 if can(OpenThree) => OpenTwo,
                    0 if can(Three) => Two,
                    0 if can(OpenTwo) => OpenOne,
                    0 if can(Two) => One,
                    0 => Nothing,
                    1 => Four,
                    _ => OpenFour,
                }) as u8
            };
        }
        shapes
    })
}

/// A set of cells.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Set([u64; 4]);

impl Set {
    pub fn insert(&mut self, cell: usize) {
        self.0[cell / 64] |= 1 << (cell % 64);
    }
    fn assign(&mut self, cell: usize, member: bool) {
        self.0[cell / 64] &= !(1 << (cell % 64));
        self.0[cell / 64] |= u64::from(member) << (cell % 64);
    }
    pub fn contains(&self, cell: usize) -> bool {
        self.0[cell / 64] >> (cell % 64) & 1 == 1
    }
    pub fn is_empty(&self) -> bool {
        self.0 == [0; 4]
    }
    pub fn len(&self) -> usize {
        self.0.iter().map(|w| w.count_ones() as usize).sum()
    }
    pub fn union(mut self, other: Self) -> Self {
        for (a, b) in self.0.iter_mut().zip(other.0) {
            *a |= b;
        }
        self
    }
    pub fn first(&self) -> Option<usize> {
        self.iter().next()
    }
    /// Cells in ascending order.
    pub fn iter(&self) -> impl Iterator<Item = usize> + use<> {
        let mut words = self.0;
        let mut i = 0;
        std::iter::from_fn(move || {
            while i < 4 && words[i] == 0 {
                i += 1;
            }
            (i < 4).then(|| {
                let bit = words[i].trailing_zeros() as usize;
                words[i] &= words[i] - 1;
                i * 64 + bit
            })
        })
    }
}

/// Cells where one player would make something the opponent has to answer.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Threats {
    /// Completes a five.
    pub five: Set,
    /// Leaves two cells that complete a five: an open four or a double four.
    pub double: Set,
    /// Makes a four of any kind.
    pub four: Set,
    /// Makes an open three.
    pub three: Set,
}

/// A game together with the shapes available to both players.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Position {
    game: Gomoku,
    lines: [[u32; LINES]; 2],
    /// Four bits of [`Shape`] per direction. Zero on occupied cells.
    shapes: [[u16; CELLS]; 2],
    worth: [[i16; CELLS]; 2],
    total: [i32; 2],
    threats: [Threats; 2],
}

fn unpack(packed: u16) -> [Shape; 4] {
    [0, 4, 8, 12].map(|s| SHAPES[usize::from(packed >> s & 15)])
}

fn is_double(packed: u16) -> bool {
    let shapes = unpack(packed);
    shapes.contains(&OpenFour) || shapes.iter().filter(|s| **s == Four).count() > 1
}

impl Position {
    /// Builds everything from scratch.
    pub fn new(game: Gomoku) -> Self {
        let mut p = Self {
            lines: [[0; LINES]; 2],
            shapes: [[0; CELLS]; 2],
            worth: [[0; CELLS]; 2],
            total: [0; 2],
            threats: [Threats::default(); 2],
            game,
        };
        for cell in 0..CELLS {
            if let Some(owner) = p.game.stone(cell) {
                p.flip(owner, cell);
            }
        }
        for cell in 0..CELLS {
            if p.game.is_empty(cell) {
                p.refresh_cell(cell);
            }
        }
        p
    }

    pub fn game(&self) -> &Gomoku {
        &self.game
    }
    pub fn threats(&self, p: Player) -> &Threats {
        &self.threats[p.index()]
    }
    pub fn shapes(&self, p: Player, cell: usize) -> [Shape; 4] {
        unpack(self.shapes[p.index()][cell])
    }
    /// How much both players would like to have this cell.
    pub fn interest(&self, cell: usize) -> i32 {
        i32::from(self.worth[0][cell]) + i32::from(self.worth[1][cell])
    }

    /// Static score for the player on move: what each side could build next,
    /// with a bonus for moving first.
    pub fn evaluate(&self) -> i32 {
        let me = self.game.current_player().index();
        let (mine, theirs) = (self.total[me], self.total[1 - me]);
        (mine + mine / 4 - theirs).clamp(-40_000, 40_000)
    }

    pub fn play(&mut self, cell: usize) {
        let me = self.game.current_player();
        self.game.make(Move(cell as u8));
        self.flip(me, cell);
        for p in 0..2 {
            self.store(p, cell, 0);
        }
        self.refresh_around(cell);
    }

    pub fn undo(&mut self, cell: usize) {
        self.game.unmake(crate::Undo(Move(cell as u8)));
        self.flip(self.game.current_player(), cell);
        self.refresh_cell(cell);
        self.refresh_around(cell);
    }

    fn flip(&mut self, p: Player, cell: usize) {
        for (line, bit) in PLACE[cell] {
            self.lines[p.index()][usize::from(line)] ^= 1 << bit;
        }
    }

    /// Shape for player `p` of a stone at `bit`, with `extra` cells blocked.
    fn read(&self, table: &[u8], p: usize, line: u8, bit: u8, extra: u32) -> u16 {
        let line = usize::from(line);
        let window = |bits: u32| {
            let w = bits >> (usize::from(bit) - PAD);
            (w & 31 | w >> 1 & 31 << 5) as usize
        };
        let own = TERNARY[window(self.lines[p][line])];
        let blocked = TERNARY[window(self.lines[1 - p][line] | WALL[line] | extra)];
        u16::from(table[usize::from(own) + 2 * usize::from(blocked)])
    }

    fn refresh_cell(&mut self, cell: usize) {
        let table = table(self.game.ruleset());
        for p in 0..2 {
            let packed = PLACE[cell]
                .iter()
                .enumerate()
                .fold(0, |acc, (d, (line, bit))| {
                    acc | self.read(table, p, *line, *bit, 0) << (4 * d)
                });
            self.store(p, cell, packed);
        }
    }

    fn refresh_around(&mut self, cell: usize) {
        let table = table(self.game.ruleset());
        for (d, (line, bit)) in PLACE[cell].into_iter().enumerate() {
            let l = usize::from(line);
            let taken = WALL[l] | self.lines[0][l] | self.lines[1][l];
            for near in bit - PAD as u8..=bit + PAD as u8 {
                if near == bit || taken >> near & 1 == 1 {
                    continue;
                }
                let offset = isize::from(near as i8 - bit as i8);
                let other = (cell as isize + offset * STEP[d]) as usize;
                for p in 0..2 {
                    let shape = self.read(table, p, line, near, 0) << (4 * d);
                    let packed = self.shapes[p][other] & !(15 << (4 * d)) | shape;
                    self.store(p, other, packed);
                }
            }
        }
    }

    fn store(&mut self, p: usize, cell: usize, packed: u16) {
        if self.shapes[p][cell] == packed {
            return;
        }
        self.shapes[p][cell] = packed;
        let shapes = unpack(packed);
        let count = |s: Shape| shapes.iter().filter(|x| **x == s).count();
        let (fours, threes, double) = (count(Four), count(OpenThree), is_double(packed));
        let four = double || fours > 0;
        let combination = match (double, fours, threes) {
            (true, ..) => 200,
            (_, 1, 1..) => 200,
            (_, 0, 2..) => 120,
            _ => 0,
        };
        let worth = combination + shapes.iter().map(|s| WORTH[*s as usize]).sum::<i32>();
        self.total[p] += worth - i32::from(self.worth[p][cell]);
        self.worth[p][cell] = worth as i16;
        let t = &mut self.threats[p];
        t.five.assign(cell, shapes.contains(&Five));
        t.double.assign(cell, double);
        t.four.assign(cell, four);
        t.three.assign(cell, threes > 0);
    }

    /// Would `attacker` still leave two winning cells by playing `target` if the
    /// opponent had a stone on `block`?
    fn survives(&self, attacker: Player, target: usize, block: usize) -> bool {
        if target == block {
            return false;
        }
        let mut packed = self.shapes[attacker.index()][target];
        let lines = PLACE[target].into_iter().zip(PLACE[block]);
        for (d, ((line, bit), (other, at))) in lines.enumerate() {
            if line == other {
                let table = table(self.game.ruleset());
                let shape = self.read(table, attacker.index(), line, bit, 1 << at);
                packed = packed & !(15 << (4 * d)) | shape << (4 * d);
            }
        }
        is_double(packed)
    }

    /// Every cell where a stone of the other player stops all of `attacker`'s
    /// moves in [`Threats::double`] at once. Complete: apart from making a four,
    /// nothing else can hold the position.
    pub fn defences(&self, attacker: Player) -> Set {
        let targets = self.threats(attacker).double;
        let mut out = Set::default();
        let Some(first) = targets.first() else {
            return out;
        };
        for (d, (line, bit)) in PLACE[first].into_iter().enumerate() {
            let l = usize::from(line);
            let taken = WALL[l] | self.lines[0][l] | self.lines[1][l];
            for near in bit - 4..=bit + 4 {
                if taken >> near & 1 == 1 {
                    continue;
                }
                let offset = isize::from(near as i8 - bit as i8);
                let cell = (first as isize + offset * STEP[d]) as usize;
                if !targets.iter().any(|t| self.survives(attacker, t, cell)) {
                    out.insert(cell);
                }
            }
        }
        out
    }

    /// Cells worth a look in a quiet position: empty and within two steps of a
    /// stone, or making a three or more. The centre on an empty board.
    pub fn relevant(&self) -> Set {
        let mut out = Set::default();
        if self.game.count == 0 {
            out.insert(CELLS / 2);
            return out;
        }
        let taken: [u16; SIZE] =
            std::array::from_fn(|r| self.game.stones[0][r] | self.game.stones[1][r]);
        let wide = taken.map(|r| r | r << 1 | r << 2 | r >> 1 | r >> 2);
        for r in 0..SIZE {
            let near = wide[r.saturating_sub(2)..(r + 3).min(SIZE)]
                .iter()
                .fold(0, |a, b| a | b);
            let mut row = near & !taken[r] & crate::ROW;
            while row != 0 {
                out.insert(r * SIZE + row.trailing_zeros() as usize);
                row &= row - 1;
            }
        }
        for t in &self.threats {
            out = out.union(t.four).union(t.three);
        }
        out
    }
}
