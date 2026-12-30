//! Every rule of the Copenhagen page, with cases that must not trigger it.
//! `A` attacker, `D` defender, `K` king, `+` an empty restricted square.

mod common;

use common::{board, captured, draw, moves, mv, play, sq};
use game_core::Outcome::{Draw, Ongoing, Win};
use game_core::Player::{self, First, Second};
use game_core::{Game, GameError};
use tafl::{Move, QUIET_LIMIT, Tafl};

fn after(side: Player, drawing: &str, line: &str) -> Tafl {
    let mut g = board(side, drawing);
    assert_eq!(g.outcome(), Ongoing, "the drawing must not be over");
    play(&mut g, line);
    g
}
fn targets(g: &Tafl, from: &str) -> Vec<String> {
    let mut to: Vec<u8> = moves(g)
        .into_iter()
        .filter(|m| m.from == sq(from))
        .map(|m| m.to)
        .collect();
    to.sort_unstable();
    to.into_iter().map(tafl::square_name).collect()
}

#[test]
fn setup_and_first_player() {
    let g = Tafl::new(());
    let drawn = "
        + . . A A A A A . . +
        . . . . . A . . . . .
        . . . . . . . . . . .
        A . . . . D . . . . A
        A . . . D D D . . . A
        A A . D D K D D . A A
        A . . . D D D . . . A
        A . . . . D . . . . A
        . . . . . . . . . . .
        . . . . . A . . . . .
        + . . A A A A A . . +";
    assert_eq!(
        draw(&g).split_whitespace().collect::<Vec<_>>(),
        drawn.split_whitespace().collect::<Vec<_>>()
    );
    assert_eq!(g, board(First, drawn));
    assert_eq!(
        (g.attackers().count_ones(), g.defenders().count_ones()),
        (24, 12)
    );
    assert_eq!(g.current_player(), First);
    assert_eq!(moves(&g).len(), 116);
}

#[test]
fn pieces_slide_like_rooks_and_never_jump() {
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . K .
        . . . D . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . A . . A . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . D . . . . . . +",
    );
    assert_eq!(
        targets(&g, "d4"),
        ["d2", "d3", "a4", "b4", "c4", "e4", "f4", "d5", "d6", "d7"]
    );
    // Not the player's own piece, not a diagonal, not over a man.
    let mut h = g.clone();
    for bad in ["d8-d9", "d4-e5", "d4-d9", "d4-d8", "d4-d4", "c9-c10"] {
        assert_eq!(h.apply(mv(bad)), Err(GameError::IllegalMove), "{bad}");
    }
    assert_eq!(h, g);
}

/// All may cross the empty throne; nobody else may stop on it or on a corner.
#[test]
fn only_the_king_stops_on_restricted_squares() {
    let g = board(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . A . . .
        . . . . . K . . . . .
        . . . . . . . . . . .
        . . D . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . D . . . . . . +",
    );
    assert_eq!(
        targets(&g, "c6"),
        [
            "c1", "c2", "c3", "c4", "c5", "a6", "b6", "d6", "e6", "g6", "h6", "i6", "j6", "k6",
            "c7", "c8", "c9", "c10", "c11"
        ]
    );
    // A man on the edge line stops short of the corner.
    assert_eq!(
        targets(&g, "d1"),
        [
            "b1", "c1", "e1", "f1", "g1", "h1", "i1", "j1", "d2", "d3", "d4", "d5", "d6", "d7",
            "d8", "d9", "d10", "d11"
        ]
    );
    // The king may come back to the throne, stop there or cross it.
    let king = targets(&g, "f8");
    assert!(king.contains(&"f6".into()) && king.contains(&"f5".into()));
    // An occupied throne cannot be crossed.
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . A . . K . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    assert_eq!(
        targets(&g, "c6"),
        [
            "c1", "c2", "c3", "c4", "c5", "a6", "b6", "d6", "e6", "c7", "c8", "c9", "c10", "c11"
        ]
    );
}

/// One arrival can take up to three men.
#[test]
fn sandwich_captures_in_every_direction() {
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . A . + . . . . .
        . . . D . . . . . . .
        . A D . D A . . . . .
        . . . . . . . . . . .
        . . . A . . . . . . .
        + . . . . . . . . . +",
        "d2-d4",
    );
    assert_eq!(taken, ["c4", "d5", "e4"]);
    // The defenders take the same way.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . D . + . . . . .
        . . . A . . . . . . .
        . D A . A D . . . . .
        . . . . . . . . . . .
        . . . D . . . . . . .
        + . . . . . . . . . +",
        "d2-d4",
    );
    assert_eq!(taken, ["c4", "d5", "e4"]);
}

