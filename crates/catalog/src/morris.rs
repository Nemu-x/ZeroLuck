use crate::{Clock, Playable, Thought, alpha_beta};
use ai_core::{Level, Limits, Table};
use game_core::Player;
use morris::{Config, MorrisGame, Variant};

/// Nine and Twelve Men's Morris play by the same levels and look alike to a board.
impl<V: Variant> Playable for MorrisGame<V> {
    const VARIANTS: &'static [(&'static str, Config)] = &[
        ("standard", Config { flying: true }),
        ("no-flying", Config { flying: false }),
    ];
    type Memory = Table;

    /// 24 points (0 empty, 1 first, 2 second), both reserves, capture flag.
    fn view(&self) -> Vec<u8> {
        let (a, b) = (self.pieces(Player::First), self.pieces(Player::Second));
        let mut v: Vec<u8> = (0..24)
            .map(|i| (a >> i & 1 | (b >> i & 1) << 1) as u8)
            .collect();
        v.extend([self.reserve(Player::First), self.reserve(Player::Second)]);
        v.push(u8::from(self.capturing()));
        v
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
