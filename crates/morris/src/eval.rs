//! Static evaluation: a weighted sum of a few features, with different
//! weights in each phase of the game. See `docs/ai-architecture.md`.

use crate::{ADJACENT, MILLS, Morris, Move, QUIET_LIMIT, bits, milled};
use ai_core::Evaluate;
use game_core::{Game, Player, mix};

/// The value of a position fades from this many quiet turns on, and the
/// transposition table starts telling positions apart by the counter.
const FADE_FROM: u16 = 60;

/// Own value minus the opponent's, except where only one side is named: pieces with
/// reserve, closed mills, threats (a mill can close next turn), fork (two or more
/// threats), double mill (a piece leaves one mill to close another), running mill
/// (opens and closes undisturbed), pairs not yet reachable, blocked pieces, moves,
/// points with four neighbours, points with three, any own threat while on move,
/// opponent fork, being on move, threats the opponent cannot block, being nearly
/// out of moves.
const FEATURES: usize = 16;

/// One row per phase, see [`Morris::phase`]. First fitted to the results of
/// self-play games, then adjusted by a stochastic search over paired games. Rows
/// are only meaningful as a whole: features overlap, so single signs can surprise.
const WEIGHTS: [[i32; FEATURES]; 7] = [
    [
        93, -27, 22, 42, 30, -5, 33, 1, 32, 0, 4, 48, 19, 40, -15, -7,
    ],
    [
        130, 3, 24, 66, 38, 16, 38, -9, 38, -5, 4, 45, 12, 82, 13, -9,
    ],
    [
        105, 38, 139, -34, 47, 65, 25, -14, 18, 18, 12, 12, 16, 33, 33, -29,
    ],
    [
        26, 49, 125, -29, 43, 52, 15, -21, 10, 17, 1, 26, -20, 9, -12, -1,
    ],
    [
        -2, 42, 162, -34, 185, 36, 14, -26, -18, 35, 10, -49, -55, 39, 9, 1,
    ],
    [
        16, 48, 181, -31, 160, 33, 15, 13, -11, 39, 15, -66, -111, 21, -10, 8,
    ],
    [
        18, 24, 224, -65, 150, 32, 7, -7, -18, 24, -7, -34, -45, 39, -23, -26,
    ],
];

/// The two other points of both lines through each point.
const LINES: [[u32; 2]; 24] = {
    let mut lines = [[0; 2]; 24];
    let mut p = 0;
    while p < 24 {
        let (mut i, mut n) = (0, 0);
        while i < 16 {
            if MILLS[i] >> p & 1 == 1 {
                lines[p][n] = MILLS[i] & !(1 << p);
                n += 1;
            }
            i += 1;
        }
        p += 1;
    }
    lines
};

const fn points_with(neighbours: u32) -> u32 {
    let (mut set, mut p) = (0, 0);
    while p < 24 {
        if ADJACENT[p].count_ones() == neighbours {
            set |= 1 << p;
        }
        p += 1;
    }
    set
}
const FOUR_WAY: u32 = points_with(4);
const THREE_WAY: u32 = points_with(3);

/// The set shifted along each of the four directions of the board.
fn steps(s: u32) -> [u32; 4] {
    const MIDS: u32 = 0x00aa_aaaa;
    [
        (s << 1 & 0x00fe_fefe) | (s >> 7 & 0x0001_0101),
        (s >> 1 & 0x007f_7f7f) | (s << 7 & 0x0080_8080),
        (s & MIDS) << 8 & 0x00ff_ffff,
        (s & MIDS) >> 8,
    ]
}

fn closes(mine: u32, at: u8) -> bool {
    LINES[usize::from(at)].iter().any(|l| mine & l == *l)
}

#[derive(Default)]
struct Side {
    closed: i32,
    threats: i32,
    double: i32,
    running: i32,
    pairs: i32,
    blocked: i32,
    moves: i32,
    safe: i32,
    cramped: i32,
}