#[test]
fn no_capture_without_a_straight_sandwich() {
    // Diagonal and one-sided contact does nothing.
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . A . . . . . . .
        . . D . . . . . . . .
        . . . . . . . . . . .
        . A . . . . . . . . .
        + . . . . . . . . . +",
        "b2-b4",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // Two men side by side in the open protect each other.
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . A D D . . . . . . .
        . . . . . . . . . . .
        . . . . A . . . . . .
        + . . . . . . . . . +",
        "e2-e4",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // The far side is empty.
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . K . . . . . . . .
        . . D . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . A . . . . . . +",
        "d1-d4",
    );
    assert!(taken.is_empty(), "{taken:?}");
}

#[test]
fn moving_between_two_enemies_is_safe() {
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . D . D . . . . . . .
        . . . . . . . . . . .
        . . A . . . . . . A .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c3-c5",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // And it stays safe when somebody else moves.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . D . D . . . . . . .
        . . . . . . . . . . .
        . . A . . . . . . A .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c3-c5 h8-h9 j3-j4",
    );
    assert!(g.piece_at(sq("c5")).is_some());
}

#[test]
fn the_king_is_armed() {
    // As the piece that moves.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . K . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . D . . . . . . . .
        + . . . . . . . . . +",
        "c6-c4",
    );
    assert_eq!(taken, ["c3"]);
    // As the piece that waits.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . K . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . D . . .
        + . . . . . . . . . +",
        "h2-c2",
    );
    assert_eq!(taken, ["c3"]);
}

#[test]
fn corners_are_hostile_to_both_sides_and_the_edge_to_nobody() {
    let taken = captured(
        First,
        "
        + D . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c9-c11",
    );
    assert_eq!(taken, ["b11"]);
    let taken = captured(
        Second,
        "
        + A . . . . . . . . +
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c9-c11",
    );
    assert_eq!(taken, ["b11"]);
    // Pressed against the edge is not a sandwich.
    let taken = captured(
        First,
        "
        + . . . D . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . A . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "e8-e10",
    );
    assert!(taken.is_empty(), "{taken:?}");
}

#[test]
fn the_empty_throne_is_hostile_to_both_sides() {
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . D . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-f4",
    );
    assert_eq!(taken, ["f5"]);
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . A . . . . .
        . . D . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-f4",
    );
    assert_eq!(taken, ["f5"]);
}

#[test]
fn the_occupied_throne_is_hostile_to_attackers_only() {
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . K . . . . .
        . . . . . D . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-f4",
    );
    assert!(taken.is_empty(), "{taken:?}");
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . K . . . . .
        . . . . . A . . . . .
        . . D . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-f4",
    );
    assert_eq!(taken, ["f5"]);
}

#[test]
fn shieldwall_takes_a_whole_row() {
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . D D D . . . . .
        + . . A A A D . . . +",
        "c3-c1",
    );
    assert_eq!(taken, ["d1", "e1", "f1"]);
    // Along a file, and with the least possible row.
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        A . . . . . . . . . .
        D A . . . + . . . . .
        D A . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-a4",
    );
    assert_eq!(taken, ["a5", "a6"]);
    // A corner stands in for one bracket.
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . A A .
        + . . . . A . . D D +",
        "f1-h1",
    );
    assert_eq!(taken, ["i1", "j1"]);
    // The king as part of the wall.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . K D . . . . . .
        + . . A A D . . . . +",
        "c3-c1",
    );
    assert_eq!(taken, ["d1", "e1"]);
    // The king as the bracket.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . K . . . . . . . .
        . . . D D . . . . . .
        + . . A A D . . . . +",
        "c3-c1",
    );
    assert_eq!(taken, ["d1", "e1"]);
}

#[test]
fn shieldwall_needs_every_front_and_both_brackets() {
    // Nobody in front of e1.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . D . D . . . . .
        + . . A A A D . . . +",
        "c3-c1",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // An attacker of the row's own side in front of e1.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . D A D . . . . .
        + . . A A A D . . . +",
        "c3-c1",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // The far end is open.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . D D D . . . . .
        + . . A A A . . . . +",
        "c3-c1",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // A gap in the row.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . D D D . . . . .
        + . . A . A D . . . +",
        "c3-c1",
    );
    assert!(taken.is_empty(), "{taken:?}");
    // A row off the edge.
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . . D D . . . . . .
        . . . A A D . . . . .
        + . . . . . . . . . +",
        "c4-c2",
    );
    assert!(taken.is_empty(), "{taken:?}");
}

