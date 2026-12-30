//! Checks the engine against a second, deliberately plain implementation of the
//! same rules: a grid of characters, coordinates and loops, no shared code.

mod common;

use common::{draw, moves, squares};
use game_core::Player::{First, Second};
use game_core::{Game, Outcome, mix};
use std::collections::HashSet;
use tafl::Tafl;

const N: i32 = 11;
const DIRS: [(i32, i32); 4] = [(0, 1), (0, -1), (1, 0), (-1, 0)];
type At = (i32, i32);

#[derive(Clone)]
struct Naive {
    grid: [[char; 11]; 11],
    attack: bool,
}

fn corner((r, c): At) -> bool {
    (r == 0 || r == 10) && (c == 0 || c == 10)
}
fn edge((r, c): At) -> bool {
    r == 0 || c == 0 || r == 10 || c == 10
}
const THRONE: At = (5, 5);

impl Naive {
    fn of(g: &Tafl) -> Self {
        let mut grid = [['.'; 11]; 11];
        for (r, line) in draw(g).lines().rev().enumerate() {
            for (c, p) in line.split(' ').enumerate() {
                grid[r][c] = if p == "+" {
                    '.'
                } else {
                    p.chars().next().unwrap()
                };
            }
        }
        let attack = g.current_player() == First;
        Self { grid, attack }
    }
    /// `'#'` off the board.
    fn get(&self, (r, c): At) -> char {
        if r < 0 || c < 0 || r >= N || c >= N {
            '#'
        } else {
            self.grid[r as usize][c as usize]
        }
    }
    fn set(&mut self, (r, c): At, p: char) {
        self.grid[r as usize][c as usize] = p;
    }
    fn all(&self, wanted: &str) -> Vec<At> {
        let every = (0..N).flat_map(|r| (0..N).map(move |c| (r, c)));
        every.filter(|&s| wanted.contains(self.get(s))).collect()
    }
    fn moves(&self) -> HashSet<(At, At)> {
        let mut out = HashSet::new();
        for from in self.all(if self.attack { "A" } else { "DK" }) {
            for (dr, dc) in DIRS {
                let mut to = (from.0 + dr, from.1 + dc);
                while self.get(to) == '.' {
                    if self.get(from) == 'K' || !(corner(to) || to == THRONE) {
                        out.insert((from, to));
                    }
                    to = (to.0 + dr, to.1 + dc);
                }
            }
        }
        out
    }
    fn play(&mut self, from: At, to: At) {
        let piece = self.get(from);
        self.set(from, '.');
        self.set(to, piece);
        let (friends, foe) = if self.attack { ("A", 'D') } else { ("DK", 'A') };
        let mut gone = vec![];
        for (dr, dc) in DIRS {
            let one = (to.0 + dr, to.1 + dc);
            let two = (one.0 + dr, one.1 + dc);
            let hostile = friends.contains(self.get(two))
                || corner(two)
                || (two == THRONE && (foe == 'A' || self.get(two) != 'K'));
            if self.get(one) == foe && hostile {
                gone.push(one);
            }
            if edge(one) && edge(to) {
                // The row from here to the next square that holds no enemy.
                let mut row = vec![];
                let mut s = one;
                while self.get(s) == foe || (self.attack && self.get(s) == 'K') {
                    row.push(s);
                    s = (s.0 + dr, s.1 + dc);
                }
                let front = |s: &At| {
                    let inner = |x: i32| x + i32::from(x == 0) - i32::from(x == 10);
                    if dr == 0 {
                        (inner(s.0), s.1)
                    } else {
                        (s.0, inner(s.1))
                    }
                };
                if row.len() >= 2
                    && (corner(s) || friends.contains(self.get(s)))
                    && row.iter().all(|s| friends.contains(self.get(front(s))))
                {
                    gone.extend(row.into_iter().filter(|&s| self.get(s) == foe));
                }
            }
        }
        for s in gone {
            self.set(s, '.');
        }
        if self.attack {
            let king = self.all("K")[0];
            let near = |s: At| (s.0 - king.0).abs() + (s.1 - king.1).abs() == 1;
            let shut = |(dr, dc): &At| {
                let s = (king.0 + dr, king.1 + dc);
                self.get(s) == 'A' || s == THRONE
            };
            if near(to) && DIRS.iter().all(shut) {
                self.set(king, '.');
            }
        }
        self.attack = !self.attack;
    }
    /// Squares joined to `from` through squares that hold one of `through`.
    fn joined(&self, from: Vec<At>, through: &str, cross_corners: bool) -> HashSet<At> {
        let mut seen: HashSet<At> = from.iter().copied().collect();
        let mut todo = from;
        while let Some((r, c)) = todo.pop() {
            for (dr, dc) in DIRS {
                let s = (r + dr, c + dc);
                let open = through.contains(self.get(s)) && (cross_corners || !corner(s));
                if open && seen.insert(s) {
                    todo.push(s);
                }
            }
        }
        seen
    }
    /// Lets the attackers take whatever they can, forever, with endless men,
    /// and looks whether they get in.
    fn fort(&self) -> bool {
        let king = self.all("K")[0];
        if !edge(king) || !self.moves_of_king(king) {
            return false;
        }
        let mut siege = self.clone();
        loop {
            for s in siege.joined(siege.all("A"), ".AK", false) {
                siege.set(s, 'A');
            }
            if siege.all("K").is_empty()
                || DIRS
                    .iter()
                    .any(|d| siege.get((king.0 + d.0, king.1 + d.1)) == 'A')
            {
                return false;
            }
            let bad = |s: At| siege.get(s) == 'A' || corner(s) || s == THRONE;
            let taken = siege.all("D").into_iter().find(|&(r, c)| {
                (bad((r - 1, c)) && bad((r + 1, c))) || (bad((r, c - 1)) && bad((r, c + 1)))
            });
            match taken {
                Some(s) => siege.set(s, '.'),
                None => return true,
            }
        }
    }
    fn moves_of_king(&self, king: At) -> bool {
        DIRS.iter()
            .any(|d| self.get((king.0 + d.0, king.1 + d.1)) == '.')
    }
    fn outcome(&self) -> Outcome {
        let Some(&king) = self.all("K").first() else {
            return Outcome::Win(First, "captured");
        };
        if corner(king) {
            return Outcome::Win(Second, "corner");
        }
        if self.fort() {
            return Outcome::Win(Second, "fort");
        }
        if !self
            .joined(self.all("DK"), ".DK", true)
            .into_iter()
            .any(edge)
        {
            return Outcome::Win(First, "encircled");
        }
        if self.moves().is_empty() {
            return Outcome::Win(if self.attack { Second } else { First }, "blocked");
        }
        Outcome::Ongoing
    }
    fn perft(&self, depth: u32) -> u64 {
        if self.outcome() != Outcome::Ongoing {
            return 0;
        }
        let list = self.moves();
        if depth == 1 {
            return list.len() as u64;
        }
        list.into_iter()
            .map(|(from, to)| {
                let mut next = self.clone();
                next.play(from, to);
                next.perft(depth - 1)
            })
            .sum()
    }
}

