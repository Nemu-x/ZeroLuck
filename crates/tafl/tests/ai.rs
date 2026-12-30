//! What the search finds on tactical boards, and that more of it plays better.

mod common;

use ai_core::{Limits, MATE, Table, search};
use common::{board, moves, mv, think};
use game_core::Outcome::{self, Ongoing, Win};
use game_core::Player::{self, First, Second};
use game_core::{Game, mix};
use tafl::Tafl;

const FORCED: i32 = MATE - 100;

/// Lets the search play both sides to the end.
fn finish(mut g: Tafl, plies: usize) -> Outcome {
    for _ in 0..plies {
        if g.outcome() != Ongoing {
            break;
        }
        g.apply(think(&g, 5, 20_000).best.unwrap()).unwrap();
    }
    g.outcome()
}

#[test]
fn king_takes_an_open_corner() {
    let g = board(
        Second,
        "
        + . . . . . . . . . +
        . . . A . . . . . . .
        . A . . . . . . A . .
        . . . . . D . . . . .
        A . . . D . D . . . .
        . . . A . + . . . A .
        . . . . D . . . . . .
        . . . . . . . . . . .
        . A . . . . . . A . .
        . . . . . A . . . . .
        + . . . K . . A . . +",
    );
    let r = think(&g, 3, 20_000);
    assert_eq!(r.best, Some(mv("e1-a1")));
    assert!(r.score > FORCED);
}

#[test]
fn king_finds_a_line_to_two_corners() {
    // From any edge square with both directions open, one attacker cannot block both.
    let g = board(
        Second,
        "
        + . . . . . . . . . +
        . . . A . A . . . . .
        . A . . . . . . A . .
        . . . . . D . . . . .
        A . . . D . D . . . A
        . . . A . + . . . A .
        . . . . D K . A . . .
        . . . . A . . . . . .
        . A . . . . . . A . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    let r = think(&g, 4, 200_000);
    assert_eq!(r.best, Some(mv("f5-f1")));
    assert!(r.score > FORCED);
    assert_eq!(finish(g, 5), Win(Second, "corner"));
}

#[test]
fn attackers_capture_the_king_at_once() {
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . . . . . D . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . A . . . . . . .
        . . A K A . . . . . .
        . . . . . . . . A . .
        + . . . . . . . . . +",
    );
    let r = think(&g, 3, 50_000);
    assert_eq!(r.best, Some(mv("i2-d2")));
    assert!(r.score > FORCED);
}

#[test]
fn attackers_block_the_only_road() {
    // The king threatens f1-a1 and nothing else: g1 is guarded.
    let g = board(
        First,
        "
        + . . . . A . . . . +
        . . A . . . . . A . .
        . A . . . . . . . A .
        . . . . . D . . . . .
        A . . . D . D . . . A
        . . . . . + . . . . .
        A . . . D . D . . . A
        . . . A . . . . . . .
        . A . . . . . . . A .
        . . . . . A . . A . .
        + . . . . K A . . . +",
    );
    let blocks = |g: &Tafl, m| {
        let mut g = g.clone();
        g.apply(m).unwrap();
        !moves(&g).contains(&mv("f1-a1"))
    };
    let all = moves(&g);
    let holding = all.iter().filter(|m| blocks(&g, **m)).count();
    assert!((1..10).contains(&holding), "{holding} of {}", all.len());
    let r = think(&g, 3, 100_000);
    assert!(blocks(&g, r.best.unwrap()));
    assert!(r.score > -FORCED);
}

#[test]
fn defenders_complete_a_fort() {
    // No road to a corner is open, but g4-g1 shuts an unbreakable chamber.
    let g = board(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . A . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . A . . . . . A . .
        . . . . . . D . . . .
        . . . . A A . . . . .
        . . . A D D . A . . .
        + . A D K . . A . . +",
    );
    let r = think(&g, 3, 50_000);
    assert_eq!(r.best, Some(mv("g4-g1")));
    assert!(r.score > FORCED);
}

#[test]
fn search_is_deterministic() {
    let g = Tafl::new(());
    let (a, b) = (think(&g, 4, 30_000), think(&g, 4, 30_000));
    assert_eq!(
        (a.best, a.score, a.nodes, a.depth),
        (b.best, b.score, b.nodes, b.depth)
    );
}

/// Points out of two for `strong` nodes playing `strong_side` against `weak`.
fn duel(seed: u64, strong_side: Player, strong: u64, weak: u64) -> u32 {
    let mut g = Tafl::new(());
    for ply in 0..4 {
        let list = moves(&g);
        g.make(list[mix(seed << 8 | ply) as usize % list.len()]);
    }
    let mut tables = [Table::new(14), Table::new(14)];
    while g.outcome() == Ongoing {
        let side = g.current_player();
        let limits = Limits {
            max_depth: 20,
            max_nodes: if side == strong_side { strong } else { weak },
        };
        let r = search(&g, limits, &mut tables[side.index()], &mut || false);
        g.make(r.best.unwrap());
    }
    match g.outcome() {
        Win(p, _) if p == strong_side => 2,
        Win(..) => 0,
        _ => 1,
    }
}

#[test]
fn more_nodes_beat_fewer_from_both_sides() {
    const PAIRS: u64 = 8;
    let [attack, defence] = [First, Second].map(|side| {
        (0..PAIRS)
            .map(|seed| duel(seed, side, 6_000, 300))
            .sum::<u32>()
    });
    let most = 2 * PAIRS;
    println!("6000 vs 300 nodes: {attack}/{most} attacking, {defence}/{most} defending");
    assert!(attack + defence > 2 * PAIRS as u32);
}
