use crate::{Clock, Playable, Thought};
use ai_core::{Budget, Level};
use game_core::{Game, mix};
use gomoku::patterns::{Position, Set};
use gomoku::{CELLS, Config, Gomoku, Limits, Ruleset, Table, search};

const OPEN_SEARCH_BITS: u32 = 18;

/// Search limits of a level, the hard time limit in milliseconds and the table size.
fn limits(level: Level) -> (Limits, f64, u32) {
    let (max_depth, max_nodes, hard, bits) = match level {
        // Beginners do not search, see [`glance`].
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

/// A beginner: looks at the lines on the board, not at replies. They finish and
/// block a row of four, but in some positions, always the same ones, they overlook
/// an open three or are content with a second-best place.
fn glance(game: &Gomoku) -> Option<usize> {
    let pos = Position::new(game.clone());
    let me = game.current_player();
    let (mine, theirs) = (pos.threats(me), pos.threats(me.other()));
    if let Some(cell) = mine.five.first().or(theirs.five.first()) {
        return Some(cell);
    }
    let roll = mix(game.position_key() ^ 0x511b);
    let overlooks = roll % 100 < 55;
    if !overlooks {
        if let Some(cell) = mine.double.first() {
            return Some(cell);
        }
        if let Some(cell) = best(&pos, pos.defences(me.other())).first() {
            return Some(*cell);
        }
    }
    // Neither side's strongest places, so that an overlooked one stays overlooked.
    let ranked: Vec<usize> = best(&pos, pos.relevant())
        .into_iter()
        .filter(|c| !overlooks || !(mine.double.contains(*c) || theirs.double.contains(*c)))
        .collect();
    let choice = (roll >> 32) as usize % if overlooks { 6 } else { 2 };
    ranked
        .get(choice.min(ranked.len().saturating_sub(1)))
        .copied()
        .or_else(|| (0..CELLS).find(|c| game.stone(*c).is_none()))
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
        if level == Level::Beginner && self.outcome() == game_core::Outcome::Ongoing {
            let best = glance(self).map(|c| c as u32);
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