/// Reading: the page takes a row "by bracketing"; filling the last front does nothing.
#[test]
fn shieldwall_is_closed_by_a_bracket_not_by_a_front_piece() {
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . D . . . . . .
        . . . . . . . . . . .
        . . . D . . . . . . .
        + . D A A D . . . . +",
        "e4-e2",
    );
    assert!(taken.is_empty(), "{taken:?}");
}

/// Reading: a corner replaces the bracket "at one end" only, so a full edge is safe
/// and no arrival can take it.
#[test]
fn two_corners_cannot_bracket_a_row() {
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . A .
        . . . . . . . . . . .
        . A A A A A A A A . .
        + D D D D D D D D D +",
        "j4-j2",
    );
    assert!(taken.is_empty(), "{taken:?}");
}

/// The men beside him go, he stays, and he counts as a member of the row.
#[test]
fn shieldwall_spares_the_king() {
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . A A A . . . . .
        + . . D K D A . . . +",
        "c4-c1",
    );
    assert_eq!(g.king(), Some(sq("e1")));
    assert_eq!(g.defenders(), 0);
    assert_eq!(g.outcome(), Ongoing);
    // The square in front of the king must be taken too.
    let taken = captured(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . A . . . . . . .
        + . . D K A . . . . +",
        "c4-c1",
    );
    assert!(taken.is_empty(), "{taken:?}");
}

#[test]
fn king_reaching_any_corner_wins() {
    for corner in ["a1", "k1", "a11", "k11"] {
        let edge = Move {
            from: sq("f6"),
            to: sq(if corner.ends_with("11") { "f11" } else { "f1" }),
        };
        let mut g = board(
            Second,
            "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . A . . . K . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        );
        g.apply(edge).unwrap();
        assert_eq!(g.outcome(), Ongoing, "the edge alone is no escape");
        play(&mut g, "b6-b5");
        g.apply(Move {
            from: edge.to,
            to: sq(corner),
        })
        .unwrap();
        assert_eq!(g.outcome(), Win(Second, "corner"));
        assert!(moves(&g).is_empty());
        assert_eq!(g.apply(mv("b5-b6")), Err(GameError::GameOver));
    }
}

#[test]
fn king_is_captured_from_four_sides() {
    // In the open.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . A . . . . . . .
        . . A K A . . . . . .
        . . . . . . A . . . .
        + . . . . . . . . . +",
        "g2-d2",
    );
    assert_eq!(g.outcome(), Win(First, "captured"));
    assert_eq!(g.king(), None);
    // On the throne.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . A . . . . .
        . . . . A K A . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c5-f5",
    );
    assert_eq!(g.outcome(), Win(First, "captured"));
    // Beside the throne three are enough.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . A K A . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-f4",
    );
    assert_eq!(g.outcome(), Win(First, "captured"));
    // On another side of the throne.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . A . . . . . .
        . . . . K + . . . . .
        . . . . A . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . A . . . . . . .
        + . . . . . . . . . +",
        "d2-d6",
    );
    assert_eq!(g.outcome(), Win(First, "captured"));
}

#[test]
fn king_survives_an_incomplete_ring() {
    // Three sides in the open.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . A K A . . . . . .
        . . . . . . A . . . .
        + . . . . . . . . . +",
        "g2-d2",
    );
    assert_eq!(g.outcome(), Ongoing);
    // His own man on the fourth side.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . D . . . . . . .
        . . A K A . . . . . .
        . . . . . . A . . . .
        + . . . . . . . . . +",
        "g2-d2",
    );
    assert_eq!(g.outcome(), Ongoing);
    // Three sides on the throne.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . A K A . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c5-f5",
    );
    assert_eq!(g.outcome(), Ongoing);
    // Two sides beside the throne.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . A K . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "c4-f4",
    );
    assert_eq!(g.outcome(), Ongoing);
    // Diagonal to the throne it does not help.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . A . . .
        . . . A K . . . . . .
        . . . . A . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "h6-g6",
    );
    assert_eq!(g.outcome(), Ongoing);
}

