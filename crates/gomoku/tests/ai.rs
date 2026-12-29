use game_core::{Game, Outcome, Player, mix};
use gomoku::{CELLS, Config, Gomoku, Limits, MATE, Move, Report, Ruleset, SIZE, Table, search};

const RULESETS: [Ruleset; 2] = [Ruleset::Freestyle, Ruleset::Standard];

fn cells(text: &str) -> Vec<Move> {
    text.split_whitespace()
        .map(|t| Move::parse(t).unwrap())
        .collect()
}
fn at(ruleset: Ruleset, first: &str, second: &str) -> Gomoku {
    Gomoku::from_position(Config { ruleset }, &cells(first), &cells(second)).unwrap()
}
fn think(g: &Gomoku, max_depth: u8, max_nodes: u64) -> Report {
    let limits = Limits {
        max_depth,
        max_nodes,
    };
    search(g, limits, &mut Table::new(14), &mut || false)
}
fn name(m: Option<Move>) -> String {
    m.map(Gomoku::notation).unwrap_or_default()
}

/// A plain reference: it tries cells one by one on the rules engine and knows
/// nothing about shapes.
mod plain {
    use super::*;

    pub fn empty(g: &Gomoku) -> Vec<Move> {
        let mut v = vec![];
        g.legal_moves(&mut v);
        v
    }
    fn won(g: &Gomoku) -> bool {
        matches!(g.outcome(), Outcome::Win(..))
    }
    /// Cells where the player on move wins at once.
    pub fn wins(g: &Gomoku) -> Vec<Move> {
        let mut g = g.clone();
        let mut list = empty(&g);
        list.retain(|m| {
            let undo = g.make(*m);
            let w = won(&g);
            g.unmake(undo);
            w
        });
        list
    }
    /// Can the player on move force a win with at most `n` own moves?
    /// Every reply is tried, unless a win in one is open and must be taken away.
    pub fn forces(g: &mut Gomoku, n: u32) -> bool {
        if !wins(g).is_empty() {
            return true;
        }
        n > 1 && empty(g).into_iter().any(|m| forced_by(g, m, n))
    }
    pub fn forced_by(g: &mut Gomoku, m: Move, n: u32) -> bool {
        let undo = g.make(m);
        let ok = won(g) || (n > 1 && wins(g).is_empty() && !holds(g, n - 1).0);
        g.unmake(undo);
        ok
    }
    /// Does the player on move have a reply after which the other side cannot
    /// win with `n` moves? Also returns that reply.
    pub fn holds(g: &mut Gomoku, n: u32) -> (bool, Option<Move>) {
        let list = empty(g);
        if list.is_empty() {
            return (true, None);
        }
        for m in list {
            let undo = g.make(m);
            let safe = won(g) || !forces(g, n);
            g.unmake(undo);
            if safe {
                return (true, Some(m));
            }
        }
        (false, None)
    }
}

/// Plays out a claimed win against a searching defender. The claim must stand at
/// every turn of the winner. A later claim may be longer than the first one,
/// because wins by fours are tried before shorter ones by threes.
fn converts(g: &Gomoku, report: &Report) {
    let winner = g.current_player();
    let mut g = g.clone();
    let mut r = report.clone();
    let mut plies = 0;
    while g.outcome() == Outcome::Ongoing {
        if g.current_player() == winner {
            assert!(r.score > MATE - 200, "not a proven win: {r:?}");
        }
        g.apply(r.best.unwrap()).unwrap();
        plies += 1;
        assert!(plies < 60, "no progress");
        r = think(&g, 6, 40_000);
    }
    assert!(matches!(g.outcome(), Outcome::Win(p, _) if p == winner));
}

#[test]
fn wins_in_one_and_blocks_whatever_the_limits() {
    for ruleset in RULESETS {
        for (depth, nodes) in [(1, 0), (1, 1), (4, 100), (6, 5_000)] {
            // Both sides have a four; the player on move finishes first.
            let g = at(ruleset, "d8 e8 g8 h8", "d4 e4 f4 g4");
            assert_eq!(name(think(&g, depth, nodes).best), "f8");
            // A closed four can only be blocked in one place.
            let g = at(ruleset, "h8 k11 m3 c4", "d4 e4 f4 g4");
            assert_eq!(name(think(&g, depth, nodes).best), "h4");
        }
    }
}