fn perft(g: &mut Tafl, depth: u32) -> u64 {
    let list = moves(g);
    if depth == 1 {
        return list.len() as u64;
    }
    let mut n = 0;
    for m in list {
        let undo = g.make(m);
        n += perft(g, depth - 1);
        g.unmake(undo);
    }
    n
}

fn at(s: u8) -> At {
    (i32::from(s) / N, i32::from(s) % N)
}

/// The outcome without the endings that depend on history, which the naive
/// engine does not follow; they have their own tests.
fn by_position(g: &Tafl) -> Outcome {
    match g.outcome() {
        Outcome::Win(_, "repetition" | "perpetual") | Outcome::Draw(_) => Outcome::Ongoing,
        other => other,
    }
}

/// Compares the move list and the full effect of every move.
fn compare(g: &mut Tafl, reasons: &mut HashSet<&'static str>) {
    let plain = Naive::of(g);
    let list = moves(g);
    assert_eq!(by_position(g), plain.outcome(), "\n{}", draw(g));
    if g.outcome() != Outcome::Ongoing && by_position(g) == Outcome::Ongoing {
        return;
    }
    if let Outcome::Win(_, why) = g.outcome() {
        reasons.insert(why);
        assert!(list.is_empty());
        return;
    }
    let ours: HashSet<_> = list.iter().map(|m| (at(m.from), at(m.to))).collect();
    assert_eq!(ours.len(), list.len(), "a move listed twice");
    assert_eq!(ours, plain.moves(), "\n{}", draw(g));
    for m in list {
        let mut next = plain.clone();
        next.play(at(m.from), at(m.to));
        let undo = g.make(m);
        assert_eq!(Naive::of(g).grid, next.grid, "{m:?}\n{}", draw(g));
        assert_eq!(by_position(g), next.outcome(), "{m:?}\n{}", draw(g));
        if let Outcome::Win(_, why) = g.outcome() {
            reasons.insert(why);
        }
        g.unmake(undo);
    }
}

