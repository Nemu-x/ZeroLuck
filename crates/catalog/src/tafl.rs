use crate::{Clock, Playable, Thought, alpha_beta};
use ai_core::{Level, Limits, Table};
use tafl::{Tafl, board::SQUARES};

impl Playable for Tafl {
    const VARIANTS: &'static [(&'static str, ())] = &[("copenhagen", ())];
    type Memory = Table;

    /// 121 squares from a1: 0 empty, 1 attacker, 2 defender, 3 king.
    fn view(&self) -> Vec<u8> {
        (0..SQUARES as u8)
            .map(|s| self.piece_at(s).map_or(0, |p| p as u8))
            .collect()
    }

    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Table>) -> Thought {
        alpha_beta::play(self, &level.profile(), |_| (), clock, memory)
    }

    fn think(
        &self,
        limits: Limits,
        stop: &mut dyn FnMut() -> bool,
        memory: &mut Option<Table>,
    ) -> Thought {
        alpha_beta::think(self, limits, stop, memory)
    }
}