struct Puzzle {
    first: &'static str,
    second: &'static str,
    best: &'static [&'static str],
    /// Own moves until five.
    moves: u32,
}

/// Player on move wins by force. The plain search confirms both the length and
/// that the listed moves are the only ones as fast.
const WINS: &[Puzzle] = &[
    // An open three becomes an open four.
    Puzzle {
        first: "g8 h8 i8",
        second: "a1 c3 n13",
        best: &["f8", "j8"],
        moves: 2,
    },
    // A split three has one such cell.
    Puzzle {
        first: "f8 g8 i8",
        second: "a1 c3 n13",
        best: &["h8"],
        moves: 2,
    },
    // Double four: a row and a column, each closed at one end.
    Puzzle {
        first: "e8 f8 g8 h9 h10 h11",
        second: "d8 h12 a1 c1 e1 o15",
        best: &["h8"],
        moves: 2,
    },
];

#[test]
fn short_wins_match_a_plain_search() {
    for ruleset in RULESETS {
        for p in WINS {
            let mut g = at(ruleset, p.first, p.second);
            assert!(!plain::forces(&mut g, p.moves - 1));
            let fast: Vec<String> = plain::empty(&g)
                .into_iter()
                .filter(|m| plain::forced_by(&mut g, *m, p.moves))
                .map(Gomoku::notation)
                .collect();
            let mut expected = p.best.to_vec();
            expected.sort();
            let mut found: Vec<&str> = fast.iter().map(String::as_str).collect();
            found.sort();
            assert_eq!(found, expected, "{ruleset:?} {}", p.first);
            let r = think(&g, 4, 20_000);
            assert!(p.best.contains(&name(r.best).as_str()), "{r:?}");
            assert_eq!(r.score, MATE - 2 * p.moves as i32 + 1);
            converts(&g, &r);
        }
    }
}

#[test]
fn four_three_wins() {
    for ruleset in RULESETS {
        // h8 makes a closed four in the row and an open three in the column.
        let mut g = at(ruleset, "e8 f8 g8 h9 h10", "d8 a1 c1 n14 o2");
        assert!(!plain::forces(&mut g, 2));
        let r = think(&g, 4, 20_000);
        assert_eq!((name(r.best).as_str(), r.score), ("h8", MATE - 5));
        assert!(plain::forced_by(&mut g, r.best.unwrap(), 3));
        converts(&g, &r);
    }
}

#[test]
fn double_three_wins() {
    for ruleset in RULESETS {
        let mut g = at(ruleset, "f8 g8 h9 h10", "a1 c1 n14 o2");
        let r = think(&g, 6, 50_000);
        assert!(r.score > MATE - 20, "{r:?}");
        assert!(!plain::forces(&mut g, 2));
        converts(&g, &r);
    }
}

#[test]
fn long_wins_by_fours_and_by_threes() {
    // Found by `mine_puzzles` below. The plain search confirms that there is no
    // win in three; playing the line out confirms that the claimed one is real.
    for (ruleset, first, second, by_fours) in LONG {
        let mut g = at(*ruleset, first, second);
        assert!(!plain::forces(&mut g, 2));
        // Depths 2 and 3 search for wins by fours only.
        let fours = think(&g, 2, 100_000);
        assert_eq!(fours.score > MATE - 100, *by_fours, "{fours:?}");
        let r = think(&g, 6, 400_000);
        println!(
            "{ruleset:?} mate in {} plies, {} nodes",
            MATE - r.score,
            r.nodes
        );
        assert!(r.score > MATE - 100 && r.score <= MATE - 9, "{r:?}");
        converts(&g, &r);
    }
}

