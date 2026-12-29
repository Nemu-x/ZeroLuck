//! Board drawings and a deliberately naive second implementation of the rules.
#![allow(dead_code)]

use bagh_chal::{BaghChal, Move};
use game_core::{Game, Outcome, Player};

/// Reads five rows, rank 5 first: `T` tiger, `G` goat, `.` empty.
pub fn board(art: &str, reserve: u8, side: Player) -> BaghChal {
    let (mut tigers, mut goats) = (vec![], vec![]);
    let cells: Vec<char> = art.chars().filter(|c| !c.is_whitespace()).collect();
    assert_eq!(cells.len(), 25, "a board has 25 points");
    for (i, cell) in cells.iter().enumerate() {
        let p = ((4 - i / 5) * 5 + i % 5) as u8;
        match cell {
            'T' => tigers.push(p),
            'G' => goats.push(p),
            '.' => {}
            other => panic!("unexpected {other}"),
        }
    }
    BaghChal::from_position(&tigers, &goats, reserve, side).unwrap()
}

/// `a1` is 0, `e5` is 24.
pub fn point(name: &str) -> u8 {
    let b = name.as_bytes();
    (b[1] - b'1') * 5 + b[0] - b'a'
}

pub fn moves(g: &BaghChal) -> Vec<Move> {
    let mut v = vec![];
    g.legal_moves(&mut v);
    v
}

pub fn names(g: &BaghChal) -> Vec<String> {
    let mut v: Vec<String> = moves(g).into_iter().map(BaghChal::notation).collect();
    v.sort();
    v
}

/// Plays moves given in notation, checking that each one is legal.
pub fn play(g: &mut BaghChal, line: &str) {
    for name in line.split_whitespace() {
        let mv = moves(g)
            .into_iter()
            .find(|m| BaghChal::notation(*m) == name)
            .unwrap_or_else(|| panic!("{name} is not legal"));
        g.apply(mv).unwrap();
    }
}

type Grid = [[char; 5]; 5];

/// Works on characters and coordinates and shares no tables with the engine.
#[derive(Clone)]
pub struct Naive {
    grid: Grid,
    reserve: u32,
    goats_turn: bool,
    captured: u32,
    /// Every position since the start, with nothing cut off.
    seen: Vec<(Grid, u32, bool)>,
    quiet: u32,
}

impl Naive {
    pub fn of(g: &BaghChal) -> Self {
        let mut grid = [['.'; 5]; 5];
        for p in 0..25 {
            if g.tigers() >> p & 1 == 1 {
                grid[p / 5][p % 5] = 'T';
            } else if g.goats() >> p & 1 == 1 {
                grid[p / 5][p % 5] = 'G';
            }
        }
        let on_board = grid.iter().flatten().filter(|c| **c == 'G').count() as u32;
        let (reserve, goats_turn) = (u32::from(g.reserve()), g.current_player() == Player::First);
        Self {
            grid,
            reserve,
            goats_turn,
            captured: 20 - reserve - on_board,
            seen: vec![(grid, reserve, goats_turn)],
            quiet: 0,
        }
    }

    fn at(&self, r: i32, c: i32) -> Option<char> {
        ((0..5).contains(&r) && (0..5).contains(&c)).then(|| self.grid[r as usize][c as usize])
    }

    fn name(r: i32, c: i32) -> String {
        format!("{}{}", ['a', 'b', 'c', 'd', 'e'][c as usize], r + 1)
    }

    fn piece_moves(&self, piece: char) -> Vec<String> {
        let mut out = vec![];
        for r in 0..5 {
            for c in 0..5 {
                if self.at(r, c) != Some(piece) {
                    continue;
                }
                let mut directions = vec![(0, 1), (1, 0), (0, -1), (-1, 0)];
                // Corners, the centre and every second point carry diagonals.
                if (r - c) % 2 == 0 {
                    directions.extend([(1, 1), (1, -1), (-1, 1), (-1, -1)]);
                }
                for (dr, dc) in directions {
                    let (near, far) = (self.at(r + dr, c + dc), self.at(r + 2 * dr, c + 2 * dc));
                    if near == Some('.') {
                        out.push(format!(
                            "{}-{}",
                            Self::name(r, c),
                            Self::name(r + dr, c + dc)
                        ));
                    }
                    if piece == 'T' && near == Some('G') && far == Some('.') {
                        out.push(format!(
                            "{}x{}",
                            Self::name(r, c),
                            Self::name(r + 2 * dr, c + 2 * dc)
                        ));
                    }
                }
            }
        }
        out
    }

