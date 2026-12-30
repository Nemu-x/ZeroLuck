use crate::{Analysis, Clock, Playable, Thought};
use ai_core::{Budget, Level};
use game_core::{Game, Outcome, mix};
use gomoku::patterns::{Position, Set};
use gomoku::{CELLS, Config, Gomoku, Limits, Ruleset, Table, search};

const OPEN_SEARCH_BITS: u32 = 18;

/// Search limits of a level, the hard time limit in milliseconds and the table size.
fn limits(level: Level) -> (Limits, f64, u32) {
    let (max_depth, max_nodes, hard, bits) = match level {
        // These two do not search, see [`glance`].
        Level::Beginner | Level::Casual => (1, 0, 400.0, 10),
        Level::Advanced => (2, 500, 1_000.0, 14),
        Level::Expert => (4, 5_000, 3_000.0, 16),
        Level::Master => (12, 1_500_000, 5_000.0, 19),
    };
    let limits = Limits {
        max_depth,
        max_nodes,
    };
    (limits, hard, bits)
}

/// How carefully a weak level looks at the board.
#[derive(Clone, Copy)]
struct Attention {
    /// Share of positions, in percent, where open threes go unnoticed.
    overlooks: u64,
    /// Among how many of the best-looking places it chooses.
    spread: usize,
}

fn attention(level: Level) -> Option<Attention> {
    match level {
        Level::Beginner => Some(Attention {
            overlooks: 76,
            spread: 18,
        }),
        Level::Casual => Some(Attention {
            overlooks: 20,
            spread: 3,
        }),
        _ => None,
    }
}

/// Looks at the lines on the board, not at replies. Rows of four are always
/// finished and blocked, but in some positions, always the same ones, neither
/// side's open threes are noticed.
fn glance(game: &Gomoku, attention: Attention) -> Option<usize> {
    let pos = Position::new(game.clone());
    let me = game.current_player();
    let (mine, theirs) = (pos.threats(me), pos.threats(me.other()));
    if let Some(cell) = mine.five.first().or(theirs.five.first()) {
        return Some(cell);
    }
    let roll = mix(game.position_key() ^ 0x511b);
    let overlooks = roll % 100 < attention.overlooks;
    if !overlooks {
        if let Some(cell) = mine.double.first() {
            return Some(cell);
        }
        if let Some(cell) = best(&pos, pos.defences(me.other())).first() {
            return Some(*cell);
        }
    }
    let unnoticed = mine.double.union(theirs.double).union(mine.three);
    let ranked: Vec<usize> = best(&pos, pos.relevant())
        .into_iter()
        .filter(|c| !overlooks || !unnoticed.contains(*c))
        .take(attention.spread)
        .collect();
    let pick = (roll >> 32) as usize % ranked.len().max(1);
    let anywhere = || (0..CELLS).find(|c| game.stone(*c).is_none());
    ranked.get(pick).copied().or_else(anywhere)
}

fn best(pos: &Position, set: Set) -> Vec<usize> {
    let mut cells: Vec<usize> = set.iter().collect();
    cells.sort_by_key(|c| std::cmp::Reverse(pos.interest(*c)));
    cells
}

fn thought(r: gomoku::Report) -> Thought {
    Thought {
        best: r.best.map(Gomoku::encode_move),
        score: r.score,
        depth: r.depth,
        nodes: r.nodes,
        pv: r.pv.into_iter().map(Gomoku::encode_move).collect(),
    }
}

impl Playable for Gomoku {
    const VARIANTS: &'static [(&'static str, Config)] = &[
        (
            "freestyle",
            Config {
                ruleset: Ruleset::Freestyle,
            },
        ),
        (
            "standard",
            Config {
                ruleset: Ruleset::Standard,
            },
        ),
    ];
    /// Each position costs far more than in other games.
    const ANALYSIS: Analysis = Analysis {
        limits: ai_core::Limits {
            max_depth: 12,
            max_nodes: 100_000,
        },
        scale: 700.0,
    };

    /// The table and its size in bits.
    type Memory = (Table, u32);

    /// 225 cells (0 empty, 1 first, 2 second), then the cells of the winning lines.
    fn view(&self) -> Vec<u8> {
        let owner = |c| self.stone(c).map_or(0, |p| p as u8 + 1);
        let mut v: Vec<u8> = (0..CELLS).map(owner).collect();
        v.extend(self.winning_cells().into_iter().map(|c| c as u8));
        v
    }

    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Self::Memory>) -> Thought {
        if let Some(attention) = attention(level).filter(|_| self.outcome() == Outcome::Ongoing) {
            let best = glance(self, attention).map(|c| c as u32);
            return Thought {
                best,
                nodes: 1,
                pv: best.into_iter().collect(),
                ..Thought::default()
            };
        }
        let (limits, hard, bits) = limits(level);
        if memory.as_ref().is_none_or(|(_, b)| *b < bits) {
            *memory = Some((Table::new(bits), bits));
        }
        let (table, _) = memory.get_or_insert_with(|| (Table::new(bits), bits));
        let budget = Budget { soft: hard, hard }.scaled(clock.scale);
        let mut stop = || (clock.elapsed)() >= budget.hard;
        thought(search(self, limits, table, &mut stop))
    }

    fn think(
        &self,
        limits: ai_core::Limits,
        stop: &mut dyn FnMut() -> bool,
        memory: &mut Option<Self::Memory>,
    ) -> Thought {
        let limits = Limits {
            max_depth: limits.max_depth,
            max_nodes: limits.max_nodes,
        };
        let (table, _) =
            memory.get_or_insert_with(|| (Table::new(OPEN_SEARCH_BITS), OPEN_SEARCH_BITS));
        thought(search(self, limits, table, stop))
    }
}
