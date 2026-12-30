//! ASCII boards and a deliberately naive second implementation of the rules.
//! It shares no code with the engine: it walks a grid by coordinates.
#![allow(dead_code)]

use fanorona::{Fanorona, Move};
use game_core::{Game, Player, mix};

/// Reads five rows, rank 5 first: `w` first player, `b` second, `.` empty.
pub fn sets(rows: [&str; 5]) -> [u64; 2] {
    let mut out = [0; 2];
    for (i, row) in rows.iter().enumerate() {
        assert_eq!(row.len(), 9, "row {row:?}");
        for (file, ch) in row.chars().enumerate() {
            let bit = 1 << ((4 - i) * 9 + file);
            match ch {
                'w' => out[0] |= bit,
                'b' => out[1] |= bit,
                '.' => {}
                _ => panic!("unknown piece {ch}"),
            }
        }
    }
    out
}

pub fn at(rows: [&str; 5], side: Player) -> Fanorona {
    Fanorona::from_position(sets(rows), side).unwrap()
}

pub fn show(g: &Fanorona) -> [String; 5] {
    let (w, b) = (g.pieces(Player::First), g.pieces(Player::Second));
    [4, 3, 2, 1, 0].map(|rank| {
        (0..9)
            .map(
                |file| match (w >> (rank * 9 + file) & 1, b >> (rank * 9 + file) & 1) {
                    (0, 0) => '.',
                    (1, 0) => 'w',
                    (0, 1) => 'b',
                    _ => panic!("two pieces on one point"),
                },
            )
            .collect()
    })
}

pub fn moves(g: &Fanorona) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}

/// Legal actions in notation, sorted, joined by spaces.
pub fn legal(g: &Fanorona) -> String {
    let mut names: Vec<String> = moves(g).into_iter().map(Fanorona::notation).collect();
    names.sort();
    names.join(" ")
}

/// Plays actions written in notation; each must be legal.
pub fn play(g: &mut Fanorona, line: &str) {
    for word in line.split_whitespace() {
        let mv = moves(g)
            .into_iter()
            .find(|m| Fanorona::notation(*m) == word)
            .unwrap_or_else(|| panic!("{word} is not legal; legal: {}", legal(g)));
        g.apply(mv).unwrap();
    }
}

pub fn random_move(g: &Fanorona, seed: u64) -> Option<Move> {
    let list = moves(g);
    (!list.is_empty()).then(|| list[mix(seed) as usize % list.len()])
}

type Point = (i32, i32);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Step {
    Paika(Point, Point),
    Approach(Point, Point),
    Withdraw(Point, Point),
    End,
}

impl Step {
    pub fn of(mv: Move) -> Self {
        let p = |i: u8| (i32::from(i / 9), i32::from(i % 9));
        match mv {
            Move::Paika(a, b) => Self::Paika(p(a), p(b)),
            Move::Approach(a, b) => Self::Approach(p(a), p(b)),
            Move::Withdraw(a, b) => Self::Withdraw(p(a), p(b)),
            Move::End => Self::End,
        }
    }
}

#[derive(Clone, Debug)]
pub struct Naive {
    pub grid: [[char; 9]; 5],
    pub side: char,
    /// Points used in this turn, in order.
    pub path: Vec<Point>,
}

impl Naive {
    pub fn of(g: &Fanorona) -> Self {
        assert!(g.moving_piece().is_none());
        let rows = show(g);
        let mut grid = [['.'; 9]; 5];
        for (rank, row) in rows.iter().rev().enumerate() {
            for (file, ch) in row.chars().enumerate() {
                grid[rank][file] = ch;
            }
        }
        Self {
            grid,
            side: ['w', 'b'][g.current_player().index()],
            path: vec![],
        }
    }

    fn at(&self, (r, f): Point) -> Option<char> {
        ((0..5).contains(&r) && (0..9).contains(&f)).then(|| self.grid[r as usize][f as usize])
    }
    fn enemy(&self) -> char {
        if self.side == 'w' { 'b' } else { 'w' }
    }
    pub fn count(&self, who: char) -> i32 {
        self.grid.iter().flatten().filter(|c| **c == who).count() as i32
    }

    /// Enemy pieces met when walking from `p`, not counting `p`.
    fn walk(&self, p: Point, dr: i32, df: i32) -> Vec<Point> {
        (1..9)
            .map(|k| (p.0 + dr * k, p.1 + df * k))
            .take_while(|q| self.at(*q) == Some(self.enemy()))
            .collect()
    }

