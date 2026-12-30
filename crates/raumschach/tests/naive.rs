//! The engine against a slow second copy of the rules, written for clarity and
//! sharing no code with it: coordinates instead of sets, and a move is legal if the
//! king cannot be taken afterwards.

mod common;

use common::{moves, random_positions};
use game_core::{Game, Outcome, Player};
use raumschach::Raumschach;
use std::collections::HashSet;

#[derive(Clone)]
struct Slow {
    /// `[level][rank][file]`: upper case for White, `.` if empty.
    cells: [[[char; 5]; 5]; 5],
    white: bool,
}

type Cell = (i32, i32, i32);
type Step = (Cell, Cell, Option<char>);

/// All vectors whose sizes along the axes, sorted, are `shape`.
fn vectors(shape: [i32; 3]) -> Vec<Cell> {
    let mut out = vec![];
    for z in -2i32..=2 {
        for y in -2i32..=2 {
            for x in -2i32..=2 {
                let mut sizes = [x.abs(), y.abs(), z.abs()];
                sizes.sort_unstable();
                if sizes == shape {
                    out.push((z, y, x));
                }
            }
        }
    }
    out
}

impl Slow {
    fn start() -> Self {
        let mut cells = [[['.'; 5]; 5]; 5];
        let row = |text: &str| -> [char; 5] {
            let list: Vec<char> = text.chars().collect();
            list.try_into().unwrap()
        };
        cells[0][0] = row("RNKNR");
        cells[0][1] = row("PPPPP");
        cells[1][0] = row("BUQBU");
        cells[1][1] = row("PPPPP");
        cells[3][3] = row("ppppp");
        cells[3][4] = row("ubqub");
        cells[4][3] = row("ppppp");
        cells[4][4] = row("rnknr");
        Self { cells, white: true }
    }

    fn of(g: &Raumschach) -> Self {
        let mut cells = [[['.'; 5]; 5]; 5];
        for (i, byte) in g.cells().iter().enumerate() {
            let letters = [".PNBURQK", ".pnburqk"][usize::from(byte / 8)];
            cells[i / 25][i / 5 % 5][i % 5] = letters.chars().nth(usize::from(byte % 8)).unwrap();
        }
        let white = g.current_player() == Player::First;
        Self { cells, white }
    }

    fn at(&self, (z, y, x): Cell) -> Option<char> {
        let on = |v: i32| (0..5).contains(&v);
        (on(x) && on(y) && on(z)).then(|| self.cells[z as usize][y as usize][x as usize])
    }

    fn set(&mut self, (z, y, x): Cell, piece: char) {
        self.cells[z as usize][y as usize][x as usize] = piece;
    }

    /// Moves of the side on move, not asking whether its king survives.
    fn pseudo(&self) -> Vec<Step> {
        let own = |c: char| c != '.' && c.is_ascii_uppercase() == self.white;
        let faces = vectors([0, 0, 1]);
        let edges = vectors([0, 1, 1]);
        let corners = vectors([1, 1, 1]);
        let all = [faces.clone(), edges.clone(), corners.clone()].concat();
        let mut out = vec![];
        for i in 0..125 {
            let from = (i / 25, i / 5 % 5, i % 5);
            let piece = self.at(from).unwrap();
            if !own(piece) {
                continue;
            }
            let add = |v: Cell, k: i32| (from.0 + v.0 * k, from.1 + v.1 * k, from.2 + v.2 * k);
            let (steps, far) = match piece.to_ascii_uppercase() {
                'N' => (vectors([0, 1, 2]), 1),
                'K' => (all.clone(), 1),
                'Q' => (all.clone(), 4),
                'R' => (faces.clone(), 4),
                'B' => (edges.clone(), 4),
                'U' => (corners.clone(), 4),
                _ => {
                    let ahead = if self.white { 1 } else { -1 };
                    let last = if self.white { 4 } else { 0 };
                    // Never back, neither in rank nor in level.
                    let onward = |v: &&Cell| v.0 * ahead >= 0 && v.1 * ahead >= 0;
                    let mut arrive = |to: Cell| {
                        if (to.0, to.1) == (last, last) {
                            out.extend("QRNBU".chars().map(|c| (from, to, Some(c))));
                        } else {
                            out.push((from, to, None));
                        }
                    };
                    for v in faces.iter().filter(onward).filter(|v| v.2 == 0) {
                        if self.at(add(*v, 1)) == Some('.') {
                            arrive(add(*v, 1));
                        }
                    }
                    for v in edges.iter().filter(onward) {
                        if self.at(add(*v, 1)).is_some_and(|c| c != '.' && !own(c)) {
                            arrive(add(*v, 1));
                        }
                    }
                    continue;
                }
            };
            for v in steps {
                for k in 1..=far {
                    let to = add(v, k);
                    match self.at(to) {
                        Some('.') => out.push((from, to, None)),
                        Some(c) if !own(c) => {
                            out.push((from, to, None));
                            break;
                        }
                        _ => break,
                    }
                }
            }
        }
        out
    }