#[test]
fn king_cannot_be_captured_on_the_edge() {
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . A . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . A K A . . . . +",
        "e4-e2",
    );
    assert_eq!(g.outcome(), Ongoing);
    // Not even beside a hostile corner.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . A . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + K A . . . . . . . +",
        "b4-b2",
    );
    assert_eq!(g.outcome(), Ongoing);
}

/// Only an attacker's arrival closes the trap.
#[test]
fn king_may_step_into_a_closed_pocket() {
    let mut g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        A . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . K . . . . .
        . . . . A . A . . . .
        . . . . . A . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "f6-f5",
    );
    assert_eq!(g.outcome(), Ongoing);
    assert_eq!(g.king(), Some(sq("f5")));
    // Moves elsewhere do not close it either; going away and coming back does.
    play(&mut g, "a8-a9 h8-h9");
    assert_eq!(g.outcome(), Ongoing);
    play(&mut g, "f4-f3 h9-h8 f3-f4");
    assert_eq!(g.outcome(), Win(First, "captured"));
}

#[test]
fn exit_fort_wins() {
    // The first diagram of the page.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . . . . . . .
        . . . . . . D . . . .
        . . . . . . . . . . .
        . . . . D D . . . . .
        + . . D K . . . . . +",
        "g4-g1",
    );
    assert_eq!(g.outcome(), Win(Second, "fort"));
    // The second one.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . D . . . . .
        . . . . . . . . . . .
        . . . . D . . . . . .
        . . . . D . D . . . .
        + . . . D K D . . . +",
        "f5-f3",
    );
    assert_eq!(g.outcome(), Win(Second, "fort"));
    // Leaning on a corner, which no attacker can enter.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . D D . . . . . . . .
        + K . . . . . D . . +",
        "h1-c1",
    );
    assert_eq!(g.outcome(), Win(Second, "fort"));
    // Attackers all around do not change it.
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . A A . . . . .
        . . . A D D A . . . .
        + . A D K . D A . . +",
    );
    assert_eq!(g.outcome(), Win(Second, "fort"));
    // A corridor from the side of the board.
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . A . . .
        . . . . . . . . . . .
        D D D . . . . . . . .
        K . . D . + . . . . .
        D D D D . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    assert_eq!(g.outcome(), Win(Second, "fort"));
}

#[test]
fn exit_fort_fails_when_it_can_be_broken() {
    // Open at f2.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . . . . + . . . . .
        A . . . . . . . . . .
        . . . . . . D . . . .
        . . . . . . . . . . .
        . . . . D . . . . . .
        + . . D K . . . . . +",
        "g4-g1",
    );
    assert_eq!(g.outcome(), Ongoing);
    // f3 can be taken between e3 and g3.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . D . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . D . D . . . .
        + . . . D K D . . . +",
        "f5-f3",
    );
    assert_eq!(g.outcome(), Ongoing);
    // b2 can be taken between a2 and c2.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . D . . . . . . . . .
        + K . . . . . D . . +",
        "h1-c1",
    );
    assert_eq!(g.outcome(), Ongoing);
    // d6 can be taken between d5 and d7.
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . A . . .
        . . . . . . . . . . .
        D D D . . . . . . . .
        K . . D . + . . . . .
        D D D . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    assert_eq!(g.outcome(), Ongoing);
    // The king has no move.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . D . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . . . . . . .
        . . . . . D . . . . .
        . . . . . . . . . . .
        . . . . D . . . . . .
        + . . D K . . . . . +",
        "f4-f1",
    );
    assert_eq!(g.outcome(), Ongoing);
}

#[test]
fn exit_fort_must_not_hold_an_attacker() {
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . D D . . . . .
        . . . . D . D . . . .
        . . . . D . D . . . .
        + . . . D K D . . . +",
    );
    assert_eq!(g.outcome(), Win(Second, "fort"));
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . D D . . . . .
        . . . . D A D . . . .
        . . . . D . D . . . .
        + . . . D K D . . . +",
    );
    assert_eq!(g.outcome(), Ongoing);
}

#[test]
fn exit_fort_needs_the_king_on_the_edge() {
    let mut g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        A . . . . D . . . . .
        . . . . . . . . . . .
        . . . . D . . . . . .
        . . . . D K D . . . .
        + . . . D . D . . . +",
        "f5-f3",
    );
    assert_eq!(g.outcome(), Ongoing);
    play(&mut g, "c9-c8 f2-f1");
    assert_eq!(g.outcome(), Win(Second, "fort"));
}

