use game_core::{Game, GameError, Outcome, Player, mix};
use gomoku::patterns::{Position, Shape};
use gomoku::{CELLS, Config, Gomoku, Move, Ruleset, SIZE};

const RULESETS: [Ruleset; 2] = [Ruleset::Freestyle, Ruleset::Standard];

fn cells(text: &str) -> Vec<Move> {
    text.split_whitespace()
        .map(|t| Move::parse(t).unwrap())
        .collect()
}
fn at(ruleset: Ruleset, first: &str, second: &str) -> Gomoku {
    Gomoku::from_position(Config { ruleset }, &cells(first), &cells(second)).unwrap()
}
fn new(ruleset: Ruleset) -> Gomoku {
    Gomoku::new(Config { ruleset })
}
fn after(mut g: Gomoku, mv: &str) -> Outcome {
    g.apply(Move::parse(mv).unwrap()).unwrap();
    g.outcome()
}

/// Looks at whole lines as text, sharing nothing with the engine.
fn naive_win(g: &Gomoku, p: Player) -> bool {
    let n = SIZE as isize;
    let mut lines = vec![];
    for i in 0..n {
        lines.push((i, 0, 0, 1));
        lines.push((0, i, 1, 0));
        lines.push((i, 0, 1, 1));
        lines.push((0, i, 1, 1));
        lines.push((i, 0, -1, 1));
        lines.push((n - 1, i, -1, 1));
    }
    lines.into_iter().any(|(mut r, mut c, dr, dc)| {
        let mut text = String::new();
        while r >= 0 && c >= 0 && r < n && c < n {
            text.push(if g.stone((r * n + c) as usize) == Some(p) {
                'X'
            } else {
                '.'
            });
            r += dr;
            c += dc;
        }
        text.split('.').any(|run| match g.ruleset() {
            Ruleset::Freestyle => run.len() >= 5,
            Ruleset::Standard => run.len() == 5,
        })
    })
}

#[test]
fn numbering_and_notation() {
    for (cell, name) in [
        (0, "a15"),
        (14, "o15"),
        (112, "h8"),
        (210, "a1"),
        (224, "o1"),
    ] {
        let mv = Move::new(cell).unwrap();
        assert_eq!(Gomoku::notation(mv), name);
        assert_eq!(Move::parse(name), Some(mv));
    }
    for cell in 0..CELLS {
        let mv = Move::new(cell).unwrap();
        assert_eq!(Move::parse(&Gomoku::notation(mv)), Some(mv));
        assert_eq!(Gomoku::decode_move(Gomoku::encode_move(mv)), Some(mv));
    }
    for code in [225, 255, 256, 256 + 112, u32::MAX] {
        assert_eq!(Gomoku::decode_move(code), None);
    }
    for text in [
        "", "h", "8", "p1", "a0", "a16", "a01", "a+1", "H8", "h8 ", "ä1",
    ] {
        assert_eq!(Move::parse(text), None, "{text:?}");
    }
}

#[test]
fn five_wins_in_every_direction_and_on_the_edges() {
    let black = "b2 d2 f2 h2";
    for (white, last) in [
        ("a1 b1 c1 d1 e1", "e1"),
        ("a15 a14 a13 a12 a11", "a13"),
        ("k15 l15 m15 n15 o15", "k15"),
        ("o1 o2 o3 o4 o5", "o2"),
        ("a5 b6 c7 d8 e9", "e9"),
        ("k1 l2 m3 n4 o5", "m3"),
        ("a11 b12 c13 d14 e15", "a11"),
        ("a5 b4 c3 d1 e1", ""),
        ("o11 n12 m13 l14 k15", "l14"),
    ] {
        for ruleset in RULESETS {
            let four: Vec<&str> = white.split(' ').filter(|c| *c != last).collect();
            if last.is_empty() {
                assert_eq!(at(ruleset, white, black).outcome(), Outcome::Ongoing);
                continue;
            }
            let g = at(ruleset, &four.join(" "), black);
            assert_eq!(g.outcome(), Outcome::Ongoing);
            assert_eq!(after(g, last), Outcome::Win(Player::First, "five"));
        }
    }
}