    fn turn_moves(&self) -> Vec<String> {
        if !self.goats_turn {
            return self.piece_moves('T');
        }
        if self.reserve == 0 {
            return self.piece_moves('G');
        }
        let mut out = vec![];
        for r in 0..5 {
            for c in 0..5 {
                if self.at(r, c) == Some('.') {
                    out.push(Self::name(r, c));
                }
            }
        }
        out
    }

    pub fn outcome(&self) -> Outcome {
        let now = (self.grid, self.reserve, self.goats_turn);
        if self.captured >= 5 {
            Outcome::Win(Player::Second, "captures")
        } else if self.piece_moves('T').is_empty() {
            Outcome::Win(Player::First, "trapped")
        } else if self.turn_moves().is_empty() {
            Outcome::Win(Player::Second, "blocked")
        } else if self.quiet >= 100 {
            Outcome::Draw("quiet")
        } else if self.seen.iter().filter(|s| **s == now).count() >= 3 {
            Outcome::Draw("repetition")
        } else {
            Outcome::Ongoing
        }
    }

    pub fn moves(&self) -> Vec<String> {
        if self.outcome() != Outcome::Ongoing {
            return vec![];
        }
        let mut out = self.turn_moves();
        out.sort();
        out
    }

    pub fn after(&self, mv: &str) -> Self {
        let mut next = self.clone();
        let spot = |s: &str| {
            let p = usize::from(point(s));
            (p / 5, p % 5)
        };
        next.quiet = 0;
        if mv.len() == 2 {
            let (r, c) = spot(mv);
            next.grid[r][c] = 'G';
            next.reserve -= 1;
        } else {
            let ((r, c), (tr, tc)) = (spot(&mv[..2]), spot(&mv[3..]));
            next.grid[tr][tc] = next.grid[r][c];
            next.grid[r][c] = '.';
            if mv.contains('x') {
                next.grid[r.midpoint(tr)][c.midpoint(tc)] = '.';
                next.captured += 1;
            } else {
                next.quiet = self.quiet + 1;
            }
        }
        next.goats_turn = !self.goats_turn;
        next.seen.push((next.grid, next.reserve, next.goats_turn));
        next
    }

    pub fn perft(&self, depth: u32) -> u64 {
        if depth == 0 {
            return 1;
        }
        self.moves()
            .iter()
            .map(|m| self.after(m).perft(depth - 1))
            .sum()
    }

    /// Plain exhaustive search: no pruning, no table, no evaluation. Positive when the
    /// player to move wins within `depth` turns, negative when that player loses, zero
    /// when neither is forced. Quicker wins have a larger magnitude.
    pub fn solve(&self, depth: i32) -> i32 {
        match self.outcome() {
            Outcome::Win(p, _) => {
                let mine = (p == Player::First) == self.goats_turn;
                return if mine { depth + 1 } else { -depth - 1 };
            }
            Outcome::Draw(_) => return 0,
            Outcome::Ongoing if depth == 0 => return 0,
            Outcome::Ongoing => {}
        }
        self.moves()
            .iter()
            .map(|m| -self.after(m).solve(depth - 1))
            .max()
            .unwrap()
    }

    /// The moves that reach the result of [`Naive::solve`].
    pub fn best_moves(&self, depth: i32) -> Vec<String> {
        let value = self.solve(depth);
        self.moves()
            .into_iter()
            .filter(|m| -self.after(m).solve(depth - 1) == value)
            .collect()
    }
}

/// The same position as if the game had started from it.
pub fn without_history(g: &BaghChal) -> BaghChal {
    let points = |set: u32| -> Vec<u8> { (0..25).filter(|p| set >> p & 1 == 1).collect() };
    BaghChal::from_position(
        &points(g.tigers()),
        &points(g.goats()),
        g.reserve(),
        g.current_player(),
    )
    .unwrap()
}
