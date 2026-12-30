use crate::{Analysis, Clock, Playable, Thought, alpha_beta};
use ai_core::{Level, Limits, Profile, Table};
use game_core::{Game, Player};
use raumschach::Raumschach;

fn profile(level: Level) -> Profile {
    level.profile()
}

impl Playable for Raumschach {
    const VARIANTS: &'static [(&'static str, ())] = &[("maack", ())];
    type Memory = Table;
    const ANALYSIS: Analysis = Analysis::USUAL;

    /// 127 bytes. First the 125 cells, `level * 25 + rank * 5 + file` from Aa1: 0 is
    /// empty, 1-7 are White's pawn, knight, bishop, unicorn, rook, queen and king,
    /// 9-15 the same for Black. Then the side on move, 0 for White and 1 for Black,
    /// and 1 if it is in check, else 0.
    fn view(&self) -> Vec<u8> {
        let mut out = self.cells().to_vec();
        out.push(u8::from(self.current_player() == Player::Second));
        out.push(u8::from(self.checkers() != 0));
        out
    }

    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Table>) -> Thought {
        alpha_beta::play(self, &profile(level), |_| (), clock, memory)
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
