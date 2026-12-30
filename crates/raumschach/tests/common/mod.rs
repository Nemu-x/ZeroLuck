//! Helpers shared by the tests. Not every test file uses all of them.
#![allow(dead_code)]

use game_core::{Game, Outcome, Player, mix};
use raumschach::board::cell_at;
use raumschach::{Kind, Move, Raumschach};

/// Reads lists like `KAc1 QBa3 PCd4`.
pub fn position(white: &str, black: &str, side: Player) -> Raumschach {
    try_position(white, black, side).expect("a possible position")
}

pub fn try_position(white: &str, black: &str, side: Player) -> Option<Raumschach> {
    let read = |list: &str, owner| {
        list.split_whitespace()
            .map(|word| {
                let kind = Kind::ALL.into_iter().find(|k| word.starts_with(k.letter()));
                let cell = cell_at(&word[1..]).expect("a cell");
                (cell, owner, kind.expect("a piece"))
            })
            .collect::<Vec<_>>()
    };
    let men = [read(white, Player::First), read(black, Player::Second)].concat();
    Raumschach::from_position(&men, side).ok()
}

pub fn moves(g: &Raumschach) -> Vec<Move> {
    let mut out = Vec::new();
    g.legal_moves(&mut out);
    out
}

/// Notations of all moves of the piece on `cell`, without its own cell, sorted.
pub fn from(g: &Raumschach, cell: &str) -> Vec<String> {
    let at = cell_at(cell).expect("a cell");
    let mut out: Vec<String> = moves(g)
        .into_iter()
        .filter(|m| m.from == at)
        .map(|m| Raumschach::notation(m)[4..].to_owned())
        .collect();
    out.sort();
    out
}

pub fn mv(g: &Raumschach, name: &str) -> Move {
    let found = moves(g)
        .into_iter()
        .find(|m| Raumschach::notation(*m) == name);
    found.unwrap_or_else(|| panic!("{name} is not legal"))
}

pub fn play(g: &mut Raumschach, line: &str) {
    for name in line.split_whitespace() {
        g.apply(mv(g, name)).expect("a legal move");
    }
}

/// Every position of a few random games, the last one included.
pub fn random_positions(games: u64, mut check: impl FnMut(&mut Raumschach)) {
    for seed in 0..games {
        let mut g = Raumschach::new(());
        for ply in 0u64.. {
            check(&mut g);
            let list = moves(&g);
            if list.is_empty() {
                assert_ne!(g.outcome(), Outcome::Ongoing);
                break;
            }
            g.make(list[mix(seed << 32 | ply) as usize % list.len()]);
        }
    }
}
