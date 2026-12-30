mod common;

use ai_core::{Evaluate, Limits, MATE, Report, Table, search};
use common::*;
use fanorona::{EVAL_LIMIT, Fanorona, Move, Weights, evaluate_with};
use game_core::{Game, Outcome, Player, Player::*};

fn best(g: &Fanorona, max_depth: u8, max_nodes: u64, table: &mut Table) -> Report<Move> {
    let limits = Limits {
        max_depth,
        max_nodes,
    };
    search(g, limits, table, &mut || false)
}
fn fresh(g: &Fanorona, max_depth: u8) -> Report<Move> {
    best(g, max_depth, 200_000, &mut Table::new(16))
}

#[test]
fn evaluation_is_symmetric_bounded_and_repeatable() {
    for seed in 0..200 {
        let g = scattered(seed, 1 + seed as u32 % 7, 1 + seed as u32 % 5);
        let swapped = Fanorona::from_position([g.pieces(Second), g.pieces(First)], Second).unwrap();
        assert_eq!(g.evaluate(), swapped.evaluate(), "{:?}", show(&g));
    }
    for seed in 0..60 {
        let mut g = Fanorona::new(());
        let mut step = 0;
        while let Some(m) = random_move(&g, seed << 32 | step) {
            let score = g.evaluate();
            assert!(score.abs() <= EVAL_LIMIT);
            assert_eq!(score, g.clone().evaluate());
            g.make(m);
            step += 1;
        }
    }
}

#[test]
fn captures_are_played_out_correctly() {
    let w = Weights {
        capture_turns: 40,
        capture_nodes: u32::MAX,
        ..Weights::MATERIAL
    };
    let mut exchanges = 0;
    for seed in 0..400 {
        let g = scattered(seed, 4, 5);
        let settled = Naive::of(&g).settle();
        assert_eq!(evaluate_with(&g, &w), settled, "{:?}", show(&g));
        exchanges += u32::from(settled != -100);
    }
    println!("{exchanges} of 400 positions had captures that changed the count");
    assert!(exchanges > 100);
}

#[test]
fn a_poisoned_capture_is_not_mistaken_for_a_gain() {
    // White has one legal capture. It wins a5, and then Black takes three.
    let g = at(
        [
            "bw..b....",
            "..b.....w",
            "...w...w.",
            ".w...b...",
            "......b..",
        ],
        First,
    );
    assert_eq!(legal(&g), "b5-c5W");
    let after = Naive::of(&g).play(Step::of(moves(&g)[0]));
    assert_eq!((after.count('w'), after.count('b')), (5, 4));
    assert_eq!(Naive::of(&g).settle(), -200);
    // Counting pieces calls this level; playing the captures out does not.
    assert_eq!(evaluate_with(&g, &Weights::MATERIAL), 0);
    assert!(g.evaluate() < -100);
    assert!(fresh(&g, 1).score < -100);
}

/// Every position is settled by an exhaustive search over the naive rules.
#[test]
fn forced_wins_are_found_and_never_invented() {
    let (mut won, mut other, mut choices) = (0, 0, 0);
    for seed in 0..400u64 {
        let g = scattered(seed, 3, 1 + seed as u32 % 3);
        if g.outcome() != Outcome::Ongoing {
            continue;
        }
        let naive = Naive::of(&g);
        let r = fresh(&g, 3);
        assert!(r.depth == 3 || r.score.abs() > MATE - 1000);
        let wins = naive.wins(3);
        assert_eq!(r.score > MATE - 1000, wins, "{:?}", show(&g));
        if !wins {
            other += 1;
            continue;
        }
        won += 1;
        // The chosen action, not only the score, has to keep the win.
        let keeps = |s: Step| {
            let next = naive.play(s);
            if next.side == naive.side {
                next.wins(3)
            } else {
                next.loses(2)
            }
        };
        assert!(keeps(Step::of(r.best.unwrap())), "{:?}", show(&g));
        choices += u32::from(!naive.steps().into_iter().all(keeps));
    }
    println!("{won} forced wins ({choices} with a wrong alternative), {other} others");
    assert!(choices > 20 && other > 20);
}

/// `Fanorona::legal_moves` leads with an action that ends the turn if one exists.
#[test]
fn the_first_iteration_stays_small() {
    // Sequences cost no depth, so a search that chases them would blow up here.
    let mut worst = 0;
    for seed in 0..20u64 {
        let mut g = Fanorona::new(());
        for step in 0..20 {
            let Some(m) = random_move(&g, seed << 32 | step) else {
                break;
            };
            let r = fresh(&g, 1);
            assert_eq!(r.depth, 1, "{:?}", show(&g));
            worst = worst.max(r.nodes);
            let ends = |m: &Move| {
                let mut next = g.clone();
                next.make(*m);
                next.current_player() != g.current_player()
            };
            let list = moves(&g);
            assert_eq!(ends(&list[0]), list.iter().any(ends));
            g.make(m);
        }
    }
    println!("largest first iteration: {worst} nodes");
}

#[test]
fn search_is_deterministic() {
    let g = Fanorona::new(());
    let (a, b) = (fresh(&g, 4), fresh(&g, 4));
    assert_eq!(a.depth, 4);
    assert_eq!((a.best, a.score, a.nodes), (b.best, b.score, b.nodes));
}

/// Two games per opening with sides swapped, at most 5000 nodes per action. Returns wins, draws and losses.
fn paired(deep: u8, shallow: u8, openings: u64) -> [u32; 3] {
    let mut result = [0; 3];
    for opening in 0..openings {
        for deep_side in [First, Second] {
            let mut g = Fanorona::new(());
            let (mut turns, mut step) = (0, 0);
            while turns < 2 {
                let side = g.current_player();
                g.make(random_move(&g, opening << 32 | step).unwrap());
                step += 1;
                turns += u32::from(g.current_player() != side);
            }
            let mut tables = [Table::new(14), Table::new(14)];
            while g.outcome() == Outcome::Ongoing {
                let side: Player = g.current_player();
                let depth = if side == deep_side { deep } else { shallow };
                let r = best(&g, depth, 5_000, &mut tables[side.index()]);
                g.apply(r.best.unwrap()).unwrap();
            }
            let i = match g.outcome() {
                Outcome::Win(p, _) if p == deep_side => 0,
                Outcome::Draw(_) => 1,
                _ => 2,
            };
            result[i] += 1;
        }
    }
    result
}

#[test]
fn deeper_search_is_stronger() {
    let [won, drawn, lost] = paired(4, 1, 12);
    println!("depth 4 vs depth 1 over 24 games: +{won} ={drawn} -{lost}");
    assert!(2 * won + drawn > 24 + 6);
}