    fn after(&self, (from, to, promotion): Step) -> Self {
        let mut next = self.clone();
        let mut piece = self.at(from).unwrap();
        if let Some(p) = promotion {
            piece = if self.white {
                p
            } else {
                p.to_ascii_lowercase()
            };
        }
        next.set(from, '.');
        next.set(to, piece);
        next.white = !self.white;
        next
    }

    fn takes_a_king(&self) -> bool {
        self.pseudo()
            .iter()
            .any(|(_, to, _)| matches!(self.at(*to), Some('k' | 'K')))
    }

    fn legal(&self) -> Vec<Step> {
        let mut list = self.pseudo();
        list.retain(|s| !self.after(*s).takes_a_king());
        list
    }

    fn checked(&self) -> bool {
        let mut other = self.clone();
        other.white = !self.white;
        other.takes_a_king()
    }

    fn perft(&self, depth: u32) -> u64 {
        let list = self.legal();
        if depth == 1 {
            return list.len() as u64;
        }
        list.iter().map(|s| self.after(*s).perft(depth - 1)).sum()
    }
}

fn name((from, to, promotion): Step) -> String {
    let cell = |(z, y, x): Cell| {
        let letter = |first: u8, v: i32| char::from(first + v as u8);
        format!("{}{}{}", letter(b'A', z), letter(b'a', x), y + 1)
    };
    let end = promotion.map_or(String::new(), |p| format!("={p}"));
    format!("{}-{}{end}", cell(from), cell(to))
}

fn perft(g: &mut Raumschach, depth: u32) -> u64 {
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

#[test]
fn both_start_from_the_same_position() {
    let (slow, g) = (Slow::start(), Raumschach::new(()));
    assert_eq!(slow.cells, Slow::of(&g).cells);
    assert!(slow.white && g.current_player() == Player::First);
}

/// The positions `Slow::perft` and `perft` reach, counted by both.
const PERFT: [u64; 4] = [61, 3_615, 237_316, 15_587_032];

#[test]
fn perft_agrees_with_the_slow_rules() {
    let mut g = Raumschach::new(());
    for (depth, n) in (1..=3).zip(PERFT) {
        assert_eq!(perft(&mut g, depth), n);
    }
    for (depth, n) in (1..=2).zip(PERFT) {
        assert_eq!(Slow::start().perft(depth), n);
    }
}

#[test]
#[ignore = "takes minutes"]
fn perft_agrees_deeper() {
    assert_eq!(perft(&mut Raumschach::new(()), 4), PERFT[3]);
    assert_eq!(Slow::start().perft(3), PERFT[2]);
}

#[test]
fn random_games_agree_with_the_slow_rules() {
    let mut endings = HashSet::new();
    random_positions(25, |g| {
        let slow = Slow::of(g);
        let legal = slow.legal();
        assert_eq!(slow.checked(), g.checkers() != 0);
        let mated = Outcome::Win(g.current_player().other(), "checkmate");
        assert_eq!(g.outcome() == mated, legal.is_empty() && slow.checked());
        let stuck = legal.is_empty() && !slow.checked();
        assert_eq!(g.outcome() == Outcome::Draw("stalemate"), stuck);
        if g.outcome() == Outcome::Ongoing {
            let a: HashSet<String> = legal.into_iter().map(name).collect();
            let list = moves(g);
            assert_eq!(a.len(), list.len());
            assert_eq!(a, list.into_iter().map(Raumschach::notation).collect());
        } else {
            endings.insert(format!("{:?}", g.outcome()));
        }
    });
    assert!(endings.len() >= 2, "{endings:?}");
}
