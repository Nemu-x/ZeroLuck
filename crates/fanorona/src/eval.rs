//! Static evaluation, in hundredths of a piece.
//!
//! Capturing is mandatory, so a position with a capture on the board has no
//! meaningful static score. The evaluation therefore plays captures out for a
//! few turns, within a fixed node budget, and scores the quiet end positions.

use crate::board::{ALL, Lines, STRONG, back, bits, movers, shift};
use crate::{Core, Fanorona, Move};
use ai_core::Evaluate;

/// Every evaluation lies within `-EVAL_LIMIT..=EVAL_LIMIT`, far below mate scores.
pub const EVAL_LIMIT: i32 = 20_000;
const WIPED_OUT: i32 = 15_000;
const PIECE: i32 = 100;

#[derive(Clone, Copy, Debug)]
pub struct Weights {
    /// Turns of forced captures to play out, and the most positions to visit.
    pub capture_turns: u8,
    pub capture_nodes: u32,
    /// Per piece of the longest line the player on move can take, when the
    /// play-out stops before that capture.
    pub pending: i32,
    pub mobility: i32,
    pub strong: i32,
    /// Per piece of the longest line the opponent could take next.
    pub exposed: i32,
    /// Per safe waiting step, counted when at most `tempo_pieces` are left.
    pub tempo: i32,
    pub tempo_pieces: i32,
    /// Within the same limit, against a player on move whose every step gives something away.
    pub squeezed: i32,
    /// Share of a piece added for an advantage as the board empties.
    pub simplify: i32,
}

impl Weights {
    pub const DEFAULT: Self = Self {
        capture_turns: 2,
        capture_nodes: 200,
        pending: 60,
        mobility: 3,
        strong: 5,
        exposed: 20,
        tempo: 15,
        tempo_pieces: 6,
        squeezed: 60,
        simplify: 300,
    };
    /// Piece count only, for comparisons.
    pub const MATERIAL: Self = Self {
        capture_turns: 0,
        capture_nodes: 0,
        pending: 0,
        mobility: 0,
        strong: 0,
        exposed: 0,
        tempo: 0,
        tempo_pieces: 10,
        squeezed: 0,
        simplify: 0,
    };
}

impl Evaluate for Fanorona {
    fn evaluate(&self) -> i32 {
        evaluate_with(self, &Weights::DEFAULT)
    }
    /// A capture may go on.
    fn mid_turn(&self) -> bool {
        self.moving_piece().is_some()
    }
}

/// Score for the player on move. Depends only on the position and the weights.
pub fn evaluate_with(game: &Fanorona, w: &Weights) -> i32 {
    let mut budget = w.capture_nodes;
    play_out(
        &game.core,
        w,
        w.capture_turns,
        &mut budget,
        -EVAL_LIMIT,
        EVAL_LIMIT,
    )
    .clamp(-EVAL_LIMIT, EVAL_LIMIT)
}

fn play_out(c: &Core, w: &Weights, turns: u8, budget: &mut u32, mut alpha: i32, beta: i32) -> i32 {
    if c.mine() == 0 {
        return -WIPED_OUT;
    }
    let lines = c.lines();
    let capturing = lines.any();
    if !capturing || turns == 0 || *budget == 0 {
        return static_score(c, w, capturing);
    }
    *budget -= 1;
    let mut best = -EVAL_LIMIT;
    let steps = lines.iter().map(|s| s.action());
    for mv in steps.chain(c.in_sequence().then_some(Move::End)) {
        let mut next = *c;
        let score = if next.step(mv) {
            -play_out(&next, w, turns - 1, budget, -beta, -alpha)
        } else {
            play_out(&next, w, turns, budget, alpha, beta)
        };
        best = best.max(score);
        alpha = alpha.max(score);
        if alpha >= beta {
            break;
        }
    }
    best
}

fn static_score(c: &Core, w: &Weights, capturing: bool) -> i32 {
    let (mine, theirs, empty) = (c.mine(), c.theirs(), c.empty());
    let (a, b) = (mine.count_ones() as i32, theirs.count_ones() as i32);
    let mut score = (a - b) * PIECE + (a - b) * w.simplify / (a + b);
    if w.mobility != 0 {
        score += (steps(mine, empty) - steps(theirs, empty)) * w.mobility;
    }
    score +=
        ((mine & STRONG).count_ones() as i32 - (theirs & STRONG).count_ones() as i32) * w.strong;
    if w.exposed != 0 {
        score -= longest(theirs, mine, empty) * w.exposed;
    }
    if capturing && w.pending != 0 {
        score += longest(mine, theirs, empty) * w.pending;
    }
    if w.tempo != 0 && a + b <= w.tempo_pieces {
        let (own, other) = (waiting(mine, theirs), waiting(theirs, mine));
        score += (own - other) * w.tempo;
        if own == 0 {
            score -= w.squeezed;
        }
    }
    score
}

fn steps(set: u64, empty: u64) -> i32 {
    (0..8)
        .map(|d| (shift(movers(set, d), d) & empty).count_ones() as i32)
        .sum()
}

/// Length of the longest line `own` could take in one step.
fn longest(own: u64, enemy: u64, empty: u64) -> i32 {
    Lines::new(own, enemy, empty, None)
        .iter()
        .map(|s| s.cleared(enemy).count_ones() as i32)
        .max()
        .unwrap_or(0)
}

/// Steps, up to four, after which the enemy has nothing to capture. Pieces that
/// face each other are lost by the side that runs out of these first.
fn waiting(own: u64, enemy: u64) -> i32 {
    let empty = ALL & !(own | enemy);
    let mut count = 0;
    for dir in 0..8 {
        for to in bits(shift(movers(own, dir), dir) & empty) {
            let step = 1 << to | 1 << back(to, dir);
            if !Lines::new(enemy, own ^ step, empty ^ step, None).any() {
                count += 1;
                if count == 4 {
                    return count;
                }
            }
        }
    }
    count
}
