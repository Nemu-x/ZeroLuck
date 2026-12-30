use crate::{Analysis, Clock, Playable, Thought, alpha_beta};
use ai_core::{Evaluate, Level, Limits, Profile, Slip, Table};
use game_core::{Game, Player};
use tafl::{Tafl, board::SQUARES};

/// The evaluation sees the king's side ahead from the first move on, but between equal
/// levels the attackers win more games than that. Fitted to 200 games of Advanced.
const TILT: i32 = 490;

/// With the shared settings the weak levels let the king get away nearly always.
/// They therefore get stronger ones for the attack than for the defence.
fn profile(level: Level, side: Player) -> Profile {
    let mut p = level.profile();
    let slip = |percent, margin| Some(Slip { percent, margin });
    match (level, side) {
        (Level::Beginner, Player::First) => {
            p.limits = Limits {
                max_depth: 2,
                max_nodes: 30_000,
            };
            p.simple = false;
            p.quiescence = true;
            p.slip = slip(25, 40);
        }
        (Level::Beginner, Player::Second) => p.slip = slip(80, 200),
        (Level::Casual, Player::Second) => {
            p.quiescence = true;
            p.slip = slip(15, 30);
        }
        (Level::Casual, Player::First) => {
            p.limits.max_depth = 3;
            p.limits.max_nodes = 60_000;
            p.quiescence = true;
            p.slip = slip(10, 30);
        }
        // With the time it has elsewhere it plays as well as Master: beyond a few hundred
        // thousand positions the side decides the game more often than the level does.
        (Level::Expert, _) => p.limits.max_nodes = 400_000,
        _ => (),
    }
    p
}

impl Playable for Tafl {
    const VARIANTS: &'static [(&'static str, ())] = &[("copenhagen", ())];
    type Memory = Table;
    const ANALYSIS: Analysis = Analysis::USUAL;

    /// 121 squares from a1: 0 empty, 1 attacker, 2 defender, 3 king.
    fn view(&self) -> Vec<u8> {
        (0..SQUARES as u8)
            .map(|s| self.piece_at(s).map_or(0, |p| p as u8))
            .collect()
    }

    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Table>) -> Thought {
        let profile = profile(level, self.current_player());
        alpha_beta::play(self, &profile, |_| (), clock, memory)
    }

    fn think(
        &self,
        limits: Limits,
        stop: &mut dyn FnMut() -> bool,
        memory: &mut Option<Table>,
    ) -> Thought {
        // Each side has weights of its own to play by. Judging a game with them would
        // change the opinion with every move.
        let neutral = |s: &mut ai_core::Settings<Self>| {
            s.evaluate = |game, _| match game.current_player() {
                Player::First => game.evaluate() + TILT,
                Player::Second => game.evaluate() - TILT,
            };
            s.salt = 0x6e_6575_7472;
        };
        alpha_beta::think_with(self, limits, neutral, stop, memory)
    }
}