#[test]
fn perft_agrees_with_the_naive_engine() {
    let mut g = Tafl::new(());
    for (depth, nodes) in [(1, 116), (2, 6_788), (3, 806_344)] {
        assert_eq!(perft(&mut g, depth), nodes, "depth {depth}");
        assert_eq!(Naive::of(&g).perft(depth), nodes, "naive, depth {depth}");
    }
    assert_eq!(perft(&mut g, 4), 50_456_804);
}

/// Slow; confirms the depth 4 number above.
#[test]
#[ignore = "takes minutes"]
fn perft_4_agrees_with_the_naive_engine() {
    assert_eq!(Naive::of(&Tafl::new(())).perft(4), 50_456_804);
}

#[test]
fn random_games_agree_with_the_naive_engine() {
    let mut reasons = HashSet::new();
    for seed in 0..20u64 {
        let mut g = Tafl::new(());
        for ply in 0u64.. {
            // Every seventh position, always both sides in turn.
            if ply % 7 == 0 {
                compare(&mut g, &mut reasons);
            }
            let list = moves(&g);
            if list.is_empty() {
                break;
            }
            g.make(list[mix(seed << 32 | ply) as usize % list.len()]);
        }
    }
}

const SEEDS: [&str; 5] = [
    // An exit fort with attackers close by.
    ". . . . . . . . . . .
     . . . . A . . . . . .
     . . . . . . . . . . .
     . . . . . . . D . . .
     . A . . . . . . . . .
     . . . . . . . . . . .
     . . . . A . . . A . .
     . . . D . D . . . . .
     . . A . D D A . . . .
     . . . . D . D . . . .
     . . A . D K D A . . .",
    // The ring drawn on the rules page.
    ". . . . . . . . . . .
     . . . A A A . . . . .
     . . A . D . A A . . .
     . A . D . D . . A . .
     A . . D . . D . A . .
     A . . D . . . D A . .
     . A . . D K . . . A .
     . A . D . . D . . A .
     . . A . . D . . A . .
     . . . A A A . A . . .
     . . . . . . A . . . .",
    // Shieldwalls ready on three edges, one of them with the king.
    ". . . . . . . . . . .
     . . . . . . . . . . .
     A . . . . . . . . . .
     D A . . . . . . . . A
     D A . . . . . . . D A
     D A . . . . . . . D A
     . . . . . . . . . . D
     A . . . . . . . . . .
     . . . D . . . . . D .
     . . A A A . . . . . .
     . . D K D A . . . . .",
    // A king in trouble next to the throne.
    ". . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . D . . . .
     . . . . A . . . . . .
     . . . D . A . . . . .
     . . A . . . A . . . .
     . . . . A K . D . . .
     . . . A . . A . . . .
     . . D . . A . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .",
    // Few men, shut in along the edges.
    ". A D . . . . . . . .
     . D . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . . . . . . .
     . . . . . A . . . . .
     . . . . A K A . . . .",
];

/// Shifts a few men of known positions about, so that rare rules are decided
/// both ways thousands of times.
#[test]
fn disturbed_positions_agree_with_the_naive_engine() {
    let mut reasons = HashSet::new();
    let mut compared = 0;
    for seed in 0..5_000u64 {
        let (mut attackers, mut defenders, mut king) = squares(SEEDS[seed as usize % SEEDS.len()]);
        let random = |k: u64, n: usize| mix(seed << 8 | k) as usize % n;
        for k in 0..random(0, 4) as u64 {
            let men = if random(4 * k + 1, 2) == 0 {
                &mut attackers
            } else {
                &mut defenders
            };
            let i = random(4 * k + 2, men.len());
            let near = men[i] as i32 + [1, -1, 11, -11, 0, 0][random(4 * k + 3, 6)];
            if (0..121).contains(&near) {
                men[i] = near as u8;
            } else {
                men.swap_remove(i);
            }
        }
        if random(90, 8) == 0 {
            king = random(91, 121) as u8;
        }
        let side = if random(92, 2) == 0 { First } else { Second };
        // Overlaps and men on restricted squares are simply skipped.
        if let Ok(mut g) = Tafl::from_position(&attackers, &defenders, king, side) {
            compare(&mut g, &mut reasons);
            compared += 1;
        }
    }
    println!("{compared} positions, endings seen: {reasons:?}");
    assert!(compared > 3_000);
    for why in ["captured", "corner", "fort", "encircled", "blocked"] {
        assert!(reasons.contains(why), "{why} never came up");
    }
}
