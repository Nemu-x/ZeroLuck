//! Search cost per depth from the start and from random middlegames, and perft speed.

use ai_core::{Evaluate, Limits, Table, search};
use fanorona::Fanorona;
use game_core::{Game, mix};
use std::time::Instant;

fn perft(g: &mut Fanorona, depth: u32) -> u64 {
    if depth == 0 {
        return 1;
    }
    let mut moves = Vec::new();
    g.legal_moves(&mut moves);
    let mut n = 0;
    for m in moves {
        let undo = g.make(m);
        n += perft(g, depth - 1);
        g.unmake(undo);
    }
    n
}

fn main() {
    for depth in 1..=10 {
        let start = Instant::now();
        let n = perft(&mut Fanorona::new(()), depth);
        println!("perft {depth}: {n} in {} ms", start.elapsed().as_millis());
    }
    first_iteration();
    for (seed, turns) in [(0, 0), (1, 2), (2, 2), (3, 4), (4, 4), (5, 6), (6, 8)] {
        let mut g = Fanorona::new(());
        let (mut done, mut step) = (0, 0);
        while done < turns {
            let mut moves = Vec::new();
            g.legal_moves(&mut moves);
            let side = g.current_player();
            g.make(moves[mix(seed << 16 | step) as usize % moves.len()]);
            step += 1;
            done += u8::from(g.current_player() != side);
        }
        print!("after {turns} random turns, eval {}:", g.evaluate());
        for max_depth in 1..=6 {
            let start = Instant::now();
            let limits = Limits {
                max_depth,
                max_nodes: 1_000_000,
            };
            let r = search(&g, limits, &mut Table::new(20), &mut || false);
            print!(
                " d{} {}n {}ms {}",
                r.depth,
                r.nodes,
                start.elapsed().as_millis(),
                r.score
            );
            if r.depth < max_depth {
                break;
            }
        }
        println!();
    }
}

/// Cost of the first iteration over positions from random games.
fn first_iteration() {
    let mut nodes = vec![];
    for seed in 100..160u64 {
        let mut g = Fanorona::new(());
        for step in 0..30 {
            let mut moves = Vec::new();
            g.legal_moves(&mut moves);
            let Some(n) = moves.len().checked_sub(1) else {
                break;
            };
            let limits = Limits {
                max_depth: 1,
                max_nodes: 1_000_000,
            };
            nodes.push(search(&g, limits, &mut Table::new(12), &mut || false).nodes);
            g.make(moves[mix(seed << 16 | step) as usize % (n + 1)]);
        }
    }
    nodes.sort_unstable();
    let at = |share: f64| nodes[((nodes.len() - 1) as f64 * share) as usize];
    println!(
        "depth 1 nodes over {} positions: median {}, 90% {}, 99% {}, max {}",
        nodes.len(),
        at(0.5),
        at(0.9),
        at(0.99),
        at(1.0)
    );
}
