//! Matches between the published levels of any game, counted for each side.
//!
//! Works on the same type-erased sessions as the website, so it measures exactly
//! what people play against.

use crate::arena::parallel;
use catalog::{Clock, Entry, Level, Limits, Session};
use game_core::{Outcome, Player, mix};
use std::collections::HashSet;
use std::time::Instant;

pub const HELP: &str = "\
Players: beginner casual advanced expert master   the published levels
         newcomer      sees what is on the board now, otherwise plays anywhere
         learner       Gomoku: also answers rows of three. Hex: also cuts the other off
         random        any legal move
         search:D:N    a search of depth D with at most N nodes";

const MAX_ACTIONS: usize = 2_000;

#[derive(Clone, Copy, Debug)]
pub enum Contestant {
    Level(Level),
    Newcomer,
    Learner,
    Random,
    Search(Limits),
}

impl Contestant {
    pub fn parse(text: &str) -> Result<Self, String> {
        if let Some(level) = Level::from_name(text) {
            return Ok(Self::Level(level));
        }
        let unknown = || format!("unknown player {text}");
        match text {
            "newcomer" => Ok(Self::Newcomer),
            "learner" => Ok(Self::Learner),
            "random" => Ok(Self::Random),
            _ => {
                let limits = text.strip_prefix("search:").ok_or_else(unknown)?;
                let (depth, nodes) = limits.split_once(':').ok_or_else(unknown)?;
                Ok(Self::Search(Limits {
                    max_depth: depth.parse().map_err(|_| unknown())?,
                    max_nodes: nodes.parse().map_err(|_| unknown())?,
                }))
            }
        }
    }

    /// `scale` multiplies the thinking time; `None` turns the clock off.
    pub fn choose(self, id: &str, game: &mut dyn Session, scale: Option<f64>, seed: u64) -> u32 {
        let roll = mix(game.hash() ^ seed);
        let any = |list: &[u32]| list[(roll % list.len() as u64) as usize];
        match self {
            Self::Random => any(&game.legal()),
            Self::Newcomer => any(&newcomer(id, game, false)),
            Self::Learner => any(&newcomer(id, game, true)),
            Self::Search(limits) => game.think(limits, &mut || false).best.unwrap_or(u32::MAX),
            Self::Level(level) => {
                let start = Instant::now();
                let clock = Clock {
                    elapsed: &|| match scale {
                        Some(_) => start.elapsed().as_secs_f64() * 1000.0,
                        None => 0.0,
                    },
                    scale: scale.unwrap_or(1.0),
                };
                game.play(level, &clock).best.unwrap_or(u32::MAX)
            }
        }
    }
}

/// The moves someone who has just read the rules might make: they see what can be
/// won or lost at once, and nothing further. A crude model, not a real person.
fn newcomer(id: &str, game: &dyn Session, answers_threes: bool) -> Vec<u32> {
    let legal = game.legal();
    let me = game.player();
    let good: Vec<u32> = match id {
        "gomoku" => {
            let view = game.view();
            let score = |cell: u32| line_through(&view, cell as usize, me, answers_threes);
            let top = legal.iter().map(|c| score(*c)).max().unwrap_or(0);
            legal.iter().copied().filter(|c| score(*c) == top).collect()
        }
        "bagh-chal" => legal
            .iter()
            .copied()
            .filter(|&code| {
                if me == Player::Second {
                    return code >> 10 == 2;
                }
                let mut next = catalog::find(id)
                    .and_then(|g| g.load(&game.bytes()))
                    .expect("own state");
                next.apply(code);
                !next.legal().iter().any(|reply| reply >> 10 == 2)
            })
            .collect(),
        "hex" => heading_home(&game.view(), me, answers_threes),
        "fanorona" => biggest_capture(id, game, &legal),
        "hnefatafl" => wins_and_losses(id, game, &legal, |_, _| 1),
        "raumschach" => wins_and_losses(id, game, &legal, |piece, me| {
            let worth = [0, 1, 3, 3, 3, 5, 9, 0][usize::from(piece % 8)];
            if usize::from(piece / 8) == me.index() {
                -worth
            } else {
                worth
            }
        }),
        "morris" | "twelve-mens-morris" => {
            let after = |bytes: &[u8], code: u32| {
                let mut next = catalog::find(id)
                    .and_then(|g| g.load(bytes))
                    .expect("own state");
                next.apply(code);
                next
            };
            // The last byte of a view tells that a mill has been closed.
            let closes = |s: &dyn Session| s.view().last() == Some(&1);
            let bytes = game.bytes();
            let (mills, other): (Vec<u32>, _) =
                legal.iter().partition(|c| closes(&*after(&bytes, **c)));
            if mills.is_empty() {
                let safe = |code: &u32| {
                    let next = after(&bytes, *code);
                    let bytes = next.bytes();
                    !next.legal().iter().any(|r| closes(&*after(&bytes, *r)))
                };
                other.into_iter().filter(safe).collect()
            } else {
                mills
            }
        }
        _ => vec![],
    };
    if good.is_empty() { legal } else { good }
}