impl Side {
    fn new(g: &Morris, p: Player) -> Self {
        let (mine, theirs, empty) = (g.pieces(p), g.pieces(p.other()), g.empty());
        // Free to land anywhere, by placing or by flying.
        let free = g.reserve(p) > 0 || g.flying(p);
        let their_reach = |spot: usize| {
            g.reserve(p.other()) > 0 || g.flying(p.other()) || ADJACENT[spot] & theirs != 0
        };
        let mut s = Self::default();
        let in_mill = milled(mine);
        let mut threats = 0u32;
        for m in MILLS {
            let own = mine & m;
            if own == m {
                s.closed += 1;
                // A piece can step out and back in without being locked out.
                let runs = bits(m)
                    .any(|q| ADJACENT[usize::from(q)] & empty != 0 && !their_reach(usize::from(q)));
                s.running += i32::from(runs);
            } else if theirs & m == 0 && own.count_ones() == 2 {
                let spot = (m & empty).trailing_zeros() as usize;
                let movers = ADJACENT[spot] & mine & !m;
                if free || movers != 0 {
                    threats |= 1 << spot;
                    s.safe += i32::from(!their_reach(spot));
                    s.double += i32::from(movers & in_mill != 0);
                } else {
                    s.pairs += 1;
                }
            }
        }
        s.threats = threats.count_ones() as i32;
        let near = steps(empty);
        s.blocked = (mine & !(near[0] | near[1] | near[2] | near[3])).count_ones() as i32;
        s.moves = near.iter().map(|n| (mine & n).count_ones() as i32).sum();
        s.cramped = i32::from(!free && s.moves <= 2);
        s
    }
}

impl Morris {
    /// 0 early placing, 1 late placing, 2 moving on a crowded board, 3 on an open
    /// one, 4 only the player on move flies, 5 only the opponent, 6 both.
    fn phase(&self) -> usize {
        let (me, foe) = (self.current_player(), self.current_player().other());
        let reserve = self.reserve(me) + self.reserve(foe);
        let pieces = (self.pieces(me) | self.pieces(foe)).count_ones();
        match (self.flying(me), self.flying(foe)) {
            _ if reserve >= 9 => 0,
            _ if reserve > 0 => 1,
            (true, true) => 6,
            (false, true) => 5,
            (true, false) => 4,
            _ if pieces >= 13 => 2,
            _ => 3,
        }
    }

    /// The phase and the feature values for the
    /// player on move. Public so that weights can be fitted outside this crate.
    pub fn features(&self) -> (usize, [i32; FEATURES]) {
        let (me, foe) = (self.current_player(), self.current_player().other());
        let (a, b) = (Side::new(self, me), Side::new(self, foe));
        let (mine, theirs) = (self.pieces(me), self.pieces(foe));
        let count =
            |set: u32| (mine & set).count_ones() as i32 - (theirs & set).count_ones() as i32;
        let reserve = i32::from(self.reserve(me)) - i32::from(self.reserve(foe));
        let fork = |s: &Side| i32::from(s.threats > 1);
        let features = [
            count(!0) + reserve,
            a.closed - b.closed,
            a.threats - b.threats,
            fork(&a) - fork(&b),
            a.double - b.double,
            a.running - b.running,
            a.pairs - b.pairs,
            a.blocked - b.blocked,
            a.moves - b.moves,
            count(FOUR_WAY),
            count(THREE_WAY),
            i32::from(a.threats > 0),
            fork(&b),
            1,
            a.safe - b.safe,
            a.cramped - b.cramped,
        ];
        (self.phase(), features)
    }

    /// The hand-made first draft, kept as the opponent of newer versions.
    pub fn evaluate_v1(&self) -> i32 {
        let me = self.current_player();
        v1_side(self, me) - v1_side(self, me.other())
    }
}

impl Evaluate for Morris {
    fn evaluate(&self) -> i32 {
        let (phase, features) = self.features();
        let score: i32 = features
            .iter()
            .zip(&WEIGHTS[phase])
            .map(|(f, w)| f * w)
            .sum();
        // Fading makes the side that is ahead prefer progress to shuffling.
        let left = i32::from(QUIET_LIMIT - self.core.quiet.min(QUIET_LIMIT));
        let span = i32::from(QUIET_LIMIT - FADE_FROM);
        score * left.min(span) / span
    }

