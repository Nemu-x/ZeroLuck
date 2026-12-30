//! Paired games from a fixed opening set.

use crate::engine::Engine;
use game_core::{Game, Outcome, Player, mix};
use morris::{Config, MorrisGame, Move, Variant};
use std::collections::HashSet;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

/// No game should get here: the rules end shuffling much earlier.
const MAX_ACTIONS: u32 = 2_000;

/// The smallest image of a position under the 16 symmetries that all
/// Morris boards share.
fn canonical<V: Variant>(g: &MorrisGame<V>) -> (u32, u32) {
    let image = |set: u32, turn: usize, mirror: bool, swap: bool| {
        (0..24).filter(|p| set >> p & 1 == 1).fold(0u32, |acc, p| {
            let (ring, k) = (p / 8, p % 8);
            let ring = if swap { 2 - ring } else { ring };
            let k = if mirror { (8 - k) % 8 } else { k };
            acc | 1 << (ring * 8 + (k + turn) % 8)
        })
    };
    let (a, b) = (g.pieces(Player::First), g.pieces(Player::Second));
    (0..16)
        .map(|i| {
            let (turn, mirror, swap) = (i % 4 * 2, i & 4 != 0, i & 8 != 0);
            (image(a, turn, mirror, swap), image(b, turn, mirror, swap))
        })
        .min()
        .expect("sixteen images")
}

/// The first `count` openings of a fixed sequence: `plies` placements that close
/// no mill, all different under symmetry.
pub fn openings<V: Variant>(count: usize, plies: usize) -> Vec<Vec<Move>> {
    let mut seen = HashSet::new();
    let mut list = Vec::new();
    for seed in 0..count as u64 * 50 {
        let mut game = MorrisGame::<V>::new(Config::default());
        let mut line = Vec::new();
        let mut moves = Vec::new();
        for ply in 0..plies as u64 {
            moves.clear();
            game.legal_moves(&mut moves);
            let mv = moves[(mix(seed << 8 | ply) % moves.len() as u64) as usize];
            game.make(mv);
            line.push(mv);
            if game.capturing() {
                break;
            }
        }
        if !game.capturing() && seen.insert(canonical(&game)) {
            list.push(line);
        }
        if list.len() == count {
            break;
        }
    }
    list
}

#[derive(Clone, Copy, Default, Debug)]
pub struct Stats {
    pub moves: u64,
    pub depth: u64,
    pub nodes: u64,
    pub probes: u64,
    pub hits: u64,
    pub seconds: f64,
    pub slowest: f64,
    pub illegal: u64,
    pub timeouts: u64,
}

impl Stats {
    fn add(&mut self, o: &Self) {
        self.moves += o.moves;
        self.depth += o.depth;
        self.nodes += o.nodes;
        self.probes += o.probes;
        self.hits += o.hits;
        self.seconds += o.seconds;
        self.slowest = self.slowest.max(o.slowest);
        self.illegal += o.illegal;
        self.timeouts += o.timeouts;
    }
}

#[derive(Clone, Default, Debug)]
pub struct MatchResult {
    pub wins: u32,
    pub draws: u32,
    pub losses: u32,
    pub unfinished: u32,
    pub turns: u64,
    /// Points of the first engine in each pair, from 0 to 2.
    pub pairs: Vec<f64>,
    pub stats: [Stats; 2],
}

impl MatchResult {
    pub fn games(&self) -> u32 {
        self.wins + self.draws + self.losses
    }
    /// Share of the points and the half-width of its 95% interval. Games of a
    /// pair share an opening, so the pair is the unit of the error estimate.
    pub fn score(&self) -> (f64, f64) {
        let n = self.pairs.len() as f64;
        let mean = self.pairs.iter().sum::<f64>() / n / 2.0;
        let spread: f64 = self.pairs.iter().map(|p| (p / 2.0 - mean).powi(2)).sum();
        (mean, 1.96 * (spread / (n - 1.0).max(1.0) / n).sqrt())
    }
    pub fn verdict(&self) -> &'static str {
        let (mean, error) = self.score();
        if self.pairs.len() < 10 {
            "too few games"
        } else if mean - error > 0.5 {
            "first is stronger"
        } else if mean + error < 0.5 {
            "second is stronger"
        } else {
            "within noise"
        }
    }
}