/// Hex: cells on a shortest way home that touch what is already built. The other
/// side is stopped one stone before the end or, by a learner, whenever it is ahead.
fn heading_home(view: &[u8], me: Player, cuts: bool) -> Vec<u32> {
    let size = usize::from(view[0]);
    let cells = &view[3..];
    let mine = me as u8 + 1;
    let (own, theirs) = (ways(cells, size, mine), ways(cells, size, 3 - mine));
    let ahead = theirs.0 < own.0;
    let chosen = if own.0 > 1 && (theirs.0 == 1 || cuts && ahead) {
        theirs.1
    } else {
        own.1
    };
    let built = |c: &&usize| near(**c, size).any(|n| cells[n] == mine);
    let touching: Vec<usize> = chosen.iter().filter(built).copied().collect();
    let cells = if touching.is_empty() {
        chosen
    } else {
        touching
    };
    let code = |c: usize| (c / size * 16 + c % size) as u32;
    cells.into_iter().map(code).collect()
}

fn near(cell: usize, size: usize) -> impl Iterator<Item = usize> {
    let (col, row) = ((cell % size) as i32, (cell / size) as i32);
    let on = move |x: i32| (0..size as i32).contains(&x);
    [(-1, 0), (1, 0), (0, -1), (0, 1), (1, -1), (-1, 1)]
        .into_iter()
        .map(move |(c, r)| (col + c, row + r))
        .filter(move |(c, r)| on(*c) && on(*r))
        .map(move |(c, r)| r as usize * size + c as usize)
}

/// Stones `owner` still needs to join its sides, and the empty cells on ways that short.
fn ways(cells: &[u8], size: usize, owner: u8) -> (u32, Vec<usize>) {
    const FAR: u32 = 1_000;
    let line = |c: usize| if owner == 1 { c / size } else { c % size };
    let cost = |c: usize| match cells[c] {
        0 => 1,
        o if o == owner => 0,
        _ => FAR,
    };
    let from = |edge: usize| {
        let mut d: Vec<u32> = (0..cells.len())
            .map(|c| if line(c) == edge { cost(c) } else { FAR })
            .collect();
        loop {
            let mut changed = false;
            for c in 0..cells.len() {
                let best = near(c, size).map(|n| d[n]).min().unwrap_or(FAR) + cost(c);
                if best < d[c] {
                    d[c] = best;
                    changed = true;
                }
            }
            if !changed {
                return d;
            }
        }
    };
    let (a, b) = (from(0), from(size - 1));
    let through = |c: usize| a[c] + b[c] - cost(c).min(1);
    let empty = || (0..cells.len()).filter(|c| cells[*c] == 0);
    let least = empty().map(through).min().unwrap_or(FAR);
    (least, empty().filter(|c| through(*c) == least).collect())
}

/// Hnefatafl and Raumschach: wins if possible, does not lose to the next move if possible, and
/// otherwise weighs what is won against what the answer can win back. `worth` is the
/// value of a man for the player who gets rid of it.
fn wins_and_losses(
    id: &str,
    game: &dyn Session,
    legal: &[u32],
    worth: impl Fn(u8, Player) -> i32,
) -> Vec<u32> {
    // Both views begin with the board; what follows it on the larger one is left out.
    let men = |s: &dyn Session, me| {
        let view = s.view();
        let board = view.iter().take(125).filter(|v| **v != 0);
        board.map(|v| worth(*v, me)).sum::<i32>()
    };
    // What each move of the player on move gains him, and the position after it.
    let gains = |s: &dyn Session, codes: &[u32]| {
        let (me, bytes, entry) = (s.player(), s.bytes(), catalog::find(id));
        let before = men(s, me);
        let one = |code: &u32| {
            let mut next = entry.and_then(|g| g.load(&bytes)).expect("own state");
            next.apply(*code);
            let gain = match next.outcome() {
                Outcome::Win(p, _) if p == me => 1_000,
                _ => before - men(&*next, me),
            };
            (gain, next)
        };
        codes.iter().map(one).collect::<Vec<_>>()
    };
    let score = |(gain, next): (i32, Box<dyn Session>)| {
        let answers = gains(&*next, &next.legal());
        2 * gain - answers.iter().map(|(gain, _)| *gain).max().unwrap_or(0)
    };
    let scores: Vec<i32> = gains(game, legal).into_iter().map(score).collect();
    let top = scores.iter().max().copied().unwrap_or(0);
    let pairs = legal.iter().zip(&scores);
    pairs.filter(|(_, s)| **s == top).map(|(c, _)| *c).collect()
}