    /// Pieces, closed mills and pairs: what a new player looks at.
    fn evaluate_simple(&self) -> i32 {
        let side = |p: Player| {
            let (mine, theirs) = (self.pieces(p), self.pieces(p.other()));
            let mut s = (mine.count_ones() as i32 + i32::from(self.reserve(p))) * 100;
            for m in MILLS {
                s += match (mine & m).count_ones() {
                    3 => 20,
                    2 if theirs & m == 0 => 10,
                    _ => 0,
                };
            }
            s
        };
        let me = self.current_player();
        side(me) - side(me.other())
    }

    fn search_key(&self) -> u64 {
        let quiet = self.core.quiet;
        let key = self.position_key();
        // Near the limit the same board has a different value at each count.
        if quiet < FADE_FROM {
            key
        } else {
            key ^ mix(u64::from(quiet))
        }
    }

    fn move_hint(&self, mv: Move) -> i32 {
        let me = self.current_player();
        let (mine, theirs) = (self.pieces(me), self.pieces(me.other()));
        let line_value = |at: u8, own: u32, other: u32| {
            LINES[usize::from(at)]
                .iter()
                .map(|l| {
                    if own & l == *l {
                        100
                    } else if other & l == *l {
                        40
                    } else if own & l != 0 && other & l == 0 {
                        8
                    } else {
                        0
                    }
                })
                .sum::<i32>()
                + ADJACENT[usize::from(at)].count_ones() as i32
        };
        match mv {
            Move::Place(to) => line_value(to, mine, theirs),
            Move::Slide(from, to) => {
                let rest = mine & !(1 << from);
                line_value(to, rest, theirs) - line_value(from, rest, theirs) / 2
            }
            // Take the piece that matters most to its owner.
            Move::Capture(at) => line_value(at, theirs & !(1 << at), mine),
        }
    }

    /// Closing a mill. Each one removes a piece, so chains are finite.
    fn is_noisy(&self, mv: Move) -> bool {
        let mine = self.pieces(self.current_player());
        match mv {
            Move::Place(to) => closes(mine, to),
            Move::Slide(from, to) => closes(mine & !(1 << from), to),
            Move::Capture(_) => false,
        }
    }
}

fn v1_side(g: &Morris, p: Player) -> i32 {
    let (mine, theirs) = (g.pieces(p), g.pieces(p.other()));
    let empty = g.empty();
    let material = mine.count_ones() as i32 + i32::from(g.reserve(p));
    let mut score = material * 100;

    // Points where one more piece closes a mill.
    let mut closing = 0u32;
    for m in MILLS {
        if (mine & m).count_ones() == 2 && theirs & m == 0 {
            closing |= m & empty;
        }
    }
    let in_mill = milled(mine);
    score += MILLS.iter().filter(|m| mine & **m == **m).count() as i32 * 12;

    if g.reserve(p) > 0 || g.flying(p) {
        let threats = closing.count_ones() as i32;
        score += threats * 14 + if threats > 1 { 45 } else { 0 };
    } else {
        // A threat is real only if a piece outside that line can step in.
        let mut ready = 0;
        for spot in bits(closing) {
            for from in bits(ADJACENT[usize::from(spot)] & mine) {
                let after = mine & !(1 << from) | 1 << spot;
                if milled(after) & (1 << spot) != 0 {
                    // Leaving one mill to close another captures every turn.
                    ready += if in_mill & (1 << from) != 0 { 60 } else { 24 };
                    break;
                }
            }
        }
        score += ready;
        for q in bits(mine) {
            let free = (ADJACENT[usize::from(q)] & empty).count_ones() as i32;
            score += if free == 0 { -10 } else { free * 4 };
        }
    }
    score
        + bits(mine)
            .map(|q| ADJACENT[usize::from(q)].count_ones() as i32 * 2)
            .sum::<i32>()
}
