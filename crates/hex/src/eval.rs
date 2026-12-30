//! A static score by shortest connection. The Hex search does not use it; it lets
//! Hex run on the shared alpha-beta search, for comparison.

use crate::Hex;
use crate::board::{Board, EMPTY, Geometry, NODES, TOP, colour};
use ai_core::Evaluate;
use game_core::Game;

impl Evaluate for Hex {
    /// How many stones fewer the player on move needs than the opponent.
    fn evaluate(&self) -> i32 {
        let geo = Geometry::new(usize::from(self.size()));
        let board = Board::new(self);
        let me = self.current_player();
        let need = |p| shortest(&geo, &board, colour(p));
        need(me.other()) * 100 - need(me) * 100 + 50
    }
}

/// Stones `c` still needs to join its sides if the opponent passes.
pub fn shortest(geo: &Geometry, board: &Board, c: u8) -> i32 {
    let mut cost = [i32::MAX; NODES];
    let (from, to) = (TOP + 2 * (c - 1), TOP + 2 * c - 1);
    let mut level: Vec<u8> = (0..geo.count as u8)
        .filter(|x| geo.ring[usize::from(*x)].contains(&from))
        .collect();
    let mut next = vec![];
    for spent in 0.. {
        while let Some(x) = level.pop() {
            let i = usize::from(x);
            if cost[i] != i32::MAX || (board.at(x) != c && board.at(x) != EMPTY) {
                continue;
            }
            // Empty cells are entered one level later.
            if board.at(x) == EMPTY && !next.contains(&x) {
                next.push(x);
                continue;
            }
            if board.at(x) == EMPTY {
                continue;
            }
            cost[i] = spent;
            if geo.ring[i].contains(&to) {
                return spent;
            }
            level.extend(geo.ring[i].iter().filter(|n| usize::from(**n) < geo.count));
        }
        if next.is_empty() {
            break;
        }
        for x in std::mem::take(&mut next) {
            let i = usize::from(x);
            if cost[i] != i32::MAX {
                continue;
            }
            cost[i] = spent + 1;
            if geo.ring[i].contains(&to) {
                return spent + 1;
            }
            level.extend(geo.ring[i].iter().filter(|n| usize::from(**n) < geo.count));
        }
    }
    geo.count as i32
}