    fn captures_of(&self, from: Point, out: &mut Vec<Step>) {
        for dr in -1..=1 {
            for df in -1..=1 {
                let to = (from.0 + dr, from.1 + df);
                let diagonal = dr != 0 && df != 0;
                if (dr, df) == (0, 0)
                    || (diagonal && (from.0 + from.1) % 2 != 0)
                    || self.at(to) != Some('.')
                    || self.path.contains(&to)
                {
                    continue;
                }
                if let [.., a, b] = self.path[..]
                    && (b.0 - a.0, b.1 - a.1) == (dr, df)
                {
                    continue;
                }
                if !self.walk(to, dr, df).is_empty() {
                    out.push(Step::Approach(from, to));
                }
                if !self.walk(from, -dr, -df).is_empty() {
                    out.push(Step::Withdraw(from, to));
                }
            }
        }
    }

    fn own(&self) -> Vec<Point> {
        (0..5)
            .flat_map(|r| (0..9).map(move |f| (r, f)))
            .filter(|p| self.at(*p) == Some(self.side))
            .collect()
    }

    /// Sorted legal steps. Knows nothing about draws.
    pub fn steps(&self) -> Vec<Step> {
        let mut out = vec![];
        if let Some(p) = self.path.last() {
            self.captures_of(*p, &mut out);
            out.push(Step::End);
        } else {
            for p in self.own() {
                self.captures_of(p, &mut out);
            }
            if out.is_empty() {
                for p in self.own() {
                    for to in (-1..=1).flat_map(|r| (-1..=1).map(move |f| (p.0 + r, p.1 + f))) {
                        let straight = to.0 == p.0 || to.1 == p.1;
                        if self.at(to) == Some('.') && (straight || (p.0 + p.1) % 2 == 0) {
                            out.push(Step::Paika(p, to));
                        }
                    }
                }
            }
        }
        out.sort();
        out
    }

    pub fn play(&self, step: Step) -> Self {
        let mut next = self.clone();
        let (from, to, gone) = match step {
            Step::End => {
                next.path.clear();
                next.side = self.enemy();
                return next;
            }
            Step::Paika(a, b) => (a, b, vec![]),
            Step::Approach(a, b) => (a, b, self.walk(b, b.0 - a.0, b.1 - a.1)),
            Step::Withdraw(a, b) => (a, b, self.walk(a, a.0 - b.0, a.1 - b.1)),
        };
        next.grid[from.0 as usize][from.1 as usize] = '.';
        next.grid[to.0 as usize][to.1 as usize] = self.side;
        for q in &gone {
            next.grid[q.0 as usize][q.1 as usize] = '.';
        }
        if !gone.is_empty() {
            if next.path.is_empty() {
                next.path.push(from);
            }
            next.path.push(to);
            let mut more = vec![];
            next.captures_of(to, &mut more);
            if !more.is_empty() {
                return next;
            }
        }
        next.path.clear();
        next.side = self.enemy();
        next
    }

    pub fn perft(&self, depth: u32) -> u64 {
        if depth == 0 {
            return 1;
        }
        let steps = self.steps();
        steps.iter().map(|s| self.play(*s).perft(depth - 1)).sum()
    }

    /// Plain exhaustive search: can the player on move win within `turns` turns,
    /// counting both players? No pruning tricks, no evaluation.
    pub fn wins(&self, turns: u32) -> bool {
        turns > 0
            && self.steps().into_iter().any(|s| {
                let next = self.play(s);
                if next.side == self.side {
                    next.wins(turns)
                } else {
                    next.loses(turns - 1)
                }
            })
    }
    /// The player on move has lost already or loses whatever they do.
    pub fn loses(&self, turns: u32) -> bool {
        let steps = self.steps();
        steps.is_empty()
            || turns > 0
                && steps.into_iter().all(|s| {
                    let next = self.play(s);
                    if next.side == self.side {
                        next.loses(turns)
                    } else {
                        next.wins(turns - 1)
                    }
                })
    }

    /// Material for the player on move once every forced capture is played out.
    pub fn settle(&self) -> i32 {
        if self.count(self.side) == 0 {
            return -15_000;
        }
        let steps = self.steps();
        if matches!(steps[..], [] | [Step::Paika(..), ..]) {
            return (self.count(self.side) - self.count(self.enemy())) * 100;
        }
        let score = |s: &Step| {
            let next = self.play(*s);
            if next.side == self.side {
                next.settle()
            } else {
                -next.settle()
            }
        };
        steps.iter().map(score).max().unwrap()
    }
}

/// A few pieces each on pseudo-random points.
pub fn scattered(seed: u64, first: u32, second: u32) -> Fanorona {
    let mut sets = [0u64; 2];
    let mut step = seed << 16;
    while sets[0].count_ones() + sets[1].count_ones() < first + second {
        let bit = 1 << (mix(step) % 45);
        step += 1;
        if (sets[0] | sets[1]) & bit == 0 {
            sets[usize::from(sets[0].count_ones() == first)] |= bit;
        }
    }
    Fanorona::from_position(sets, Player::First).unwrap()
}