#[test]
fn unbroken_ring_wins() {
    // The diagram of the page: links may be diagonal.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . A A A . . . . .
        . . A . D . A A . . .
        . A . D . D . . A . .
        A . . D . . D . A . .
        A . . D . + . D A . .
        . A . . D K . . . A .
        . A . D . . D . . A .
        . . A . . D . . A . .
        . . . A A A . . . . A
        + . . . . . A . . . +",
        "k2-h2",
    );
    assert_eq!(g.outcome(), Win(First, "encircled"));
    // Reading: separate pockets count, as nobody is left outside.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . A . . . A . .
        . . . . . . . A D A .
        . . . . . . . . A . .
        . . A A . + . . . . .
        . A K . . . . . . . .
        . . A A . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
        "e9-e5",
    );
    assert_eq!(g.outcome(), Win(First, "encircled"));
}

#[test]
fn ring_must_be_closed_hold_everybody_and_stay_off_the_edge() {
    // One gap.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . A A A . . . . .
        . . A . D . A A . . .
        . A . D . D . . A . .
        A . . D . . D . A . .
        A . . D . + . D A . .
        . A . . D K . . . A .
        . A . D . . D . . A .
        . . A . . D . . A . .
        . . . A A A . . . . A
        + . . . . . A . . . +",
        "k2-k3",
    );
    assert_eq!(g.outcome(), Ongoing);
    // A defender outside.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . A A A . . . . .
        . . A . D . A A . . D
        . A . D . D . . A . .
        A . . D . . D . A . .
        A . . D . + . D A . .
        . A . . D K . . . A .
        . A . D . . D . . A .
        . . A . . D . . A . .
        . . . A A A . . . . A
        + . . . . . A . . . +",
        "k2-h2",
    );
    assert_eq!(g.outcome(), Ongoing);
    // Reading: a chain that leans on the edge is no ring.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . A A A . . . . .
        . . A . D . A A . . .
        A A . D . D . . A . .
        . . . D . . D . A . .
        . . . D . + . D A . .
        A A . . D K . . . A .
        . A . D . . D . . A .
        . . A . . D . . A . .
        . . . A A A . . . . A
        + . . . . . A . . . +",
        "k2-h2",
    );
    assert_eq!(g.outcome(), Ongoing);
}

#[test]
fn third_occurrence_loses_for_the_king() {
    let cycle = "d11-c11 f8-g8 c11-d11 g8-f8";
    let mut g = Tafl::new(());
    play(&mut g, cycle);
    assert!(g.is_repeated());
    assert_eq!(g.outcome(), Ongoing);
    play(&mut g, cycle);
    assert_eq!(g.outcome(), Win(First, "repetition"));
    // The king's shuffle drawn on the page.
    let mut g = board(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . A . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        A . . . . . . . . . .
        K . A . . . . . . . .
        A . . . . . . . . . .
        + . . . . . . . . . +",
    );
    play(&mut g, "a3-b3 a2-b2 b3-a3 b2-a2 a3-b3 a2-b2 b3-a3");
    assert_eq!(g.outcome(), Ongoing);
    play(&mut g, "b2-a2");
    assert_eq!(g.outcome(), Win(First, "repetition"));
}

#[test]
fn same_squares_with_the_other_side_on_move_are_no_repetition() {
    let start = Tafl::new(());
    let mut g = start.clone();
    play(&mut g, "d11-c11 f8-g8 c11-b11 g8-f8 b11-d11");
    assert_eq!(draw(&g), draw(&start));
    assert_ne!(g.position_key(), start.position_key());
    assert!(!g.is_repeated());
}

#[test]
fn no_legal_move_loses() {
    // The king alone, shut in on the edge.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . A . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . A K A . . . . +",
        "e4-e2",
    );
    assert_eq!(g.outcome(), Win(First, "blocked"));
    // Next to a corner he still has a move.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . A . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + K A . . . . . . . +",
        "b4-b2",
    );
    assert_eq!(g.outcome(), Ongoing);
    // The corner is no way out for an attacker.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . D . . . . . . . . .
        . . . . . . . . . . .
        D . . . . . . . . . .
        A . . . . . . . . . .
        + . . . . . . . . . +",
        "b5-b2",
    );
    assert_eq!(g.outcome(), Win(Second, "blocked"));
    // No attackers left at all.
    let g = after(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        . . A . . . . . . . .
        . . D . . . . . . . .
        + . . . . . . . . . +",
        "h4-c4",
    );
    assert_eq!(g.outcome(), Win(Second, "blocked"));
    // Nobody may stop on the throne.
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . D . . . . .
        . . . . . + . . . . .
        . . . . D A D . . . .
        . . . . . D . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    assert_eq!(g.outcome(), Win(Second, "blocked"));
    // Crossing it is a move.
    let g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . D . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . D A D . . . .
        . . . . . D . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    assert_eq!(g.outcome(), Ongoing);
    assert_eq!(moves(&g), [mv("f5-f7")]);
}

