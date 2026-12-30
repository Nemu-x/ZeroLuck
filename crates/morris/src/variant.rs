//! What differs between the Morris games: the board, the number of pieces and
//! the evaluation. Everything here is a compile-time constant.

use crate::POINTS;
use crate::eval::{NINE_WEIGHTS, TWELVE_WEIGHTS, Weights};
use std::fmt::Debug;

/// Side points of every ring. Their lines to the next ring are on every board.
const SIDES: u32 = 0x00aa_aaaa;

/// The lines of three on a board where the points `spokes` of each ring are
/// joined to the same point of the next ring.
const fn mills<const N: usize>(spokes: u32) -> [u32; N] {
    let mut m = [0; N];
    let mut i = 0;
    while i < 12 {
        let (ring, k) = (i / 4 * 8, i % 4 * 2);
        m[i] = 1 << (ring + k) | 1 << (ring + k + 1) | 1 << (ring + (k + 2) % 8);
        i += 1;
    }
    let mut k = 0;
    while k < 8 {
        if spokes >> k & 1 == 1 {
            m[i] = 1 << k | 1 << (k + 8) | 1 << (k + 16);
            i += 1;
        }
        k += 1;
    }
    assert!(i == N);
    m
}

const fn adjacent(spokes: u32) -> [u32; POINTS] {
    let mut a = [0; POINTS];
    let mut p = 0;
    while p < POINTS {
        let (ring, k) = (p / 8, p % 8);
        a[p] = 1 << (ring * 8 + (k + 1) % 8) | 1 << (ring * 8 + (k + 7) % 8);
        if spokes >> p & 1 == 1 {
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
}

/// Fills unused places in [`lines`]. It lies off the board, so it never matches.
const NO_LINE: u32 = 1 << 31;

/// The two other points of every line through each point.
const fn lines<const N: usize>(mills: &[u32]) -> [[u32; N]; POINTS] {
    let mut lines = [[NO_LINE; N]; POINTS];
    let mut p = 0;
    while p < POINTS {
        let (mut i, mut n) = (0, 0);
        while i < mills.len() {
            if mills[i] >> p & 1 == 1 {
                lines[p][n] = mills[i] & !(1 << p);
                n += 1;
            }
            i += 1;
        }
        p += 1;
    }
    lines
}

const fn points_with(neighbours: u32, adjacent: &[u32; POINTS]) -> u32 {
    let (mut set, mut p) = (0, 0);
    while p < POINTS {
        if adjacent[p].count_ones() == neighbours {
            set |= 1 << p;
        }
        p += 1;
    }
    set
}

mod sealed {
    pub trait Sealed {}
    impl Sealed for super::Nine {}
    impl Sealed for super::Twelve {}
}

/// One Morris game. Sealed: the shared rules are only tested for the games here.
pub trait Variant: sealed::Sealed + Copy + Debug + Eq + Send + Sync + 'static {
    const ID: &'static str;
    const RULESET_VERSION: &'static str;
    /// First byte of a serialized state. Differs between the games, so that no
    /// game accepts the state of another one.
    const FORMAT: u8;
    /// Pieces of each player.
    const PIECES: u8;
    /// Points joined to the same point of the neighbouring rings.
    const SPOKES: u32;
    const ADJACENT: &'static [u32; POINTS];

    /// An array, so that loops over it have a length known to the compiler.
    type Mills: Copy + IntoIterator<Item = u32> + AsRef<[u32]>;
    const MILLS: Self::Mills;
    type Lines: AsRef<[u32]> + 'static;
    const LINES: &'static [Self::Lines; POINTS];

    /// Two groups of points that the evaluation values by themselves.
    const GOOD_POINTS: [u32; 2];
    /// Pieces on the board from which on moving counts as crowded.
    const CROWDED: u32;
    const WEIGHTS: &'static Weights;
}

/// Nine Men's Morris.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Nine;

pub const MILLS: [u32; 16] = mills(SIDES);
pub const ADJACENT: [u32; POINTS] = adjacent(SIDES);

impl Variant for Nine {
    const ID: &'static str = "morris";
    const RULESET_VERSION: &'static str = "1.0";
    const FORMAT: u8 = 1;
    const PIECES: u8 = 9;
    const SPOKES: u32 = SIDES;
    const ADJACENT: &'static [u32; POINTS] = &ADJACENT;
    type Mills = [u32; 16];
    const MILLS: Self::Mills = MILLS;
    type Lines = [u32; 2];
    const LINES: &'static [Self::Lines; POINTS] = &lines(&MILLS);
    /// Points with four neighbours, points with three.
    const GOOD_POINTS: [u32; 2] = [points_with(4, &ADJACENT), points_with(3, &ADJACENT)];
    const CROWDED: u32 = 13;
    const WEIGHTS: &'static Weights = &NINE_WEIGHTS;
}

/// Twelve Men's Morris: the corners of the rings are joined too, and those four
/// lines are mills like any other.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Twelve;

const CORNERS: u32 = 0x0055_5555;
const TWELVE_MILLS: [u32; 20] = mills(SIDES | CORNERS);
const TWELVE_ADJACENT: [u32; POINTS] = adjacent(SIDES | CORNERS);

impl Variant for Twelve {
    const ID: &'static str = "twelve-mens-morris";
    const RULESET_VERSION: &'static str = "1.0";
    const FORMAT: u8 = 12;
    const PIECES: u8 = 12;
    const SPOKES: u32 = SIDES | CORNERS;
    const ADJACENT: &'static [u32; POINTS] = &TWELVE_ADJACENT;
    type Mills = [u32; 20];
    const MILLS: Self::Mills = TWELVE_MILLS;
    type Lines = [u32; 3];
    const LINES: &'static [Self::Lines; POINTS] = &lines(&TWELVE_MILLS);
    /// The middle ring, where every point has four neighbours, and the corners,
    /// which belong to three mills instead of two.
    const GOOD_POINTS: [u32; 2] = [points_with(4, &TWELVE_ADJACENT), CORNERS];
    const CROWDED: u32 = 17;
    const WEIGHTS: &'static Weights = &TWELVE_WEIGHTS;
}