/// Fanorona: whatever takes the most men right now.
fn biggest_capture(id: &str, game: &dyn Session, legal: &[u32]) -> Vec<u32> {
    let men = |view: Vec<u8>| view[..45].iter().filter(|v| **v != 0).count();
    let left = |code: u32| {
        let mut next = catalog::find(id)
            .and_then(|g| g.load(&game.bytes()))
            .expect("own state");
        next.apply(code);
        men(next.view())
    };
    let fewest = legal.iter().map(|c| left(*c)).min().unwrap_or(0);
    legal
        .iter()
        .copied()
        .filter(|c| left(*c) == fewest)
        .collect()
}

/// How far along a line of five the cell is: finishing and blocking a five first,
/// then the longest own line that still has room.
fn line_through(view: &[u8], cell: usize, me: Player, answers_threes: bool) -> u32 {
    let (row, col) = ((cell / 15) as i32, (cell % 15) as i32);
    let mine = me as u8 + 1;
    let mut best = 0;
    for (dr, dc) in [(0, 1), (1, 0), (1, 1), (1, -1)] {
        for start in -4..=0 {
            let cells: Vec<u8> = (start..start + 5)
                .map(|i| (row + dr * i, col + dc * i))
                .filter(|(r, c)| (0..15).contains(r) && (0..15).contains(c))
                .map(|(r, c)| view[(r * 15 + c) as usize])
                .collect();
            if cells.len() < 5 {
                continue;
            }
            let own = cells.iter().filter(|v| **v == mine).count() as u32;
            let other = cells.iter().filter(|v| **v == 3 - mine).count() as u32;
            best = best.max(match (own, other) {
                (4, 0) => 100,
                (0, 4) => 90,
                (3, 0) if answers_threes => 80,
                (0, 3) if answers_threes => 70,
                (n, 0) => n,
                _ => 0,
            });
        }
    }
    best
}

