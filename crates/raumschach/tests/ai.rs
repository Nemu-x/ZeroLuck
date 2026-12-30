//! What the search finds, and that more of it plays better.

mod common;

use ai_core::{Evaluate, Limits, MATE, PROVEN, Report, Settings, Table, search, search_with};
use common::{moves, mv, position, random_positions};
use game_core::Outcome::{self, Draw, Ongoing, Win};
use game_core::Player::{self, First, Second};
use game_core::{Game, mix};
use raumschach::{Move, Raumschach};

fn think(g: &Raumschach, max_depth: u8, max_nodes: u64) -> Report<Move> {
    let limits = Limits {
        max_depth,
        max_nodes,
    };
    search(g, limits, &mut Table::new(14), &mut || false)
}

/// Lets the search play both sides to the end.
fn finish(mut g: Raumschach, plies: usize, nodes: u64) -> Outcome {
    for _ in 0..plies {
        if g.outcome() != Ongoing {
            break;
        }
        g.apply(think(&g, 12, nodes).best.unwrap()).unwrap();
    }
    g.outcome()
}

#[test]
fn mates_at_once() {
    let g = position("KCb2 QBe5", "KAa1 NDd4", First);
    let r = think(&g, 3, 20_000);
    let mut after = g.clone();
    after.apply(r.best.unwrap()).unwrap();
    assert_eq!(after.outcome(), Win(First, "checkmate"));
    assert_eq!(r.score, MATE - 1);
}

#[test]
fn sees_the_shortest_game_coming() {
    let mut g = Raumschach::new(());
    common::play(&mut g, "Bb1-Dd3 Dd5-Bb3 Bc1-Dc3");
    let r = think(&g, 2, 50_000);
    assert_eq!(r.best, Some(mv(&g, "Dc5-Ac2")));
    assert_eq!(r.score, MATE - 1);
}

#[test]
fn takes_what_is_loose_and_leaves_what_is_guarded() {
    let g = position("KAa1 RCc3 PAc3", "KEe5 NCc5 PEa3", First);
    assert_eq!(think(&g, 4, 100_000).best, Some(mv(&g, "Cc3-Cc5")));
    let g = position("KAa1 QCc3 PAb2 PAa2", "KEe4 NCc5 RDc5", First);
    assert_ne!(think(&g, 4, 100_000).best, Some(mv(&g, "Cc3-Cc5")));
}

#[test]
fn a_pawn_becomes_a_queen() {
    let g = position("KAa1 PEc4", "KBe1 NCa1", First);
    assert_eq!(think(&g, 3, 20_000).best, Some(mv(&g, "Ec4-Ec5=Q")));
}

#[test]
fn a_lost_side_looks_for_a_draw() {
    // Taking the last rook leaves two bare kings.
    let g = position("KAa1 RBa1 RCe4", "KCd4", Second);
    let r = think(&g, 4, 50_000);
    assert_eq!(r.best, Some(mv(&g, "Cd4-Ce4")));
}

/// Whether `p` can win within `plies` whatever the other side does.
fn wins(g: &mut Raumschach, p: Player, plies: u32) -> bool {
    match g.outcome() {
        Win(q, _) => return q == p,
        Draw(_) => return false,
        Ongoing if plies == 0 => return false,
        Ongoing => {}
    }
    let mine = g.current_player() == p;
    for m in moves(g) {
        let undo = g.make(m);
        let won = wins(g, p, plies - 1);
        g.unmake(undo);
        if won == mine {
            return mine;
        }
    }
    !mine
}

#[test]
fn short_forced_mates_are_real_and_none_is_missed() {
    let (mut found, mut asked) = (0, 0);
    let mut seen = 0u64;
    random_positions(40, |g| {
        seen += 1;
        if g.outcome() != Ongoing || !mix(seen).is_multiple_of(40) {
            return;
        }
        asked += 1;
        let score = think(g, 3, 400_000).score;
        let real = wins(g, g.current_player(), 3);
        if score > PROVEN && MATE - score <= 3 {
            assert!(real, "{:?}", g.cells());
            found += 1;
        }
        assert_eq!(real, score >= MATE - 3, "{:?}", g.cells());
    });
    assert!(asked > 200 && found > 5, "{found} of {asked}");
}

#[test]
fn a_queen_mates_a_bare_king() {
    let g = position("KAa1 QCe5", "KCc4", First);
    assert_eq!(finish(g, 60, 60_000), Win(First, "checkmate"));
}

#[test]
fn searches_repeat_themselves() {
    let g = Raumschach::new(());
    let (a, b) = (think(&g, 5, 30_000), think(&g, 5, 30_000));
    assert_eq!((a.best, a.score, a.nodes), (b.best, b.score, b.nodes));
}

fn duel(strong: u64, weak: u64, pairs: u64) -> (u32, u32) {
    let (mut won, mut lost) = (0, 0);
    for game in 0..pairs * 2 {
        let mut g = Raumschach::new(());
        for ply in 0..4 {
            let list = moves(&g);
            g.make(list[mix((game / 2) << 8 | ply) as usize % list.len()]);
        }
        let me = [First, Second][game as usize % 2];
        let mut tables = [Table::new(14), Table::new(14)];
        while g.outcome() == Ongoing {
            let mine = g.current_player() == me;
            let settings = Settings::new(Limits {
                max_depth: 12,
                max_nodes: if mine { strong } else { weak },
            });
            let table = &mut tables[usize::from(mine)];
            let r = search_with(&g, &settings, table, &mut |_| false);
            g.make(r.best.unwrap());
        }
        match g.outcome() {
            Win(p, _) if p == me => won += 1,
            Win(..) => lost += 1,
            _ => {}
        }
    }
    (won, lost)
}

#[test]
fn thinking_more_wins_more() {
    let (won, lost) = duel(4_000, 300, 12);
    println!("{won} won, {lost} lost");
    assert!(won >= 18 && lost <= 3, "{won} won, {lost} lost");
}

#[test]
fn the_start_is_nearly_even() {
    let score = Raumschach::new(()).evaluate();
    assert!((0..100).contains(&score), "{score}");
}
