use crate::{Analysis, Clock, Playable, Thought, alpha_beta};
use ai_core::{Level, Limits, Profile, Slip, Table};
use game_core::{Game, Player};
use raumschach::Raumschach;

/// The shared weak ones overlook that a
/// piece can be taken back, which loses here even to somebody who just looks one
/// answer ahead. Both therefore play captures out, and slip instead.
fn profile(level: Level) -> Profile {
    let mut p = level.profile();
    let slip = |percent, margin| Some(Slip { percent, margin });
    match level {
        Level::Beginner => {
            p.quiescence = true;
            p.slip = slip(50, 100);
        }
        Level::Casual => {
            p.limits.max_depth = 1;
            p.quiescence = true;
            p.slip = slip(30, 60);
        }
        // Ended by its depth and not by the clock, so that Master stays ahead.
        Level::Expert => p.limits.max_depth = 6,
        _ => (),
    }
    p
}

impl Playable for Raumschach {
    const VARIANTS: &'static [(&'static str, ())] = &[("maack", ())];
    type Memory = Table;
    const ANALYSIS: Analysis = Analysis {
        scale: 130.0,
        ..Analysis::USUAL
    };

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