#[test]
fn lines_do_not_wrap_around_the_edge() {
    for ruleset in RULESETS {
        // Consecutive cell numbers, but two different rows.
        let g = at(ruleset, "m9 n9 o9 a8 b8", "a1 c1 e1 g1");
        assert_eq!(g.outcome(), Outcome::Ongoing);
    }
}

#[test]
fn an_overline_wins_only_in_freestyle() {
    let black = "a1 c1 e1 g1 i1";
    let six = |r| after(at(r, "c8 d8 e8 g8 h8", black), "f8");
    assert_eq!(six(Ruleset::Freestyle), Outcome::Win(Player::First, "five"));
    assert_eq!(six(Ruleset::Standard), Outcome::Ongoing);
    // One stone that makes an overline and a separate exact five does win.
    let first = "c8 d8 e8 g8 h8 f9 f10 f11 f12";
    let second = "a1 c1 e1 g1 i1 k1 m1 o1 a3";
    let mut g = at(Ruleset::Standard, first, second);
    g.apply(Move::parse("f8").unwrap()).unwrap();
    assert_eq!(g.outcome(), Outcome::Win(Player::First, "five"));
    let marked: Vec<String> = g
        .winning_cells()
        .into_iter()
        .map(|c| Gomoku::notation(Move::new(c).unwrap()))
        .collect();
    assert_eq!(marked, ["f12", "f11", "f10", "f9", "f8"]);
}

#[test]
fn win_detection_matches_a_naive_check() {
    let mut seen = [[0; 2]; 2];
    for (r, ruleset) in RULESETS.into_iter().enumerate() {
        for seed in 0..1500u64 {
            // A few favourite lines make fives and overlines common.
            let mut g = new(ruleset);
            let mut list = vec![];
            for step in 0u64.. {
                list.clear();
                g.legal_moves(&mut list);
                if list.is_empty() {
                    break;
                }
                let player = g.current_player();
                let band = |m: &&Move| {
                    let (row, col) = (m.cell() / SIZE, m.cell() % SIZE);
                    let line = [row, col, row + col, row + SIZE - col][seed as usize % 4];
                    line % 2 == player.index()
                };
                let mine: Vec<Move> = list.iter().filter(band).copied().collect();
                let pool = if mine.is_empty() || seed % 5 == 0 {
                    &list
                } else {
                    &mine
                };
                let mv = pool[mix(seed << 32 | step) as usize % pool.len()];
                g.apply(mv).unwrap();
                let won = naive_win(&g, player);
                assert!(!naive_win(&g, player.other()));
                assert_eq!(
                    matches!(g.outcome(), Outcome::Win(p, _) if p == player),
                    won
                );
                seen[r][usize::from(won)] += 1;
            }
        }
    }
    println!("positions [ongoing, won] per ruleset: {seen:?}");
    assert!(seen.iter().all(|s| s[1] > 500));
}

#[test]
fn playouts_keep_every_invariant() {
    for ruleset in RULESETS {
        for seed in 0..60u64 {
            let mut g = new(ruleset);
            let mut pos = Position::new(g.clone());
            let mut log = vec![];
            for step in 0u64.. {
                let mut list = vec![];
                g.legal_moves(&mut list);
                if g.outcome() != Outcome::Ongoing {
                    assert!(list.is_empty());
                    break;
                }
                assert_eq!(list.len(), CELLS - g.stones_played());
                // Half of the games stay in a small area, where shapes interact.
                let near: Vec<Move> = list
                    .iter()
                    .filter(|m| m.cell() / SIZE < 7 && m.cell() % SIZE < 7)
                    .copied()
                    .collect();
                let pool = if seed % 2 == 0 || near.is_empty() {
                    &list
                } else {
                    &near
                };
                let mv = pool[mix(seed << 32 | step) as usize % pool.len()];
                let (before, pos_before) = (g.clone(), pos.clone());
                let undo = g.make(mv);
                let bytes = g.serialize();
                g.unmake(undo);
                assert_eq!(g, before);
                g.apply(mv).unwrap();
                assert_eq!(g.serialize(), bytes);
                assert_eq!(Gomoku::deserialize(&bytes).unwrap(), g);
                pos.play(mv.cell());
                pos.undo(mv.cell());
                assert_eq!(pos, pos_before);
                pos.play(mv.cell());
                assert_eq!(pos, Position::new(g.clone()));
                log.push(mv);
            }
            let mut replay = new(ruleset);
            for mv in &log {
                replay.apply(*mv).unwrap();
            }
            assert_eq!(replay.state_hash(), g.state_hash());
            assert_eq!(g.apply(log[0]), Err(GameError::GameOver));
        }
    }
}