/// Plays one game; `engines[0]` moves first. Returns the outcome and turn count.
/// Calls `watch` before every decision.
pub fn play<V: Variant>(
    engines: [&Engine<V>; 2],
    opening: &[Move],
    stats: [&mut Stats; 2],
    watch: &mut dyn FnMut(&MorrisGame<V>),
) -> (Outcome, u64) {
    let mut game = MorrisGame::<V>::new(Config::default());
    for mv in opening {
        game.apply(*mv).expect("openings are legal");
    }
    let mut tables = engines.map(Engine::table);
    let mut turns = 0;
    for _ in 0..MAX_ACTIONS {
        if game.outcome() != Outcome::Ongoing {
            return (game.outcome(), turns);
        }
        watch(&game);
        let side = game.current_player();
        let i = side.index();
        let reply = engines[i].think(&game, &mut tables[i]);
        let (r, s) = (&reply.report, &mut *stats[i]);
        s.moves += 1;
        s.depth += u64::from(r.depth);
        s.nodes += r.nodes;
        s.probes += r.tt_probes;
        s.hits += r.tt_hits;
        s.seconds += reply.time.as_secs_f64();
        s.slowest = s.slowest.max(reply.time.as_secs_f64());
        s.timeouts += u64::from(reply.late);
        if r.best.is_none_or(|mv| game.apply(mv).is_err()) {
            s.illegal += 1;
            return (Outcome::Win(side.other(), "illegal move"), turns);
        }
        turns += u64::from(game.current_player() != side);
    }
    (Outcome::Ongoing, turns)
}

/// Runs `task(0..count)` on a few threads and returns the results in order.
pub fn parallel<T: Send>(count: usize, threads: usize, task: impl Fn(usize) -> T + Sync) -> Vec<T> {
    let next = AtomicUsize::new(0);
    let done = Mutex::new(Vec::with_capacity(count));
    std::thread::scope(|scope| {
        for _ in 0..threads.clamp(1, count.max(1)) {
            scope.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    if i >= count {
                        break;
                    }
                    let result = task(i);
                    done.lock().expect("no worker panicked").push((i, result));
                }
            });
        }
    });
    let mut done = done.into_inner().expect("no worker panicked");
    done.sort_by_key(|(i, _)| *i);
    done.into_iter().map(|(_, r)| r).collect()
}

/// Plays every opening twice, with the sides swapped.
pub fn play_match<V: Variant>(
    a: &Engine<V>,
    b: &Engine<V>,
    openings: &[Vec<Move>],
    threads: usize,
) -> MatchResult {
    let games = parallel(openings.len(), threads, |i| {
        let mut stats = [Stats::default(); 2];
        let [sa, sb] = &mut stats;
        let first = play([a, b], &openings[i], [sa, sb], &mut |_| {});
        let second = play([b, a], &openings[i], [sb, sa], &mut |_| {});
        ([(first, Player::First), (second, Player::Second)], stats)
    });
    let mut m = MatchResult::default();
    for (pair, stats) in games {
        let mut points = 0.0;
        for ((outcome, turns), a_side) in pair {
            m.turns += turns;
            match outcome {
                Outcome::Win(p, _) if p == a_side => {
                    m.wins += 1;
                    points += 1.0;
                }
                Outcome::Win(..) => m.losses += 1,
                _ => {
                    m.draws += 1;
                    m.unfinished += u32::from(outcome == Outcome::Ongoing);
                    points += 0.5;
                }
            }
        }
        m.pairs.push(points);
        m.stats[0].add(&stats[0]);
        m.stats[1].add(&stats[1]);
    }
    m
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::Mode;
    use morris::{Nine, Twelve};

    fn openings_are_fixed_distinct_and_quiet<V: Variant>() {
        let list = openings::<V>(200, 4);
        assert_eq!(list.len(), 200);
        assert_eq!(list, openings::<V>(200, 4));
        assert_eq!(list[..50], openings::<V>(50, 4));
    }

    fn a_node_limited_match_is_reproducible_whatever_the_thread_count<V: Variant>() {
        let engine = |spec| Engine::<V>::parse(spec, Mode::Nodes(300)).unwrap();
        let (a, b) = (engine("full"), engine("greedy"));
        let list = openings::<V>(4, 4);
        let runs = [1, 3].map(|threads| play_match(&a, &b, &list, threads));
        assert_eq!(runs[0].pairs, runs[1].pairs);
        assert_eq!(runs[0].stats[0].nodes, runs[1].stats[0].nodes);
        assert_eq!(runs[0].games(), 8);
        assert_eq!(runs[0].stats[0].illegal + runs[0].stats[1].illegal, 0);
    }

    fn an_engine_draws_itself_over_a_pair<V: Variant>() {
        let e = Engine::<V>::parse("full", Mode::Nodes(300)).unwrap();
        let m = play_match(&e, &e, &openings::<V>(3, 4), 2);
        assert_eq!(m.pairs, [1.0; 3]);
    }

    fn all<V: Variant>() {
        openings_are_fixed_distinct_and_quiet::<V>();
        a_node_limited_match_is_reproducible_whatever_the_thread_count::<V>();
        an_engine_draws_itself_over_a_pair::<V>();
    }

    #[test]
    fn nine_mens_morris() {
        all::<Nine>();
    }

    #[test]
    fn twelve_mens_morris() {
        all::<Twelve>();
    }
}
