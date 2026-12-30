//! Finds the scale that turns the scores of a game into the share of the points
//! equal players get.

use crate::Args;
use crate::arena::parallel;
use crate::ladder::{Contestant, openings};
use catalog::Entry;
use game_core::{Outcome, Player, mix};

/// One position in this many is judged: neighbours say nearly the same.
const EVERY: u64 = 6;

struct Sample {
    /// `ln(share / (1 - share))` for the first player, in units of the present scale.
    odds: f64,
    points: f64,
}

/// Lets a level play itself and compares the judgement of positions on the way with
/// the results. Proven positions are left out: they need no scale.
pub fn run(
    game: &'static dyn Entry,
    variants: &[&'static str],
    player: Contestant,
    args: &Args,
) -> String {
    let list = openings(game, variants, args.skip + args.pairs, args.plies);
    let list = &list[args.skip.min(list.len())..];
    let games = parallel(list.len(), args.threads, |i| {
        let (variant, line) = &list[i];
        let start = || game.start(variant).expect("a listed variant");
        let (mut state, mut judge) = (start(), start());
        let mut moves = line.clone();
        for code in line {
            assert!(state.apply(*code), "openings are legal");
        }
        let mut odds = Vec::new();
        while state.outcome() == Outcome::Ongoing {
            if mix(state.hash() ^ i as u64).is_multiple_of(EVERY) {
                let share = judge.judge(&moves).expect("legal moves").share;
                if share > 0.0 && share < 1.0 {
                    odds.push((share / (1.0 - share)).ln());
                }
            }
            let code = player.choose(game.id(), &mut *state, None, i as u64);
            assert!(state.apply(code), "an illegal move");
            moves.push(code);
        }
        let points = match state.outcome() {
            Outcome::Win(p, _) => f64::from(p == Player::First),
            _ => 0.5,
        };
        odds.into_iter()
            .map(|odds| Sample { odds, points })
            .collect::<Vec<_>>()
    });
    let samples: Vec<Sample> = games.into_iter().flatten().collect();
    let share = |odds: f64, stretch: f64| 1.0 / (1.0 + (-odds / stretch).exp());
    let loss = |stretch: f64| {
        let one = |s: &Sample| {
            let p = share(s.odds, stretch).clamp(1e-9, 1.0 - 1e-9);
            -(s.points * p.ln() + (1.0 - s.points) * (1.0 - p).ln())
        };
        samples.iter().map(one).sum::<f64>() / samples.len() as f64
    };
    let best = (-80..=80)
        .map(|k| 1.05f64.powi(k))
        .min_by(|a, b| loss(*a).total_cmp(&loss(*b)))
        .expect("a range");
    let mut text = format!(
        "{}: {} positions from {} games\nmultiply the scale by {best:.2} (loss {:.4}, now {:.4})\n\n| Expected | Got | Positions |\n| --- | --- | --- |",
        game.id(),
        samples.len(),
        list.len(),
        loss(best),
        loss(1.0),
    );
    for band in 0..10 {
        let low = f64::from(band) / 10.0;
        let inside: Vec<_> = samples
            .iter()
            .filter(|s| (low..low + 0.1).contains(&share(s.odds, best)))
            .collect();
        if inside.is_empty() {
            continue;
        }
        let n = inside.len() as f64;
        let mean = |f: &dyn Fn(&Sample) -> f64| inside.iter().map(|s| f(s)).sum::<f64>() / n;
        text += &format!(
            "\n| {:.0}% | {:.0}% | {} |",
            100.0 * mean(&|s| share(s.odds, best)),
            100.0 * mean(&|s| s.points),
            inside.len()
        );
    }
    text
}
