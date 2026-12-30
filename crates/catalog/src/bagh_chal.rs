use crate::{Analysis, Clock, Playable, Thought, alpha_beta};
use ai_core::{Budget, Level, Limits, MAX_DEPTH, Profile, Slip, Table};
use bagh_chal::{BaghChal, POINTS};
use game_core::{Game, Player};

/// How each level plays. A captured goat is worth 100 to 190 points.
fn profile(level: Level, side: Player) -> Profile {
    let slip = |percent, margin| Some(Slip { percent, margin });
    let (depth, nodes, soft, hard, slip, table_bits) = match level {
        // A goat is lost to the reply, a capture is made at once.
        Level::Beginner => {
            let depth = if side == Player::First { 2 } else { 1 };
            (depth, 5_000, 30.0, 100.0, slip(45, 110), 14)
        }
        Level::Casual => (2, 30_000, 150.0, 400.0, slip(20, 40), 16),
        Level::Advanced => (4, 200_000, 500.0, 1_200.0, None, 18),
        Level::Expert => (6, 2_000_000, 1_500.0, 3_000.0, None, 20),
        Level::Master => (MAX_DEPTH, 20_000_000, 3_000.0, 8_000.0, None, 21),
    };
    Profile {
        limits: Limits {
            max_depth: depth,
            max_nodes: nodes,
        },
        budget: Budget { soft, hard },
        simple: false,
        quiescence: false,
        slip,
        table_bits,
    }
}

/// All a beginner looks at: goats lost and tigers shut in.
fn evaluate_simple(game: &BaghChal) -> i32 {
    let trapped = game.trapped_tigers().count_ones() as i32;
    let goats = trapped * 30 - i32::from(game.captured()) * 100;
    match game.current_player() {
        Player::First => goats,
        Player::Second => -goats,
    }
}

impl Playable for BaghChal {
    const VARIANTS: &'static [(&'static str, ())] = &[("standard", ())];
    type Memory = Table;
    const ANALYSIS: Analysis = Analysis {
        scale: 270.0,
        ..Analysis::USUAL
    };

    /// 25 points (0 empty, 1 goat, 2 tiger), goats in hand, goats captured, then
    /// the points of the tigers that cannot move.
    fn view(&self) -> Vec<u8> {
        let (tigers, goats) = (self.tigers(), self.goats());
        let mut v: Vec<u8> = (0..POINTS)
            .map(|p| (goats >> p & 1 | (tigers >> p & 1) << 1) as u8)
            .collect();
        v.extend([self.reserve(), self.captured()]);
        let trapped = self.trapped_tigers();
        v.extend((0..POINTS as u8).filter(|p| trapped >> p & 1 == 1));
        v
    }

    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Table>) -> Thought {
        let simple = level == Level::Beginner;
        let adjust = |s: &mut ai_core::Settings<Self>| {
            if simple {
                s.evaluate = |g, _| evaluate_simple(g);
                s.salt = 0x51_4d50_4c45;
            }
        };
        alpha_beta::play(
            self,
            &profile(level, self.current_player()),
            adjust,
            clock,
            memory,
        )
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
