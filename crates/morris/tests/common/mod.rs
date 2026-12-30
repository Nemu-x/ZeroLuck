//! Plain exhaustive searches over the real rules, to check the AI against: no
//! table, no pruning beyond stopping at a decided result, and no evaluation.

use game_core::{Game, Outcome, Player};
use morris::{Config, MorrisGame, Move, Variant};

pub fn moves<V: Variant>(g: &MorrisGame<V>) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}

pub fn after<V: Variant>(g: &MorrisGame<V>, mv: Move) -> MorrisGame<V> {
    let mut next = g.clone();
    next.apply(mv).unwrap();
    next
}

/// Can `p` force a win within `turns` turns of both players together?
pub fn wins<V: Variant>(g: &mut MorrisGame<V>, p: Player, turns: u32) -> bool {
    match g.outcome() {
        Outcome::Win(q, _) => return q == p,
        Outcome::Draw(_) => return false,
        Outcome::Ongoing => {}
    }
    if turns == 0 {
        return false;
    }
    let me = g.current_player();
    for mv in moves(g) {
        let undo = g.make(mv);
        let left = turns - u32::from(g.current_player() != me);
        let won = wins(g, p, left);
        g.unmake(undo);
        if won == (me == p) {
            return won;
        }
    }
    me != p
}

/// The game value for the player on move (1, 0, -1) if it is settled within
/// `turns` turns whatever happens, otherwise `None`.
pub fn value<V: Variant>(g: &mut MorrisGame<V>, turns: u32) -> Option<i32> {
    let me = g.current_player();
    match g.outcome() {
        Outcome::Win(p, _) => return Some(if p == me { 1 } else { -1 }),
        Outcome::Draw(_) => return Some(0),
        Outcome::Ongoing if turns == 0 => return None,
        Outcome::Ongoing => {}
    }
    let mut best = Some(-1);
    for mv in moves(g) {
        let undo = g.make(mv);
        let same = g.current_player() == me;
        let v = value(g, turns - u32::from(!same)).map(|v| if same { v } else { -v });
        g.unmake(undo);
        if v == Some(1) {
            return v;
        }
        best = best.zip(v).map(|(a, b)| a.max(b));
    }
    best
}

/// Pieces as bit sets, reserves, player on move, turns the tactic takes.
pub type Case = (u32, u32, [u8; 2], Player, u32);

pub fn set_up<V: Variant>(&(first, second, reserve, side, _): &Case) -> MorrisGame<V> {
    let points = |set: u32| (0..24).filter(|p| set >> p & 1 == 1).collect::<Vec<u8>>();
    MorrisGame::from_position(
        Config::default(),
        [&points(first), &points(second)],
        reserve,
        side,
    )
    .unwrap()
}
