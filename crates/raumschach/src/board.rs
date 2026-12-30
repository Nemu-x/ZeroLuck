//! Geometry of the 5x5x5 cube on 125-bit sets.
//!
//! Cell `level * 25 + rank * 5 + file`: Aa1 is 0, Ae1 is 4, Aa5 is 20, Ba1 is 25
//! and Ee5 is 124. Turning the board so that Black sits where White sat turns
//! cell `c` into `124 - c`.

use game_core::Player;

pub const SIZE: usize = 5;
pub const CELLS: usize = SIZE * SIZE * SIZE;
pub const ALL: u128 = (1 << CELLS) - 1;

/// Directions are numbered `(level + 1) * 9 + (rank + 1) * 3 + (file + 1)` by their
/// step along each axis. Those above 13 lead to higher cells, `26 - d` is opposite.
const DIRECTIONS: usize = 27;

/// Six directions through the faces of a cell.
pub const ROOK: [usize; 6] = through(1);
/// Twelve directions through its edges.
pub const BISHOP: [usize; 12] = through(2);
/// Eight directions through its corners.
pub const UNICORN: [usize; 8] = through(3);

/// `(file, rank, level)` of a direction, each -1, 0 or 1.
const fn vector(d: usize) -> [i32; 3] {
    let d = d as i32;
    [d % 3 - 1, d / 3 % 3 - 1, d / 9 - 1]
}

/// The directions that change `axes` coordinates at once.
const fn through<const N: usize>(axes: i32) -> [usize; N] {
    let mut out = [0; N];
    let (mut n, mut d) = (0, 0);
    while d < DIRECTIONS {
        let [x, y, z] = vector(d);
        if x * x + y * y + z * z == axes {
            out[n] = d;
            n += 1;
        }
        d += 1;
    }
    out
}

/// The set with the cell `step` away, empty if that is outside the cube.
const fn shifted(cell: usize, [dx, dy, dz]: [i32; 3]) -> u128 {
    let c = cell as i32;
    let (x, y, z) = (c % 5 + dx, c / 5 % 5 + dy, c / 25 + dz);
    if x < 0 || x > 4 || y < 0 || y > 4 || z < 0 || z > 4 {
        0
    } else {
        1 << (z * 25 + y * 5 + x)
    }
}

/// All cells from a cell to the end of the cube, itself left out.
static RAY: [[u128; CELLS]; DIRECTIONS] = {
    let mut table = [[0; CELLS]; DIRECTIONS];
    let mut d = 0;
    while d < DIRECTIONS {
        let [x, y, z] = vector(d);
        let mut c = 0;
        while c < CELLS && d != 13 {
            let mut k = 1;
            while k < SIZE as i32 {
                table[d][c] |= shifted(c, [x * k, y * k, z * k]);
                k += 1;
            }
            c += 1;
        }
        d += 1;
    }
    table
};

/// The rays of each kind together, as if the cube were empty.
static LINES: [[u128; CELLS]; 3] = {
    let mut table = [[0; CELLS]; 3];
    let mut d = 0;
    while d < DIRECTIONS {
        let [x, y, z] = vector(d);
        let mut c = 0;
        while c < CELLS && d != 13 {
            table[(x * x + y * y + z * z - 1) as usize][c] |= RAY[d][c];
            c += 1;
        }
        d += 1;
    }
    table
};

/// The 26 cells touching a cell.
pub static KING: [u128; CELLS] = {
    let mut table = [0; CELLS];
    let mut c = 0;
    while c < CELLS {
        let mut d = 0;
        while d < DIRECTIONS {
            if d != 13 {
                table[c] |= shifted(c, vector(d));
            }
            d += 1;
        }
        c += 1;
    }
    table
};

/// Two steps along one axis and one along another.
pub static KNIGHT: [u128; CELLS] = {
    let mut table = [0; CELLS];
    let mut c = 0;
    while c < CELLS {
        let mut code = 0;
        while code < 125 {
            let step = [code % 5 - 2, code / 5 % 5 - 2, code / 25 - 2];
            let [x, y, z] = step;
            if x * x + y * y + z * z == 5 {
                table[c] |= shifted(c, step);
            }
            code += 1;
        }
        c += 1;
    }
    table
};

/// Where a pawn of each side may go when nothing stands there: one rank or one
/// level further.
pub static PAWN_STEPS: [[u128; CELLS]; 2] = pawns([[0, 1, 0], [0, 0, 1], [9, 9, 9]]);

/// Where a pawn of each side takes: through the edges that lead towards promotion.
pub static PAWN_TAKES: [[u128; CELLS]; 2] = {
    let one = pawns([[-1, 1, 0], [1, 1, 0], [0, 1, 1]]);
    let two = pawns([[-1, 0, 1], [1, 0, 1], [9, 9, 9]]);
    let mut table = [[0; CELLS]; 2];
    let mut c = 0;
    while c < CELLS {
        table[0][c] = one[0][c] | two[0][c];
        table[1][c] = one[1][c] | two[1][c];
        c += 1;
    }
    table
};

const fn pawns(steps: [[i32; 3]; 3]) -> [[u128; CELLS]; 2] {
    let mut table = [[0; CELLS]; 2];
    let mut c = 0;
    while c < CELLS {
        let mut i = 0;
        while i < 3 {
            let [x, y, z] = steps[i];
            table[0][c] |= shifted(c, [x, y, z]);
            table[1][c] |= shifted(c, [-x, -y, -z]);
            i += 1;
        }
        c += 1;
    }
    table
}

/// The five cells where a pawn of each side turns into a piece: Ea5-Ee5 and Aa1-Ae1.
pub const PROMOTION: [u128; 2] = [0b11111 << 120, 0b11111];

