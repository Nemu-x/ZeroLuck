//! Bit set geometry of the 9x5 board.
//!
//! Directions are numbered counter-clockwise from east, so odd ones are
//! diagonal and `dir ^ 4` is the opposite of `dir`.

use crate::{FILES, Move, POINTS};

pub(crate) const ALL: u64 = (1 << POINTS) - 1;
const FILE_A: u64 = 1 | 1 << 9 | 1 << 18 | 1 << 27 | 1 << 36;
const FILE_I: u64 = FILE_A << (FILES - 1);
const DELTA: [i8; 8] = [1, 10, 9, 8, -1, -10, -9, -8];

/// Points where the diagonal lines cross. They are the even-numbered ones.
pub const STRONG: u64 = 0x5555_5555_5555_5555 & ALL;

/// Moves every point of a set one place in a direction; points leaving the board vanish.
pub const fn shift(set: u64, dir: u8) -> u64 {
    let stays = match dir {
        0 | 1 | 7 => set & !FILE_I,
        3..=5 => set & !FILE_A,
        _ => set,
    };
    let by = DELTA[dir as usize];
    ALL & if by > 0 { stays << by } else { stays >> -by }
}

/// Pieces standing on a line that runs in this direction.
pub(crate) const fn movers(set: u64, dir: u8) -> u64 {
    if dir % 2 == 1 { set & STRONG } else { set }
}

pub(crate) fn back(to: u8, dir: u8) -> u8 {
    to.wrapping_add_signed(-DELTA[usize::from(dir)])
}

const ADJACENT: [u64; POINTS] = {
    let mut table = [0; POINTS];
    let mut p = 0;
    while p < POINTS {
        let mut dir = 0;
        while dir < 8 {
            table[p] |= shift(movers(1 << p, dir), dir);
            dir += 1;
        }
        p += 1;
    }
    table
};

/// Points joined to `p` by a line of the board.
pub fn adjacent(p: u8) -> u64 {
    ADJACENT[usize::from(p)]
}

pub(crate) fn direction(from: u8, to: u8) -> Option<u8> {
    let by = to as i8 - from as i8;
    (0..8).find(|d| DELTA[usize::from(*d)] == by)
}

pub(crate) fn can_step(set: u64, empty: u64) -> bool {
    (0..8).any(|dir| shift(movers(set, dir), dir) & empty != 0)
}

/// The unbroken run of `set` that starts next to `from`.
pub(crate) fn line(set: u64, from: u8, dir: u8) -> u64 {
    let mut run = 0;
    let mut next = shift(1 << from, dir) & set;
    while next != 0 {
        run |= next;
        next = shift(next, dir) & set;
    }
    run
}

pub fn bits(mut set: u64) -> impl Iterator<Item = u8> {
    std::iter::from_fn(move || {
        (set != 0).then(|| {
            let p = set.trailing_zeros() as u8;
            set &= set - 1;
            p
        })
    })
}

/// One capturing step.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Capture {
    pub from: u8,
    pub to: u8,
    pub dir: u8,
    pub approach: bool,
}

impl Capture {
    pub fn action(self) -> Move {
        if self.approach {
            Move::Approach(self.from, self.to)
        } else {
            Move::Withdraw(self.from, self.to)
        }
    }
    /// Enemy points this step clears.
    pub fn cleared(self, enemy: u64) -> u64 {
        if self.approach {
            line(enemy, self.to, self.dir)
        } else {
            line(enemy, self.from, self.dir ^ 4)
        }
    }
}

/// Every capturing step of a set of pieces, as target sets per direction.
pub struct Lines {
    /// `[approach, withdraw]` for each direction.
    targets: [[u64; 2]; 8],
}

impl Lines {
    pub fn new(own: u64, enemy: u64, empty: u64, banned: Option<u8>) -> Self {
        let mut targets = [[0; 2]; 8];
        for dir in (0..8u8).filter(|d| Some(*d) != banned) {
            let to = shift(movers(own, dir), dir) & empty;
            targets[usize::from(dir)] = [
                to & shift(enemy, dir ^ 4),
                to & shift(shift(enemy, dir), dir),
            ];
        }
        Self { targets }
    }
    pub fn any(&self) -> bool {
        self.targets.iter().any(|t| t[0] | t[1] != 0)
    }
    pub fn iter(&self) -> impl Iterator<Item = Capture> + '_ {
        (0..8u8).flat_map(move |dir| {
            let [approach, withdraw] = self.targets[usize::from(dir)];
            [(approach, true), (withdraw, false)]
                .into_iter()
                .flat_map(move |(set, approach)| {
                    bits(set).map(move |to| Capture {
                        from: back(to, dir),
                        to,
                        dir,
                        approach,
                    })
                })
        })
    }
}