#[test]
fn an_open_three_is_answered_where_it_holds() {
    for ruleset in RULESETS {
        let mut g = at(ruleset, "a1 c1 n14 o2", "g8 h8 i8");
        assert_eq!(g.current_player(), Player::Second);
        assert!(plain::forces(&mut g, 2));
        for (first, second, holding) in [
            ("a1 c1 n14", "g8 h8 i8", "f8 j8"),
            ("a1 c1 n14", "f8 g8 i8", "e8 h8 j8"),
            ("a1 c1 e8", "g8 h8 i8", "f8 j8 k8"),
        ] {
            let mut g = at(ruleset, first, second);
            // Truth first: which replies survive the next two moves?
            let mut truth = vec![];
            for m in plain::empty(&g) {
                let undo = g.make(m);
                if !plain::forces(&mut g, 2) {
                    truth.push(m);
                }
                g.unmake(undo);
            }
            let mut expected = cells(holding);
            expected.sort();
            assert_eq!(truth, expected, "{ruleset:?} {second}");
            for (depth, nodes) in [(1, 0), (2, 2_000), (6, 20_000)] {
                assert!(truth.contains(&think(&g, depth, nodes).best.unwrap()));
            }
        }
    }
}

#[test]
fn overline_traps() {
    let [free, standard] = RULESETS;
    // f8 completes six: a win in freestyle, nothing in standard.
    let (a, b) = ("c8 d8 e8 g8 h8", "a1 c1 e1 n14 o2");
    assert_eq!(name(think(&at(free, a, b), 6, 20_000).best), "f8");
    assert!(plain::wins(&at(standard, a, b)).is_empty());
    let r = think(&at(standard, a, b), 6, 20_000);
    assert!(r.score < MATE - 1, "{r:?}");

    // The same six as a threat: freestyle has to block, standard does not.
    let (a, b) = ("a1 c1 e1 n14 o2", "c8 d8 e8 g8 h8");
    let to_block = |r| {
        let mut g = at(r, a, b);
        g.apply(Move::parse("o4").unwrap()).unwrap();
        assert_eq!(g.current_player(), Player::Second);
        plain::wins(&g).len()
    };
    assert_eq!((to_block(free), to_block(standard)), (1, 0));

    // e8 leaves b8 _ d8 e8 f8 g8 _. In standard c8 would make six, so this open
    // four has one winning cell instead of two.
    let (a, b) = ("b8 d8 f8 g8", "a1 c1 n14 o2");
    let mut g = at(free, a, b);
    assert!(plain::forces(&mut g, 2));
    assert_eq!(think(&g, 4, 20_000).score, MATE - 3);
    let mut g = at(standard, a, b);
    assert!(!plain::forces(&mut g, 2));
    assert!(think(&g, 4, 20_000).score < MATE - 3);

    // With that four on the board, c8 is harmless in standard and h8 holds. In
    // freestyle both cells win and nothing holds.
    let (a, b) = ("a1 c1 n14 o2 a5", "b8 d8 e8 f8 g8");
    for depth in [1, 6] {
        let r = think(&at(standard, a, b), depth, 20_000);
        assert_eq!(name(r.best), "h8");
        assert!(r.score > -(MATE - 1000));
        assert_eq!(think(&at(free, a, b), depth, 20_000).score, -(MATE - 2));
    }
}

/// Stones thrown into the middle of the board, so that lines get tangled.
fn random_position(ruleset: Ruleset, seed: u64) -> Option<Gomoku> {
    let mut g = Gomoku::new(Config { ruleset });
    let span = 6 + seed as usize % 4;
    let count = 7 + mix(seed) % 22;
    for step in 0..count {
        let roll = mix(seed << 32 | step) as usize;
        let cell = (3 + roll % span) * SIZE + 3 + roll / 64 % span;
        if g.stone(cell).is_none() {
            g.make(Move::new(cell).unwrap());
        }
        if g.outcome() != Outcome::Ongoing {
            return None;
        }
    }
    Some(g)
}