pub const fn bit(cell: u8) -> u128 {
    1 << cell
}

/// The cells of a set, lowest first.
pub fn bits(mut set: u128) -> impl Iterator<Item = u8> {
    std::iter::from_fn(move || {
        (set != 0).then(|| {
            let cell = set.trailing_zeros() as u8;
            set &= set - 1;
            cell
        })
    })
}

/// The cell of a ray's set that is closest to where the ray starts.
fn nearest(d: usize, on_ray: u128) -> usize {
    if d > 13 {
        on_ray.trailing_zeros() as usize
    } else {
        127 - on_ray.leading_zeros() as usize
    }
}

fn slide(d: usize, from: usize, occupied: u128) -> u128 {
    let ray = RAY[d][from];
    let blockers = ray & occupied;
    if blockers == 0 {
        ray
    } else {
        ray ^ RAY[d][nearest(d, blockers)]
    }
}

fn slides(directions: &[usize], from: u8, occupied: u128) -> u128 {
    directions
        .iter()
        .fold(0, |set, &d| set | slide(d, usize::from(from), occupied))
}

/// Cells a rook reaches, up to and including the first piece each way.
pub fn rook(from: u8, occupied: u128) -> u128 {
    slides(&ROOK, from, occupied)
}
pub fn bishop(from: u8, occupied: u128) -> u128 {
    slides(&BISHOP, from, occupied)
}
pub fn unicorn(from: u8, occupied: u128) -> u128 {
    slides(&UNICORN, from, occupied)
}
pub fn queen(from: u8, occupied: u128) -> u128 {
    rook(from, occupied) | bishop(from, occupied) | unicorn(from, occupied)
}

/// Sliding pieces by the lines they move on; queens are in all three sets.
#[derive(Clone, Copy)]
pub struct Sliders {
    pub rooks: u128,
    pub bishops: u128,
    pub unicorns: u128,
}

impl Sliders {
    fn sets(&self) -> [(&'static [usize], u128, &'static [u128; CELLS]); 3] {
        [
            (&ROOK, self.rooks, &LINES[0]),
            (&BISHOP, self.bishops, &LINES[1]),
            (&UNICORN, self.unicorns, &LINES[2]),
        ]
    }

    /// The sliders that attack a cell.
    pub fn hitting(&self, cell: u8, occupied: u128) -> u128 {
        let at = usize::from(cell);
        self.sets()
            .into_iter()
            .fold(0, |all, (directions, set, lines)| {
                let set = set & lines[at];
                if set == 0 {
                    return all;
                }
                // Only a direction that leads to one of them matters.
                directions.iter().fold(all, |all, &d| {
                    if RAY[d][at] & set == 0 {
                        all
                    } else {
                        all | slide(d, at, occupied) & set
                    }
                })
            })
    }

    /// For a king: the pieces of `own` that stand alone between him and a slider.
    pub fn pinned(&self, king: u8, occupied: u128, own: u128) -> u128 {
        let at = usize::from(king);
        let mut pinned = 0;
        for (directions, set, lines) in self.sets() {
            if set & lines[at] == 0 {
                continue;
            }
            for &d in directions {
                let ray = RAY[d][at];
                if ray & set == 0 {
                    continue;
                }
                let first = 1 << nearest(d, ray & occupied);
                let beyond = ray & occupied & !first;
                if first & own != 0 && beyond != 0 && 1 << nearest(d, beyond) & set != 0 {
                    pinned |= first;
                }
            }
        }
        pinned
    }
}

/// The direction from one cell to another, if they share a line.
fn direction(from: u8, to: u8) -> Option<usize> {
    let part = |c: u8| [c % 5, c / 5 % 5, c / 25].map(i32::from);
    let (a, b) = (part(from), part(to));
    let step = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let far = step.iter().map(|s| s.abs()).max().unwrap_or(0);
    let straight = far > 0 && step.iter().all(|s| *s == 0 || s.abs() == far);
    straight.then(|| {
        let [x, y, z] = step.map(i32::signum);
        ((z + 1) * 9 + (y + 1) * 3 + x + 1) as usize
    })
}

/// The cells strictly between two cells of one line; empty if they share none.
pub fn between(from: u8, to: u8) -> u128 {
    direction(from, to).map_or(0, |d| slide(d, usize::from(from), bit(to)) & !bit(to))
}

/// Everything from `from` through `to` to the end of the cube; empty if they share
/// no line.
pub fn through_both(from: u8, to: u8) -> u128 {
    direction(from, to).map_or(0, |d| RAY[d][usize::from(from)])
}

/// The cells from which a pawn of `side` takes on `cell`.
pub fn pawns_hitting(side: Player, cell: u8) -> u128 {
    // Looking back is the same as a pawn of the other side looking ahead.
    PAWN_TAKES[side.other().index()][usize::from(cell)]
}

/// `Aa1`: level, file, rank.
pub fn cell_name(cell: u8) -> String {
    let letter = |first: u8, n: u8| char::from(first + n);
    format!(
        "{}{}{}",
        letter(b'A', cell / 25),
        letter(b'a', cell % 5),
        cell / 5 % 5 + 1
    )
}

/// Reads a name like `Aa1`.
pub fn cell_at(name: &str) -> Option<u8> {
    let &[level, file, rank] = name.as_bytes() else {
        return None;
    };
    let (z, x, y) = (
        level.wrapping_sub(b'A'),
        file.wrapping_sub(b'a'),
        rank.wrapping_sub(b'1'),
    );
    (x < 5 && y < 5 && z < 5).then(|| z * 25 + y * 5 + x)
}
