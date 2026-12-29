mod common;

use ai_core::{Evaluate, Limits, MATE, Report, Table, search};
use bagh_chal::{BaghChal, Move};
use common::{Naive, board, moves, play};
use game_core::{Game, Outcome, Player, Player::*, mix};

fn think(g: &BaghChal, depth: u8, table: &mut Table) -> Report<Move> {
    let limits = Limits {
        max_depth: depth,
        max_nodes: 2_000_000,
    };
    search(g, limits, table, &mut || false)
}

/// Turns until the forced end: positive for a win, negative for a loss.
fn mate_in(score: i32) -> Option<i32> {
    (score.abs() > MATE - 1000).then(|| (MATE - score.abs()) * score.signum())
}

/// Checks one position three ways: expected answer, exhaustive search, engine.
fn tactic(art: &str, reserve: u8, side: Player, depth: u8, answer: &str, mate: i32) {
    let g = board(art, reserve, side);
    let naive = Naive::of(&g);
    assert_eq!(naive.best_moves(i32::from(depth)), [answer]);
    let r = think(&g, depth, &mut Table::new(16));
    assert_eq!(r.best.map(BaghChal::notation).as_deref(), Some(answer));
    assert_eq!(mate_in(r.score), Some(mate), "{answer}");
}

#[test]
fn tigers_take_the_fifth_goat() {
    tactic(
        "G . G . T
         G T G G .
         G T . G .
         . G . . T
         G G G G G",
        3,
        Second,
        1,
        "e5xc3",
        1,
    );
}

#[test]
fn tigers_pick_the_capture_that_wins_another() {
    tactic(
        "G G G G G
         G T . T G
         G T . G T
         . G G G G
         G . G G G",
        0,
        Second,
        3,
        "b3xb1",
        3,
    );
    // The same while goats are still entering.
    tactic(
        "G . G G .
         G . . G .
         . . G . .
         G T G T T
         G G G T G",
        5,
        Second,
        3,
        "d2xb4",
        3,
    );
}

#[test]
fn goats_shut_the_last_tiger_in() {
    tactic(
        "T G G T G
         G G G T G
         G G G G .
         G G G G G
         G T G G G",
        0,
        First,
        1,
        "e2-e3",
        1,
    );
    tactic(
        "G G G T G
         G G T G G
         . G T G G
         G T G G G
         G G G G G",
        0,
        First,
        3,
        "a2-a3",
        3,
    );
}

#[test]
fn goats_find_a_trap_five_turns_long() {
    tactic(
        "G G G . G
         G G T G G
         G T . G G
         G T G G G
         G G G T G",
        0,
        First,
        5,
        "b4-c3",
        5,
    );
}

#[test]
fn search_agrees_with_exhaustive_search_on_forced_ends() {
    let (mut wins, mut losses, mut open) = (0, 0, 0);
    for seed in 0..160u64 {
        let mut g = BaghChal::new(());
        let mut table = Table::new(10);
        for step in 0u64..120 {
            let list = moves(&g);
            if list.is_empty() {
                break;
            }
            // A fresh game object: the exhaustive search does not know the history.
            if g.reserve() <= 4 && step % 3 == seed % 3 && list.len() <= 9 {
                let naive = Naive::of(&g);
                let bare = common::without_history(&g);
                for depth in 1..=4u8 {
                    let value = naive.solve(i32::from(depth));
                    let r = think(&bare, depth, &mut Table::new(12));
                    let expected = match value {
                        0 => None,
                        v => Some((i32::from(depth) + 1 - v.abs()) * v.signum()),
                    };
                    assert_eq!(mate_in(r.score), expected, "seed {seed} step {step}");
                    match value.signum() {
                        1 => wins += 1,
                        -1 => losses += 1,
                        _ => open += 1,
                    }
                    if value != 0 {
                        let best = BaghChal::notation(r.best.unwrap());
                        assert!(naive.best_moves(i32::from(depth)).contains(&best));
                        break;
                    }
                }
            }
            let mv = if mix(seed << 20 | step).is_multiple_of(3) {
                list[mix(seed << 32 | step) as usize % list.len()]
            } else {
                think(&g, 1, &mut table).best.unwrap()
            };
            g.apply(mv).unwrap();
        }
    }
    println!("forced wins {wins}, forced losses {losses}, undecided {open}");
    assert!(wins > 20 && losses > 10 && open > 20);
}