#[test]
fn never_misses_a_win_in_one_or_a_forced_block() {
    let (mut wins, mut blocks, mut lost, mut total) = (0, 0, 0, 0);
    for ruleset in RULESETS {
        for seed in 0..1500 {
            let Some(mut g) = random_position(ruleset, seed) else {
                continue;
            };
            total += 1;
            let winning = plain::wins(&g);
            let list = plain::empty(&g);
            // Replies after which the opponent cannot win at once.
            let safe: Vec<Move> = list
                .iter()
                .copied()
                .filter(|m| {
                    let undo = g.make(*m);
                    let ok = plain::wins(&g).is_empty();
                    g.unmake(undo);
                    ok
                })
                .collect();
            for (depth, nodes) in [(1, 0), (1, 50), (4, 1_500)] {
                let best = think(&g, depth, nodes).best.unwrap();
                if !winning.is_empty() {
                    assert!(winning.contains(&best), "{ruleset:?} {seed}");
                } else if !safe.is_empty() {
                    assert!(safe.contains(&best), "{ruleset:?} {seed}");
                }
            }
            match (winning.is_empty(), safe.len()) {
                (false, _) => wins += 1,
                (true, 0) => lost += 1,
                (true, n) if n < list.len() => blocks += 1,
                _ => {}
            }
        }
    }
    println!("{total} positions: {wins} wins in one, {blocks} forced blocks, {lost} lost");
    assert!(wins > 100 && blocks > 100);
}

#[test]
fn proven_scores_and_short_defences_match_a_plain_search() {
    let mut seen = [0; 5];
    for ruleset in RULESETS {
        for seed in 5000..5110 {
            let Some(mut g) = random_position(ruleset, seed) else {
                continue;
            };
            let r = think(&g, 4, 3_000);
            let best = r.best.unwrap();
            let plies = MATE - r.score.abs();
            // A win in two moves is never missed, and never claimed in vain.
            assert_eq!(plain::forces(&mut g, 2), r.score >= MATE - 3, "{seed}");
            if r.score > 0 && plies <= 3 {
                assert!(plain::forced_by(&mut g, best, 2));
                seen[0] += 1;
            } else if r.score > 0 && plies == 5 {
                assert!(
                    plain::forced_by(&mut g, best, 3),
                    "{ruleset:?} {seed} {r:?}"
                );
                seen[1] += 1;
            } else if r.score > 0 && plies < 1000 {
                converts(&g, &r);
                seen[2] += 1;
            } else {
                // The move holds for two more moves if any move does.
                let undo = g.make(best);
                let holds = !plain::forces(&mut g, 2);
                g.unmake(undo);
                assert!(
                    holds || !plain::holds(&mut g, 2).0,
                    "{ruleset:?} {seed} {r:?}"
                );
                seen[if holds { 3 } else { 4 }] += 1;
                if r.score < 0 && plies <= 4 {
                    assert!(!holds, "{ruleset:?} {seed} {r:?}");
                }
            }
        }
    }
    println!("win in two / in three / longer / held / lost: {seen:?}");
    assert!(seen.iter().all(|n| *n > 5));
}

#[test]
fn reports_are_reproducible_and_bounded() {
    for ruleset in RULESETS {
        let g = at(ruleset, "h8 i9 g9", "h9 i8 g7");
        for nodes in [0, 1, 700, 20_000] {
            let (a, b) = (think(&g, 8, nodes), think(&g, 8, nodes));
            assert_eq!(
                (a.best, a.score, a.depth, a.nodes, &a.pv),
                (b.best, b.score, b.depth, b.nodes, &b.pv)
            );
            assert!(a.nodes <= nodes);
            assert_eq!(a.pv.first().copied(), a.best);
            let mut line = g.clone();
            for m in &a.pv {
                line.apply(*m).unwrap();
            }
        }
        // Stopping at any moment still gives a legal move.
        for calls in 0..12 {
            let mut left = calls;
            let mut stop = || {
                left -= 1;
                left < 0
            };
            let limits = Limits {
                max_depth: 20,
                max_nodes: u64::MAX,
            };
            let r = search(&g, limits, &mut Table::new(10), &mut stop);
            g.clone().apply(r.best.unwrap()).unwrap();
        }
    }
}

#[test]
fn odd_positions_get_a_legal_move() {
    for ruleset in RULESETS {
        let empty = Gomoku::new(Config { ruleset });
        assert_eq!(name(think(&empty, 4, 2_000).best), "h8");
        let corner = at(ruleset, "a1", "");
        corner
            .clone()
            .apply(think(&corner, 4, 2_000).best.unwrap())
            .unwrap();
        // The game over: nothing to play.
        let over = at(ruleset, "a1 b1 c1 d1 e1", "a3 b3 c3 d3");
        assert!(think(&over, 4, 2_000).best.is_none());
        // Play into a full board, where candidates run out.
        let mut g = empty;
        for _ in 0..CELLS {
            if g.outcome() != Outcome::Ongoing {
                break;
            }
            g.apply(think(&g, 1, 0).best.unwrap()).unwrap();
        }
        assert_ne!(g.outcome(), Outcome::Ongoing);
    }
}

