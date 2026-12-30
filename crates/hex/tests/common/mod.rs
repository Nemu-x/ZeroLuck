//! Independent helpers: nothing here uses the engine's own connection code.
#![allow(dead_code)]

use game_core::{Game, Outcome, Player, mix};
use hex::{Config, Hex, Move};
use std::collections::HashMap;

pub fn game(size: u8, pie: bool) -> Hex {
    Hex::new(Config::new(size, pie).unwrap())
}
pub fn moves(g: &Hex) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}
pub fn at(name: &str) -> Move {
    let (col, row) = name.split_at(1);
    Move::Place {
        col: col.as_bytes()[0] - b'a',
        row: row.parse::<u8>().unwrap() - 1,
    }
}
pub fn play(g: &mut Hex, names: &str) {
    for name in names.split_whitespace() {
        let mv = if name == "swap" { Move::Swap } else { at(name) };
        g.apply(mv).unwrap_or_else(|e| panic!("{name}: {e:?}"));
    }
}
/// `X` first, `O` second, `.` empty; spaces are ignored.
pub fn board(size: u8, text: &str) -> Hex {
    let cells: Vec<_> = text
        .chars()
        .filter(|c| !c.is_whitespace())
        .map(|c| match c {
            'X' => Some(Player::First),
            'O' => Some(Player::Second),
            '.' => None,
            _ => panic!("unknown cell {c}"),
        })
        .collect();
    Hex::from_position(Config::new(size, false).unwrap(), &cells, false).unwrap()
}

pub fn random_move(g: &Hex, seed: u64) -> Move {
    let list = moves(g);
    list[mix(seed) as usize % list.len()]
}
/// A random unfinished position with `stones` stones, if this seed gives one.
pub fn random_position(size: u8, stones: u32, seed: u64) -> Option<Hex> {
    let mut g = game(size, false);
    for i in 0..stones {
        if g.outcome() != Outcome::Ongoing {
            return None;
        }
        let mv = random_move(&g, seed << 16 | u64::from(i));
        g.apply(mv).unwrap();
    }
    (g.outcome() == Outcome::Ongoing).then_some(g)
}

/// Plain flood fill over a grid of owners.
pub fn joined(size: u8, owner: impl Fn(u8, u8) -> Option<Player>, p: Player) -> bool {
    let n = i32::from(size);
    let mine = |x: i32, y: i32| owner(x as u8, y as u8) == Some(p);
    let depth = |x: i32, y: i32| if p == Player::First { y } else { x };
    let mut seen = vec![false; (n * n) as usize];
    let mut stack: Vec<(i32, i32)> = (0..n * n)
        .map(|i| (i % n, i / n))
        .filter(|&(x, y)| depth(x, y) == 0 && mine(x, y))
        .collect();
    while let Some((x, y)) = stack.pop() {
        if std::mem::replace(&mut seen[(y * n + x) as usize], true) {
            continue;
        }
        if depth(x, y) == n - 1 {
            return true;
        }
        for dx in -1..=1 {
            for dy in -1..=1 {
                // Equal steps are the two far corners of the rhombus, not neighbours.
                let (a, b) = (x + dx, y + dy);
                if dx != dy && a >= 0 && b >= 0 && a < n && b < n && mine(a, b) {
                    stack.push((a, b));
                }
            }
        }
    }
    false
}

/// Exhaustive solver for boards up to 5x5: tries every move and remembers positions.
#[derive(Default)]
pub struct Solver {
    seen: HashMap<(u32, u32), bool>,
}
impl Solver {
    fn wins(&mut self, n: u8, me: u32, them: u32, first: bool) -> bool {
        // `me` is on move, so only `them` can be connected already.
        let owner = |x: u8, y: u8| {
            let (a, b) = if first { (me, them) } else { (them, me) };
            let bit = y * n + x;
            if a >> bit & 1 != 0 {
                Some(Player::First)
            } else {
                (b >> bit & 1 != 0).then_some(Player::Second)
            }
        };
        let last = if first { Player::Second } else { Player::First };
        if joined(n, owner, last) {
            return false;
        }
        // The stones tell who is on move, except that boards mirror each other.
        let key = if first { (me, them) } else { (!them, !me) };
        if let Some(known) = self.seen.get(&key) {
            return *known;
        }
        let won = (0..n * n)
            .filter(|i| (me | them) >> i & 1 == 0)
            .any(|i| !self.wins(n, them, me | 1 << i, !first));
        self.seen.insert(key, won);
        won
    }
    /// Whether the player on move wins with perfect play.
    pub fn solve(&mut self, g: &Hex) -> bool {
        let n = g.size();
        assert!(n <= 5 && !g.can_swap());
        let me = g.current_player();
        let mask = |p| {
            (0..n * n)
                .filter(|i| g.stone(i % n, i / n) == Some(p))
                .fold(0, |a, i| a | 1 << i)
        };
        if g.outcome() != Outcome::Ongoing {
            return g.outcome() == Outcome::Win(me, "connected");
        }
        self.wins(n, mask(me), mask(me.other()), me == Player::First)
    }
    /// Every winning move, for one board size per solver.
    pub fn winning_moves(&mut self, g: &Hex) -> Vec<Move> {
        moves(g)
            .into_iter()
            .filter(|m| {
                let mut after = g.clone();
                after.make(*m);
                !self.solve(&after)
            })
            .collect()
    }
}