/// The meaning of each shape, spelled out by trying moves on a real board.
#[test]
fn shapes_match_their_definition() {
    fn fives(g: &Gomoku, p: Player, line: &[usize], through: &[usize]) -> Vec<usize> {
        // Empty cells of the line that complete a five holding `through`.
        let own =
            |c: usize, extra: usize| c == extra || g.stone(c) == Some(p) || through.contains(&c);
        (0..line.len())
            .filter(|i| g.stone(line[*i]).is_none() && !through.contains(&line[*i]))
            .filter(|i| {
                let mut start = *i;
                while start > 0 && own(line[start - 1], line[*i]) {
                    start -= 1;
                }
                let run: Vec<usize> = line[start..]
                    .iter()
                    .copied()
                    .take_while(|c| own(*c, line[*i]))
                    .collect();
                g.ruleset().wins(run.len()) && run.contains(&through[0])
            })
            .map(|i| line[i])
            .collect()
    }
    let mut seen = [0; 10];
    for ruleset in RULESETS {
        for seed in 0..300u64 {
            let mut g = new(ruleset);
            for step in 0..60 {
                let cell = mix(seed << 20 | step) as usize % CELLS;
                if g.stone(cell).is_none() && g.outcome() == Outcome::Ongoing {
                    g.make(Move::new(cell).unwrap());
                }
            }
            let pos = Position::new(g.clone());
            for row in 0..SIZE {
                let line: Vec<usize> = (0..SIZE).map(|c| row * SIZE + c).collect();
                for p in [Player::First, Player::Second] {
                    for &cell in line.iter().filter(|c| g.stone(**c).is_none()) {
                        let shape = pos.shapes(p, cell)[0];
                        seen[shape as usize] += 1;
                        let wins = {
                            let own = |c: &&usize| **c == cell || g.stone(**c) == Some(p);
                            let at = cell % SIZE;
                            let left = line[..at].iter().rev().take_while(own).count();
                            let right = line[at..].iter().take_while(own).count();
                            ruleset.wins(left + right)
                        };
                        assert_eq!(shape == Shape::Five, wins);
                        if wins {
                            continue;
                        }
                        let now = fives(&g, p, &line, &[cell]).len();
                        let next = line
                            .iter()
                            .filter(|d| **d != cell && g.stone(**d).is_none())
                            .map(|d| fives(&g, p, &line, &[cell, *d]).len())
                            .max()
                            .unwrap_or(0);
                        match shape {
                            Shape::OpenFour => assert!(now >= 2),
                            Shape::Four => assert_eq!(now, 1),
                            Shape::OpenThree => assert!(now == 0 && next >= 2),
                            Shape::Three => assert!(now == 0 && next == 1),
                            _ => assert_eq!((now, next), (0, 0)),
                        }
                    }
                }
            }
        }
    }
    println!("cells per shape: {seen:?}");
    assert!(seen.iter().all(|n| *n > 0));
}

#[test]
fn a_full_board_is_a_draw() {
    // Rows of pairs, every second row inverted: no line reaches five.
    let mut stones = [vec![], vec![]];
    for cell in 0..CELLS {
        let (r, c) = (cell / SIZE, cell % SIZE);
        stones[(c / 2 + r) % 2].push(Move::new(cell).unwrap());
    }
    // Black needs exactly one stone more than White.
    let [mut a, mut b] = stones;
    while a.len() > b.len() + 1 {
        b.push(a.pop().unwrap());
    }
    while b.len() + 1 > a.len() {
        a.push(b.pop().unwrap());
    }
    for ruleset in RULESETS {
        let last = a.last().copied().unwrap();
        let mut g = Gomoku::from_position(Config { ruleset }, &a[..a.len() - 1], &b).unwrap();
        assert_eq!(g.outcome(), Outcome::Ongoing);
        g.apply(last).unwrap();
        assert_eq!(g.outcome(), Outcome::Draw("full"));
        assert_eq!(g.apply(last), Err(GameError::GameOver));
        assert_eq!(Gomoku::deserialize(&g.serialize()).unwrap(), g);
    }
}

