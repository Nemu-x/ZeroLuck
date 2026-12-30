//! A flat board for the search, with the local facts that let it skip cells.

use crate::{Hex, STEPS};
use game_core::Player;

pub const MAX_CELLS: usize = 169;
/// Virtual stones: top, bottom, left, right. The cell beyond a corner where two
/// sides meet belongs to both, so it gets a node of its own that nobody owns.
pub const TOP: u8 = 169;
const CORNER: u8 = 173;
pub const NODES: usize = 174;

pub const EMPTY: u8 = 0;
const UNKNOWN: u8 = 3;

/// The stone colour of a player on this board.
pub fn colour(p: Player) -> u8 {
    p.index() as u8 + 1
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct Set([u64; 3]);

impl Set {
    pub fn insert(&mut self, cell: u8) {
        self.0[usize::from(cell >> 6)] |= 1 << (cell & 63);
    }
    pub fn has(&self, cell: u8) -> bool {
        self.0[usize::from(cell >> 6)] >> (cell & 63) & 1 != 0
    }
    pub fn and(&self, o: &Self) -> Self {
        Self(std::array::from_fn(|i| self.0[i] & o.0[i]))
    }
    pub fn or(&self, o: &Self) -> Self {
        Self(std::array::from_fn(|i| self.0[i] | o.0[i]))
    }
    pub fn len(&self) -> u32 {
        self.0.iter().map(|w| w.count_ones()).sum()
    }
    pub fn is_empty(&self) -> bool {
        self.0 == [0; 3]
    }
    pub fn within(&self, o: &Self) -> bool {
        (0..3).all(|i| self.0[i] & !o.0[i] == 0)
    }
    pub fn iter(&self) -> impl Iterator<Item = u8> + use<> {
        let mut words = self.0;
        std::iter::from_fn(move || {
            let i = words.iter().position(|w| *w != 0)?;
            let bit = words[i].trailing_zeros();
            words[i] &= words[i] - 1;
            Some((i as u32 * 64 + bit) as u8)
        })
    }
}

/// `DEAD[ring]` tells whether a cell with these six neighbours, two bits each, can
/// never matter. A stone matters only if it can join two separate arcs of its own
/// colour, that is if colours can still alternate R B R B around the cell.
static DEAD: [bool; 4096] = {
    let mut table = [false; 4096];
    let mut ring = 0;
    while ring < 4096 {
        table[ring] = !can_alternate(ring);
        ring += 1;
    }
    table
};

const fn can_alternate(ring: usize) -> bool {
    let mut first = 1;
    while first <= 2 {
        // Take the needed colours greedily from every starting point.
        let mut start = 0;
        while start < 6 {
            let (mut want, mut found, mut i) = (first, 0, 0);
            while i < 6 {
                let c = ring >> (2 * ((start + i) % 6)) & 3;
                if c == want || c == 0 || c == 3 {
                    found += 1;
                    want = 3 - want;
                }
                i += 1;
            }
            if found >= 4 {
                return true;
            }
            start += 1;
        }
        first += 1;
    }
    false
}

pub struct Geometry {
    pub size: usize,
    pub count: usize,
    pub ring: Vec<[u8; 6]>,
}

impl Geometry {
    pub fn new(size: usize) -> Self {
        let n = size as i8;
        let ring = (0..size * size).map(|cell| {
            let (col, row) = ((cell % size) as i8, (cell / size) as i8);
            STEPS.map(|(dc, dr)| {
                let (c, r) = (col + dc, row + dr);
                let (inside_c, inside_r) = ((0..n).contains(&c), (0..n).contains(&r));
                match (inside_c, inside_r) {
                    (true, true) => (r as usize * size + c as usize) as u8,
                    (true, false) => TOP + u8::from(r > 0),
                    (false, true) => TOP + 2 + u8::from(c > 0),
                    (false, false) => CORNER,
                }
            })
        });
        Self {
            size,
            count: size * size,
            ring: ring.collect(),
        }
    }
}

#[derive(Clone)]
pub struct Board {
    pub cells: [u8; NODES],
}

impl Board {
    pub fn new(game: &Hex) -> Self {
        let mut cells = [EMPTY; NODES];
        let size = game.size();
        for i in 0..size * size {
            cells[usize::from(i)] = game.stone(i % size, i / size).map_or(EMPTY, colour);
        }
        cells[usize::from(TOP)..].copy_from_slice(&[1, 1, 2, 2, UNKNOWN]);
        Self { cells }
    }
    pub fn at(&self, cell: u8) -> u8 {
        self.cells[usize::from(cell)]
    }
    pub fn set(&mut self, cell: u8, c: u8) {
        self.cells[usize::from(cell)] = c;
    }

    pub fn dead(&self, geo: &Geometry, cell: u8) -> bool {
        let ring = &geo.ring[usize::from(cell)];
        let code = (0..6).fold(0, |a, i| a | usize::from(self.at(ring[i])) << (2 * i));
        DEAD[code]
    }

    /// True if `c` can answer a stone on either of two empty cells by killing it from
    /// the other, so that both cells already belong to `c`.
    fn captured(&mut self, geo: &Geometry, a: u8, b: u8, c: u8) -> bool {
        self.set(b, c);
        let first = self.dead(geo, a);
        self.set(b, EMPTY);
        first && {
            self.set(a, c);
            let second = self.dead(geo, b);
            self.set(a, EMPTY);
            second
        }
    }

    /// Fills dead and captured cells. The winner under perfect play stays the same
    /// whoever is on move. Returns the cells given to each colour.
    pub fn fill_in(&mut self, geo: &Geometry) -> [Set; 2] {
        let mut filled = [Set::default(); 2];
        let mut again = true;
        while again {
            again = false;
            for a in 0..geo.count as u8 {
                if self.at(a) != EMPTY {
                    continue;
                }
                if self.dead(geo, a) {
                    self.set(a, 1);
                    filled[0].insert(a);
                    again = true;
                    continue;
                }
                for b in &geo.ring[usize::from(a)][2..5] {
                    if usize::from(*b) >= geo.count || self.at(*b) != EMPTY {
                        continue;
                    }
                    if let Some(c) = [1, 2].into_iter().find(|c| self.captured(geo, a, *b, *c)) {
                        for x in [a, *b] {
                            self.set(x, c);
                            filled[usize::from(c) - 1].insert(x);
                        }
                        again = true;
                        break;
                    }
                }
            }
        }
        filled
    }

    /// Cells of `moves` that are no better for `c` than another empty cell, because a
    /// stone there would kill or capture them anyway. A cell that was itself ruled out
    /// rules out nothing, so the best move always survives.
    pub fn dominated(&mut self, geo: &Geometry, moves: &Set, c: u8) -> Set {
        let mut out = Set::default();
        for y in moves.iter() {
            if out.has(y) {
                continue;
            }
            self.set(y, c);
            for x in geo.ring[usize::from(y)] {
                if usize::from(x) >= geo.count || self.at(x) != EMPTY {
                    continue;
                }
                if self.dead(geo, x) {
                    out.insert(x);
                    continue;
                }
                for z in geo.ring[usize::from(x)] {
                    if usize::from(z) < geo.count
                        && self.at(z) == EMPTY
                        && self.captured(geo, x, z, c)
                    {
                        out.insert(x);
                        out.insert(z);
                    }
                }
            }
            self.set(y, EMPTY);
        }
        out
    }

    /// Whether `c` has joined its two sides.
    pub fn connected(&self, geo: &Geometry, c: u8) -> bool {
        let mut seen = [false; NODES];
        let mut stack = [0u8; MAX_CELLS];
        let mut len = 0;
        let step = if c == 1 { 1 } else { geo.size };
        for i in 0..geo.size {
            let s = i * step;
            if self.cells[s] == c {
                seen[s] = true;
                stack[len] = s as u8;
                len += 1;
            }
        }
        let goal = TOP + 2 * c - 1;
        while len > 0 {
            len -= 1;
            for n in geo.ring[usize::from(stack[len])] {
                if n == goal {
                    return true;
                }
                let n = usize::from(n);
                if n < geo.count && self.cells[n] == c && !seen[n] {
                    seen[n] = true;
                    stack[len] = n as u8;
                    len += 1;
                }
            }
        }
        false
    }
}
