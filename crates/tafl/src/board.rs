//! Geometry of the 11x11 board on 121-bit sets.
//!
//! Square `row * 11 + column`: a1 is 0, k1 is 10, a11 is 110, k11 is 120.

pub const SIZE: usize = 11;
pub const SQUARES: usize = SIZE * SIZE;
/// Marks a step that leaves the board.
pub const OFF: u8 = u8::MAX;

pub const ALL: u128 = (1 << SQUARES) - 1;
pub const ROW_1: u128 = (1 << SIZE) - 1;
pub const ROW_11: u128 = ROW_1 << (SQUARES - SIZE);
pub const FILE_A: u128 = {
    let (mut set, mut row) = (0, 0);
    while row < SIZE {
        set |= 1 << (row * SIZE);
        row += 1;
    }
    set
};
pub const FILE_K: u128 = FILE_A << (SIZE - 1);
pub const EDGE: u128 = ROW_1 | ROW_11 | FILE_A | FILE_K;
pub const CORNERS: u128 = (ROW_1 | ROW_11) & (FILE_A | FILE_K);
pub const THRONE_SQUARE: u8 = (SQUARES / 2) as u8;
pub const THRONE: u128 = 1 << THRONE_SQUARE;
/// Squares only the king may stop on.
pub const RESTRICTED: u128 = CORNERS | THRONE;

/// Directions in the order north, east, south, west; `(d + 2) % 4` is opposite.
pub const NEIGHBOUR: [[u8; 4]; SQUARES] = {
    let mut table = [[OFF; 4]; SQUARES];
    let mut s = 0;
    while s < SQUARES {
        let (row, col) = (s / SIZE, s % SIZE);
        if row + 1 < SIZE {
            table[s][0] = (s + SIZE) as u8;
        }
        if col + 1 < SIZE {
            table[s][1] = (s + 1) as u8;
        }
        if row > 0 {
            table[s][2] = (s - SIZE) as u8;
        }
        if col > 0 {
            table[s][3] = (s - 1) as u8;
        }
        s += 1;
    }
    table
};

pub(crate) const RAYS: [[u128; 4]; SQUARES] = {
    let mut table = [[0; 4]; SQUARES];
    let mut s = 0;
    while s < SQUARES {
        let mut d = 0;
        while d < 4 {
            let mut at = NEIGHBOUR[s][d];
            while at != OFF {
                table[s][d] |= 1 << at;
                at = NEIGHBOUR[at as usize][d];
            }
            d += 1;
        }
        s += 1;
    }
    table
};

pub const fn bit(square: u8) -> u128 {
    1 << square
}

pub fn bits(mut set: u128) -> impl Iterator<Item = u8> {
    std::iter::from_fn(move || {
        (set != 0).then(|| {
            let s = set.trailing_zeros() as u8;
            set &= set - 1;
            s
        })
    })
}

/// Moves every member one step in direction `d`, dropping those that fall off.
pub const fn step(set: u128, d: usize) -> u128 {
    match d {
        0 => set << SIZE & ALL,
        1 => (set & !FILE_K) << 1,
        2 => set >> SIZE,
        _ => (set & !FILE_A) >> 1,
    }
}

pub const fn around(set: u128) -> u128 {
    step(set, 0) | step(set, 1) | step(set, 2) | step(set, 3)
}

/// Squares a rook on `from` can slide to.
pub fn slides(from: u8, occupied: u128) -> u128 {
    let rays = &RAYS[usize::from(from)];
    let mut to = 0;
    for ray in &rays[..2] {
        let blockers = ray & occupied;
        // Everything below the nearest (lowest) blocker; all of the ray if there is none.
        to |= ray & (blockers & blockers.wrapping_neg()).wrapping_sub(1);
    }
    for ray in &rays[2..] {
        let blockers = ray & occupied;
        let nearest = 127 - (blockers | 1).leading_zeros();
        to |= if blockers == 0 {
            *ray
        } else {
            ray & (u128::MAX << nearest << 1)
        };
    }
    to
}

/// Squares any member of `set` can slide to through `empty` squares.
pub fn slide_all(set: u128, empty: u128) -> u128 {
    const NOT_A: u128 = ALL & !FILE_A;
    const NOT_K: u128 = ALL & !FILE_K;
    macro_rules! fill {
        ($shift:tt, $by:expr, $open:expr) => {{
            let (mut reach, mut open) = (set, $open);
            reach |= open & (reach $shift $by);
            open &= open $shift $by;
            reach |= open & (reach $shift (2 * $by));
            open &= open $shift (2 * $by);
            reach |= open & (reach $shift (4 * $by));
            open &= open $shift (4 * $by);
            reach | (open & (reach $shift (8 * $by)))
        }};
    }
    let reach = fill!(<<, SIZE, empty)
        | fill!(>>, SIZE, empty)
        | fill!(<<, 1, empty & NOT_A)
        | fill!(>>, 1, empty & NOT_K);
    reach & empty
}

/// Everything connected to `from` by single steps inside `open`.
pub fn flood(from: u128, open: u128) -> u128 {
    let mut seen = from;
    loop {
        let next = seen | (around(seen) & open);
        if next == seen {
            return seen;
        }
        seen = next;
    }
}

/// Like [`flood`], but only tells whether `goal` is reached, and stops there.
pub fn reaches(from: u128, open: u128, goal: u128) -> bool {
    let mut seen = from;
    loop {
        if seen & goal != 0 {
            return true;
        }
        let next = seen | (around(seen) & open);
        if next == seen {
            return false;
        }
        seen = next;
    }
}