/// A move without capture that neither ends the game nor repeats a position;
/// the attackers may only use the piece on `walker`.
fn waiting_move(g: &mut Tafl, walker: u8) -> Move {
    let (attack, quiet) = (g.current_player() == First, g.quiet());
    moves(g)
        .into_iter()
        .filter(|m| !attack || m.from == walker)
        .find(|&m| {
            let undo = g.make(m);
            let over = g.outcome() != Ongoing && g.quiet() < QUIET_LIMIT;
            let fine = !over && !g.is_repeated() && g.quiet() == quiet + 1;
            g.unmake(undo);
            fine
        })
        .expect("a waiting move")
}
fn wait(g: &mut Tafl, walker: &str) {
    let mut walker = sq(walker);
    while g.quiet() < QUIET_LIMIT {
        assert_eq!(g.outcome(), Ongoing);
        let m = waiting_move(g, walker);
        if m.from == walker {
            walker = m.to;
        }
        g.apply(m).unwrap();
    }
}

/// Reading: 200 actions without a capture stand for "not possible to end the game".
#[test]
fn game_nobody_can_finish_is_stopped() {
    let mut g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . A . . . . . A . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . K . . . . . .
        . . . D . . . . . . .
        . . . . . . . . . . .
        . . . . . . . D . . .
        + . . . . . . . . . +",
    );
    wait(&mut g, "i9");
    assert_eq!(g.outcome(), Draw("quiet"));
    assert!(moves(&g).is_empty());
    // A capture starts the count again.
    let g = after(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . A . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . K . . . .
        . . . D A . . . . . .
        . . . . . . . . . . .
        . . A . . . . D . . .
        + . . . . . . . . . +",
        "i9-i8 d4-d5 i8-i9 d5-d4 c2-c4",
    );
    assert_eq!(g.quiet(), 0);
    assert_eq!(g.serialize().len(), 37 + 8);
}

/// The same count, but no way to any corner: the page calls this lost.
#[test]
fn king_shut_in_cannot_wait_for_the_draw() {
    let mut g = board(
        First,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . A . .
        . . . . . . . . . . .
        A A A A . . . . . . .
        . . . . A + . . . . .
        . D D . A . . . . . .
        . K . . A . . . . . .
        A A A A . . . . . . .
        . . . . . . . . . . .
        + . . . . . . . . . +",
    );
    wait(&mut g, "i9");
    assert_eq!(g.outcome(), Win(First, "perpetual"));
}

#[test]
fn one_move_can_take_a_row_and_a_man_together() {
    let taken = captured(
        Second,
        "
        + . . . . . . . . . +
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . . . . . . K . . .
        . . . . . . . . . . .
        . . . . . + . . . . .
        . . . . . . . . . . .
        . . . . . . . . . . .
        . . D . . . . . . . .
        . . A D D . . . . . .
        + D . A A D . . . . +",
        "b1-c1",
    );
    assert_eq!(taken, ["c2", "d1", "e1"]);
}

#[test]
fn drawings_that_cannot_be_are_rejected() {
    let make = |a: &[u8], d: &[u8], k| Tafl::from_position(a, d, k, First).is_ok();
    assert!(make(&[1], &[2], 3));
    assert!(!make(&[1], &[1], 3), "two men on a square");
    assert!(!make(&[1, 1], &[], 3), "listed twice");
    assert!(!make(&[1], &[3], 3), "a man under the king");
    assert!(!make(&[0], &[], 3), "a man on a corner");
    assert!(!make(&[], &[60], 3), "a man on the throne");
    assert!(
        !make(&[121], &[], 3) && !make(&[], &[], 121),
        "off the board"
    );
    let many: Vec<u8> = (1..10).chain(11..27).collect();
    assert!(
        !make(&many, &[], 100) && !make(&[], &many[..13], 100),
        "too many men"
    );
}