#[test]
fn the_ruleset_is_part_of_the_state() {
    let [a, b] = RULESETS.map(new);
    assert_ne!(a.serialize(), b.serialize());
    assert_ne!(a.position_key(), b.position_key());
    for g in [a, b] {
        assert_eq!(
            Gomoku::deserialize(&g.serialize()).unwrap().ruleset(),
            g.ruleset()
        );
    }
}

#[test]
fn keys_ignore_move_order() {
    let mut a = new(Ruleset::Freestyle);
    let mut b = a.clone();
    for m in cells("h8 h9 i8 i9") {
        a.apply(m).unwrap();
    }
    for m in cells("i8 i9 h8 h9") {
        b.apply(m).unwrap();
    }
    assert_eq!(a, b);
    assert_eq!(a.position_key(), b.position_key());
}

#[test]
fn malformed_states_are_rejected() {
    let good = at(Ruleset::Standard, "h8 i8", "h9 i9").serialize();
    for len in 0..good.len() {
        assert!(Gomoku::deserialize(&good[..len]).is_err(), "length {len}");
    }
    assert!(Gomoku::deserialize(&[good.clone(), vec![0]].concat()).is_err());
    for i in 0..good.len() {
        for bit in 0..8 {
            let mut bad = good.clone();
            bad[i] ^= 1 << bit;
            if let Ok(g) = Gomoku::deserialize(&bad) {
                assert_eq!(g.serialize(), bad);
            }
        }
    }
    for seed in 0..2000u64 {
        let junk: Vec<u8> = (0..good.len() as u64)
            .map(|i| mix(seed << 16 | i) as u8)
            .collect();
        assert!(Gomoku::deserialize(&junk).is_err());
        let sparse: Vec<u8> = [1, (seed % 2) as u8]
            .into_iter()
            .chain((2..good.len() as u64).map(|i| {
                let m = mix(seed << 16 | i);
                (m & m >> 8 & m >> 16 & 0x7f) as u8
            }))
            .collect();
        if let Ok(g) = Gomoku::deserialize(&sparse) {
            assert_eq!(g.serialize(), sparse);
        }
    }
}

#[test]
fn impossible_positions_are_rejected() {
    let make = |ruleset, a: &str, b: &str| {
        Gomoku::from_position(Config { ruleset }, &cells(a), &cells(b)).map(|g| g.outcome())
    };
    let bad = Err(GameError::InvalidData);
    for r in RULESETS {
        assert_eq!(make(r, "a1 b1", ""), bad, "two stones ahead");
        assert_eq!(make(r, "", "a1"), bad, "second player ahead");
        assert_eq!(make(r, "a1", "a1"), bad, "shared cell");
        assert_eq!(make(r, "a1 a1", "b1"), bad, "doubled stone");
        let (five, other) = ("a1 b1 c1 d1 e1", "a5 b5 c5 d5 e5");
        assert_eq!(make(r, five, other), bad, "two winners");
        assert_eq!(
            make(r, five, "a5 b5 c5 d5 f5"),
            bad,
            "played on after a win"
        );
        assert_eq!(
            make(r, five, "a5 b5 c5 d5"),
            Ok(Outcome::Win(Player::First, "five"))
        );
        let twice = format!("{five} {}", "a9 b9 c9 d9 e9");
        assert_eq!(
            make(r, &twice, "a5 b5 c5 d5 f5 g5 h5 i5 k5"),
            bad,
            "won twice"
        );
    }
    // Ten in a row cannot come from joining two lines of at most four.
    let ten = "a1 b1 c1 d1 e1 f1 g1 h1 i1 j1";
    let far = "a5 b5 c5 d5 f5 g5 h5 i5 k5";
    assert_eq!(make(Ruleset::Freestyle, ten, far), bad);
    assert_eq!(make(Ruleset::Standard, ten, far), Ok(Outcome::Ongoing));
}
