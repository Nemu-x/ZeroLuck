//! For games that use the shared search in `ai-core`.

use crate::{Clock, Thought};
use ai_core::{Checkpoint, Evaluate, Limits, Profile, Report, Settings, Table, search_with};
use game_core::Game;

const OPEN_SEARCH_BITS: u32 = 18;

fn thought<G: Game>(r: Report<G::Move>) -> Thought {
    Thought {
        best: r.best.map(G::encode_move),
        score: r.score,
        depth: r.depth,
        nodes: r.nodes,
        pv: r.pv.into_iter().map(G::encode_move).collect(),
    }
}

/// Plays by a profile. `adjust` may change the settings made from it.
pub fn play<G: Evaluate>(
    game: &G,
    profile: &Profile,
    adjust: impl FnOnce(&mut Settings<G>),
    clock: &Clock,
    memory: &mut Option<Table>,
) -> Thought {
    if memory
        .as_ref()
        .is_none_or(|t| t.bits() < profile.table_bits)
    {
        *memory = Some(Table::new(profile.table_bits));
    }
    let table = memory.get_or_insert_with(|| Table::new(profile.table_bits));
    let mut settings = profile.settings();
    adjust(&mut settings);
    let budget = profile.budget.scaled(clock.scale);
    let mut stop = |at| budget.expired(at, (clock.elapsed)());
    thought::<G>(search_with(game, &settings, table, &mut stop))
}

pub fn think<G: Evaluate>(
    game: &G,
    limits: Limits,
    stop: &mut dyn FnMut() -> bool,
    memory: &mut Option<Table>,
) -> Thought {
    think_with(game, limits, |_| (), stop, memory)
}

/// `adjust` may change how positions are judged.
pub fn think_with<G: Evaluate>(
    game: &G,
    limits: Limits,
    adjust: impl FnOnce(&mut Settings<G>),
    stop: &mut dyn FnMut() -> bool,
    memory: &mut Option<Table>,
) -> Thought {
    let table = memory.get_or_insert_with(|| Table::new(OPEN_SEARCH_BITS));
    let mut settings = Settings::new(limits);
    adjust(&mut settings);
    let mut stop = |at| at == Checkpoint::Node && stop();
    thought::<G>(search_with(game, &settings, table, &mut stop))
}