#[test]
fn evaluation_prefers_what_each_side_wants() {
    // From the goats' point of view with goats to move.
    let value = |art: &str, reserve| board(art, reserve, First).evaluate();
    let calm = value(
        "T . . . T
         . . . . .
         . . . . .
         . . . . .
         T . G . T",
        19,
    );
    let captured = value(
        "T . . . T
         . . . . .
         . . . . .
         . . . . .
         T . G . T",
        18,
    );
    let hanging = value(
        "T . . . T
         . . . . .
         . . . . .
         . G . . .
         T . . . T",
        19,
    );
    assert!(captured < calm && hanging < calm);
    let shut_in = value(
        "T . . . T
         . . . . .
         G G G . .
         G G G . .
         T G G . T",
        12,
    );
    let loose = value(
        "T . . . T
         . . . . .
         G G G . .
         G . G . .
         T G G G T",
        12,
    );
    assert!(shut_in > loose);
}

#[test]
fn search_is_deterministic() {
    let mut g = BaghChal::new(());
    play(&mut g, "c1 a1-b2 a3");
    let run = || think(&g, 4, &mut Table::new(14));
    let (a, b) = (run(), run());
    assert_eq!((a.best, a.score, a.nodes), (b.best, b.score, b.nodes));
    assert_eq!(a.pv, b.pv);
}

/// Wins, draws and losses of the deeper side.
type Tally = [u32; 3];

/// Each opening is played twice, so both depths get both sides.
fn pairs(deep: u8, shallow: u8, openings: u64) -> [Tally; 2] {
    let mut tally = [[0; 3]; 2];
    for deep_side in [First, Second] {
        for opening in 0..openings {
            let mut g = BaghChal::new(());
            for ply in 0..4u64 {
                // Opening turns are random but avoid giving a goat away at once.
                let safe: Vec<Move> = moves(&g)
                    .into_iter()
                    .filter(|m| {
                        let mut next = g.clone();
                        next.make(*m);
                        ply % 2 == 1 || !moves(&next).iter().any(|r| matches!(r, Move::Jump(..)))
                    })
                    .collect();
                // A goat already under attack cannot always be saved.
                let pool = if safe.is_empty() { moves(&g) } else { safe };
                let mv = pool[mix(opening << 8 | ply) as usize % pool.len()];
                g.apply(mv).unwrap();
            }
            let mut tables = [Table::new(16), Table::new(16)];
            while g.outcome() == Outcome::Ongoing {
                let side = g.current_player();
                let depth = if side == deep_side { deep } else { shallow };
                let r = think(&g, depth, &mut tables[side.index()]);
                g.apply(r.best.unwrap()).unwrap();
            }
            let result = match g.outcome() {
                Outcome::Win(p, _) if p == deep_side => 0,
                Outcome::Draw(_) => 1,
                _ => 2,
            };
            tally[deep_side.index()][result] += 1;
        }
    }
    println!(
        "depth {deep} vs {shallow}, {openings} openings: deeper as goats W/D/L {:?}, \
         deeper as tigers W/D/L {:?}",
        tally[0], tally[1]
    );
    tally
}

fn points(tally: &[Tally; 2]) -> u32 {
    tally.iter().map(|t| t[0] * 2 + t[1]).sum()
}

#[test]
fn deeper_search_beats_shallower() {
    let openings = 12;
    let tally = pairs(4, 1, openings);
    // Two points per win: an even match gives two points per opening.
    assert!(points(&tally) > 2 * openings as u32);
}

/// Longer measurements for the documentation:
/// `cargo test --release -p bagh-chal --test ai -- --ignored --nocapture`.
#[test]
#[ignore = "takes a while, run by hand"]
fn ladder() {
    for (deep, shallow) in [(2, 1), (3, 2), (4, 2), (5, 3), (6, 4)] {
        pairs(deep, shallow, 100);
    }
}

#[test]
#[ignore = "prints timings, run by hand"]
fn speed() {
    fn perft(g: &mut BaghChal, depth: u32) -> u64 {
        if depth == 0 {
            return 1;
        }
        let mut n = 0;
        for m in moves(g) {
            let undo = g.make(m);
            n += perft(g, depth - 1);
            g.unmake(undo);
        }
        n
    }
    let clock = std::time::Instant::now();
    let n = perft(&mut BaghChal::new(()), 6);
    let s = clock.elapsed().as_secs_f64();
    println!("perft(6) = {n}, {:.1} M leaves/s", n as f64 / s / 1e6);

    let mut middle = BaghChal::new(());
    let mut table = Table::new(16);
    for turn in 0..60 {
        if [0, 20, 44].contains(&turn) {
            let clock = std::time::Instant::now();
            let r = think(&middle, 12, &mut Table::new(20));
            let s = clock.elapsed().as_secs_f64();
            println!(
                "turn {turn}: depth {} with {} nodes in {s:.2} s, {:.2} M nodes/s",
                r.depth,
                r.nodes,
                r.nodes as f64 / s / 1e6
            );
        }
        let Some(mv) = think(&middle, 3, &mut table).best else {
            break;
        };
        middle.apply(mv).unwrap();
    }
}