/// Different short openings, always the same ones. Gomoku opens near the centre.
pub fn openings(
    game: &dyn Entry,
    variants: &[&'static str],
    count: usize,
    plies: usize,
) -> Vec<(&'static str, Vec<u32>)> {
    let mut seen = HashSet::new();
    let mut list = Vec::new();
    for seed in 0..count as u64 * 50 {
        let variant = variants[list.len() % variants.len()];
        let mut state = game.start(variant).expect("a listed variant");
        let mut line = Vec::new();
        for ply in 0..plies as u64 {
            let mut legal = state.legal();
            if game.id() == "gomoku" {
                let central = |c: &u32| (4..11).contains(&(c / 15)) && (4..11).contains(&(c % 15));
                legal.retain(central);
            }
            if legal.is_empty() {
                break;
            }
            let code = legal[(mix(seed << 8 | ply) % legal.len() as u64) as usize];
            state.apply(code);
            line.push(code);
        }
        if state.outcome() == Outcome::Ongoing && seen.insert(state.hash()) {
            list.push((variant, line));
        }
        if list.len() == count {
            break;
        }
    }
    list
}

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
pub struct Tally {
    pub won: u32,
    pub drawn: u32,
    pub lost: u32,
}

impl Tally {
    fn text(self) -> String {
        format!("{} / {} / {}", self.won, self.drawn, self.lost)
    }
    fn games(self) -> u32 {
        self.won + self.drawn + self.lost
    }
}

/// Results of the first contestant, playing first and playing second, and the
/// longest time each of the two took for one move, in milliseconds.
#[derive(Clone, Default, Debug)]
pub struct Outcomes {
    pub sides: [Tally; 2],
    pub pairs: Vec<f64>,
    pub slowest: [f64; 2],
}

impl Outcomes {
    /// Share of the points and the half-width of its 95% interval over pairs.
    fn score(&self) -> (f64, f64) {
        let n = self.pairs.len() as f64;
        let mean = self.pairs.iter().sum::<f64>() / n;
        let spread: f64 = self.pairs.iter().map(|p| (p - mean).powi(2)).sum();
        (mean, 1.96 * (spread / (n - 1.0).max(1.0) / n).sqrt())
    }
}

#[allow(clippy::too_many_arguments)]
pub fn play(
    game: &'static dyn Entry,
    variants: &[&'static str],
    contestants: [Contestant; 2],
    pairs: usize,
    plies: usize,
    skip: usize,
    scale: Option<f64>,
    threads: usize,
) -> Outcomes {
    let list = openings(game, variants, skip + pairs, plies);
    let list = &list[skip.min(list.len())..];
    let results = parallel(list.len(), threads, |i| {
        let (variant, line) = &list[i];
        let mut slowest = [0f64; 2];
        let games = [0, 1].map(|swap| {
            // One session per contestant, so that nobody shares a memory.
            let mut seats = [(); 2].map(|()| {
                let mut s = game.start(variant).expect("a listed variant");
                for code in line {
                    assert!(s.apply(*code), "openings are legal");
                }
                s
            });
            for _ in 0..MAX_ACTIONS {
                if seats[0].outcome() != Outcome::Ongoing {
                    break;
                }
                let who = seats[0].player().index() ^ swap;
                let start = Instant::now();
                let code = contestants[who].choose(game.id(), &mut *seats[who], scale, i as u64);
                slowest[who] = slowest[who].max(start.elapsed().as_secs_f64() * 1000.0);
                for seat in &mut seats {
                    assert!(seat.apply(code), "an illegal move");
                }
            }
            match seats[0].outcome() {
                Outcome::Win(p, _) if p.index() == swap => 1.0,
                Outcome::Win(..) => 0.0,
                Outcome::Draw(_) => 0.5,
                Outcome::Ongoing => panic!("the game did not finish"),
            }
        });
        (games, slowest)
    });
    let mut out = Outcomes::default();
    for (games, slowest) in results {
        for (tally, points) in out.sides.iter_mut().zip(games) {
            match points {
                1.0 => tally.won += 1,
                0.0 => tally.lost += 1,
                _ => tally.drawn += 1,
            }
        }
        out.pairs.push((games[0] + games[1]) / 2.0);
        for (all, one) in out.slowest.iter_mut().zip(slowest) {
            *all = all.max(one);
        }
    }
    out
}

pub fn heading() -> &'static str {
    "| First | Second | Games | W / D / L | Score of first (95%) | Moving first | Moving second | Slowest move |\n\
     | --- | --- | --- | --- | --- | --- | --- | --- |"
}

pub fn row(names: [&str; 2], o: &Outcomes) -> String {
    let [a, b] = o.sides;
    let all = Tally {
        won: a.won + b.won,
        drawn: a.drawn + b.drawn,
        lost: a.lost + b.lost,
    };
    let (score, error) = o.score();
    format!(
        "| {} | {} | {} | {} | {:.1}% ± {:.1} | {} | {} | {:.0} / {:.0} ms |",
        names[0],
        names[1],
        all.games(),
        all.text(),
        score * 100.0,
        error * 100.0,
        a.text(),
        b.text(),
        o.slowest[0],
        o.slowest[1],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_match_without_a_clock_repeats_whatever_the_thread_count() {
        for game in catalog::GAMES {
            let run = |threads| {
                let players = ["casual", "newcomer"].map(|p| Contestant::parse(p).unwrap());
                play(*game, &game.variants(), players, 3, 3, 0, None, threads)
            };
            let (a, b) = (run(1), run(3));
            assert_eq!(a.pairs, b.pairs);
            assert_eq!(a.sides[0].games() + a.sides[1].games(), 6);
        }
    }

    #[test]
    fn a_player_draws_itself_over_a_pair() {
        for game in catalog::GAMES {
            let me = Contestant::parse("search:1:2000").unwrap();
            let o = play(*game, &game.variants(), [me, me], 3, 3, 0, None, 2);
            assert_eq!(o.pairs, [0.5; 3]);
        }
    }
}
