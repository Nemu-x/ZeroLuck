#![allow(dead_code)]

use ai_core::{Limits, Report, Table, search};
use game_core::{Game, Player};
use tafl::board::SQUARES;
use tafl::{Move, Tafl};

/// Reads a board drawn from rank 11 down to rank 1:
/// `A` attacker, `D` defender, `K` king, anything else (`.`, `+`) empty.
pub fn squares(drawing: &str) -> (Vec<u8>, Vec<u8>, u8) {
    let rows: Vec<Vec<char>> = drawing
        .lines()
        .map(|l| l.chars().filter(|c| !c.is_whitespace()).collect())
        .filter(|l: &Vec<char>| !l.is_empty())
        .collect();
    assert_eq!(rows.len(), 11, "a board has eleven ranks");
    let (mut attackers, mut defenders, mut king) = (vec![], vec![], 255);
    for (i, row) in rows.iter().rev().enumerate() {
        assert_eq!(row.len(), 11, "rank {} has eleven files", i + 1);
        for (j, piece) in row.iter().enumerate() {
            let s = (i * 11 + j) as u8;
            match piece {
                'A' => attackers.push(s),
                'D' => defenders.push(s),
                'K' => king = s,
                '.' | '+' => {}
                other => panic!("unknown mark {other}"),
            }
        }
    }
    (attackers, defenders, king)
}

pub fn board(side: Player, drawing: &str) -> Tafl {
    let (a, d, k) = squares(drawing);
    Tafl::from_position(&a, &d, k, side).expect("a valid drawing")
}

pub fn draw(g: &Tafl) -> String {
    let mut out = String::new();
    for row in (0..11).rev() {
        for col in 0..11 {
            let s = row * 11 + col;
            out.push(match g.piece_at(s) {
                Some(tafl::Piece::Attacker) => 'A',
                Some(tafl::Piece::Defender) => 'D',
                Some(tafl::Piece::King) => 'K',
                None if tafl::board::RESTRICTED >> s & 1 == 1 => '+',
                None => '.',
            });
            out.push(if col == 10 { '\n' } else { ' ' });
        }
    }
    out
}

pub fn sq(name: &str) -> u8 {
    let rank: u8 = name[1..].parse().unwrap();
    let s = (rank - 1) * 11 + (name.as_bytes()[0] - b'a');
    assert!(usize::from(s) < SQUARES);
    s
}

/// `"d1-d4"` as a move.
pub fn mv(text: &str) -> Move {
    let (from, to) = text.split_once('-').unwrap();
    Move {
        from: sq(from),
        to: sq(to),
    }
}

pub fn moves(g: &Tafl) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}

pub fn play(g: &mut Tafl, line: &str) {
    for m in line.split_whitespace() {
        g.apply(mv(m))
            .unwrap_or_else(|e| panic!("{m}: {e:?}\n{}", draw(g)));
    }
}

/// The names of the squares emptied by captures when `side` plays `m`.
pub fn captured(side: Player, drawing: &str, m: &str) -> Vec<String> {
    let mut g = board(side, drawing);
    let before = g.clone();
    play(&mut g, m);
    let mut gone: Vec<u8> = (0..SQUARES as u8)
        .filter(|&s| s != mv(m).from && before.piece_at(s).is_some() && g.piece_at(s).is_none())
        .collect();
    gone.sort_by_key(|s| (s % 11, s / 11));
    gone.into_iter().map(tafl::square_name).collect()
}

pub fn think(g: &Tafl, max_depth: u8, max_nodes: u64) -> Report<Move> {
    let limits = Limits {
        max_depth,
        max_nodes,
    };
    search(g, limits, &mut Table::new(16), &mut || false)
}