/// A one-move player: counts, for every line of five cells through a cell, the
/// stones already there. Prefers its own lines, then the opponent's.
fn greedy(g: &Gomoku) -> Move {
    let me = g.current_player();
    let n = SIZE as isize;
    let value = |m: &Move| -> i64 {
        let (r, c) = ((m.cell() / SIZE) as isize, (m.cell() % SIZE) as isize);
        let mut sum = 0;
        for (dr, dc) in [(0, 1), (1, 0), (1, 1), (-1, 1)] {
            for start in -4..=0 {
                let mut count = [0u32; 2];
                let mut inside = true;
                for i in start..start + 5 {
                    let (y, x) = (r + dr * i, c + dc * i);
                    if y < 0 || x < 0 || y >= n || x >= n {
                        inside = false;
                        break;
                    }
                    if let Some(p) = g.stone((y * n + x) as usize) {
                        count[usize::from(p != me)] += 1;
                    }
                }
                sum += match (inside, count) {
                    (true, [mine, 0]) => 3 * 12i64.pow(mine),
                    (true, [0, theirs]) => 2 * 12i64.pow(theirs),
                    _ => 0,
                };
            }
        }
        sum
    };
    let list = plain::empty(g);
    let best = list.iter().map(value).max().unwrap();
    *list.iter().find(|m| value(m) == best).unwrap()
}

/// Three stones near the centre, different for every seed.
fn opening(ruleset: Ruleset, seed: u64) -> Gomoku {
    let mut g = Gomoku::new(Config { ruleset });
    let mut roll = mix(seed);
    while g.stones_played() < 3 {
        roll = mix(roll);
        let cell = (5 + roll as usize % 5) * SIZE + 5 + (roll >> 32) as usize % 5;
        if g.stone(cell).is_none() {
            g.make(Move::new(cell).unwrap());
        }
    }
    g
}

type Engine<'a> = &'a dyn Fn(&Gomoku, &mut Table) -> Move;

/// Wins, draws and losses of `a`, playing each opening with both colours.
fn paired(a: Engine, b: Engine, openings: u64) -> [u32; 3] {
    let mut result = [0; 3];
    let mut by_colour = [0; 2];
    for ruleset in RULESETS {
        for seed in 0..openings {
            for side in [Player::First, Player::Second] {
                let mut g = opening(ruleset, seed);
                let mut tables = [Table::new(14), Table::new(14)];
                while g.outcome() == Outcome::Ongoing {
                    let mover = g.current_player();
                    let engine = if mover == side { a } else { b };
                    let mv = engine(&g, &mut tables[mover.index()]);
                    g.apply(mv).unwrap();
                }
                if let Outcome::Win(p, _) = g.outcome() {
                    by_colour[p.index()] += 1;
                }
                result[match g.outcome() {
                    Outcome::Win(p, _) if p == side => 0,
                    Outcome::Win(..) => 2,
                    _ => 1,
                }] += 1;
            }
        }
    }
    println!("won by the first and the second player: {by_colour:?}");
    result
}

fn engine(max_depth: u8, max_nodes: u64) -> impl Fn(&Gomoku, &mut Table) -> Move {
    move |g, table| {
        let limits = Limits {
            max_depth,
            max_nodes,
        };
        search(g, limits, table, &mut || false).best.unwrap()
    }
}

#[test]
fn beats_a_greedy_player() {
    let r = paired(&engine(4, 3_000), &|g, _| greedy(g), 10);
    println!("depth 4, 3000 nodes vs greedy, win/draw/loss: {r:?}");
    assert!(r[0] >= 36, "{r:?}");
}

#[test]
fn more_search_beats_less() {
    let r = paired(&engine(8, 12_000), &engine(2, 500), 8);
    println!("depth 8, 12000 nodes vs depth 2, 500 nodes, win/draw/loss: {r:?}");
    assert!(r[0] >= 2 * r[2], "{r:?}");
}

/// Neighbouring strength levels against each other.
#[test]
#[ignore = "measurement"]
fn ladder() {
    let levels = [(1, 0), (2, 500), (4, 3_000), (6, 20_000), (10, 100_000)];
    let r = paired(&engine(1, 0), &|g, _| greedy(g), 15);
    println!("(1, 0) vs greedy, win/draw/loss: {r:?}");
    for pair in levels.windows(2) {
        let (low, high) = (pair[0], pair[1]);
        let openings = if high.1 > 50_000 { 6 } else { 15 };
        let r = paired(&engine(high.0, high.1), &engine(low.0, low.1), openings);
        println!("{high:?} vs {low:?}, win/draw/loss: {r:?}");
    }
}

/// Speed and depth from ordinary positions. Run with `--ignored --nocapture`.
#[test]
#[ignore = "measurement"]
fn speed() {
    for ruleset in RULESETS {
        for (first, second) in [
            ("h8", "i9"),
            ("h8 g10 i7", "i9 h9 g8"),
            ("h8 i9 g9 j7 f8", "h9 i8 g7 h6 i7"),
        ] {
            let mut g = at(ruleset, first, second);
            if first == "h8" {
                g.apply(Move::parse("g7").unwrap()).unwrap();
            }
            for nodes in [1_000, 10_000, 100_000, 1_000_000] {
                let start = std::time::Instant::now();
                let r = think(&g, 20, nodes);
                let t = start.elapsed();
                println!(
                    "{ruleset:?} {} stones, {nodes}: {} score {} depth {} nodes {} in {t:.1?}, {:.0} kn/s",
                    g.stones_played(),
                    name(r.best),
                    r.score,
                    r.depth,
                    r.nodes,
                    r.nodes as f64 / t.as_secs_f64() / 1e3
                );
            }
        }
    }
}

/// Prints positions with long forced wins, for `LONG`.
#[test]
#[ignore = "tool"]
fn mine_puzzles() {
    for ruleset in RULESETS {
        for seed in 0..1000 {
            let Some(g) = random_position(ruleset, seed) else {
                continue;
            };
            if g.stones_played() > 14 {
                continue;
            }
            let r = think(&g, 6, 20_000);
            if r.score > MATE - 9 || r.score < MATE - 100 {
                continue;
            }
            let fours = think(&g, 2, 60_000).score > MATE - 100;
            let list = |p| {
                let of = (0..CELLS).filter(|c| g.stone(*c) == Some(p));
                let names: Vec<_> = of.map(|c| name(Move::new(c))).collect();
                names.join(" ")
            };
            println!(
                "{} (Ruleset::{ruleset:?}, {:?}, {:?}, {fours}),",
                MATE - r.score,
                list(Player::First),
                list(Player::Second)
            );
        }
    }
}

/// Ruleset, first, second, and whether fours alone are enough.
const LONG: &[(Ruleset, &str, &str, bool)] = &[
    (
        Ruleset::Freestyle,
        "i12 d11 e11 g11 d9 f9 i8",
        "d12 h11 f10 g10 h10 e9 e8",
        true,
    ),
    (
        Ruleset::Standard,
        "i12 d11 e11 g11 d9 f9 i8",
        "d12 h11 f10 g10 h10 e9 e8",
        true,
    ),
    (
        Ruleset::Freestyle,
        "d9 e9 f7 h7 i7",
        "h11 j11 j10 g8 j7",
        true,
    ),
    (
        Ruleset::Freestyle,
        "i12 h11 f10 e8 g8 g6",
        "d11 f11 i11 i10 d9 i9",
        true,
    ),
    (Ruleset::Freestyle, "k9 l9 j8 d7", "j11 e10 e4 i4", false),
    (Ruleset::Standard, "k9 l9 j8 d7", "j11 e10 e4 i4", false),
    (
        Ruleset::Freestyle,
        "h11 e10 j10 i8 j6",
        "i11 g9 e7 h6",
        false,
    ),
    (
        Ruleset::Standard,
        "h11 e10 j10 i8 j6",
        "i11 g9 e7 h6",
        false,
    ),
    (
        Ruleset::Standard,
        "j12 g11 d10 f9 i9 k9",
        "d12 e11 h11 i8 g6 l6",
        false,
    ),
];
