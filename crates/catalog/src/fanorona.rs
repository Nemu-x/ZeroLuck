use crate::{Analysis, Clock, Playable, Thought, alpha_beta};
use ai_core::{Budget, Level, Limits, MAX_DEPTH, Profile, Slip, Table};
use fanorona::{Fanorona, POINTS};
use game_core::{Game, Player, mix};

/// How each level plays. A man is worth about 100 points.
fn profile(level: Level) -> Profile {
    let slip = |percent, margin| Some(Slip { percent, margin });
    let (depth, nodes, soft, hard, slip, table_bits) = match level {
        Level::Beginner => (1, 2_000, 30.0, 100.0, slip(50, 200), 14),
        Level::Casual => (2, 5_000, 150.0, 400.0, None, 14),
        Level::Advanced => (1, 20_000, 500.0, 1_200.0, None, 16),
        Level::Expert => (4, 200_000, 1_500.0, 3_000.0, None, 18),
        Level::Master => (MAX_DEPTH, 5_000_000, 3_000.0, 6_000.0, None, 20),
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

/// Share of positions, in percent, where a casual player forgets that the other side
/// will answer. Always the same positions, so that a game can be repeated.
const FORGETS: u64 = 40;

/// All the two weakest levels count: the men on the board.
fn evaluate_simple(game: &Fanorona) -> i32 {
    let count = |p| game.pieces(p).count_ones() as i32;
    let me = game.current_player();
    (count(me) - count(me.other())) * 100
}

impl Playable for Fanorona {
    const VARIANTS: &'static [(&'static str, ())] = &[("standard", ())];
    type Memory = Table;
    /// Long capture turns make a position here cost ten times as much as elsewhere.
    const ANALYSIS: Analysis = Analysis {
        limits: Limits {
            max_depth: 40,
            max_nodes: 50_000,
        },
        scale: 500.0,
    };

    /// 45 points (0 empty, 1 first, 2 second), then the points the moving piece has
    /// used in this turn, its own first. Nothing follows between turns.
    fn view(&self) -> Vec<u8> {
        let (a, b) = (self.pieces(Player::First), self.pieces(Player::Second));
        let mut v: Vec<u8> = (0..POINTS)
            .map(|p| (a >> p & 1 | (b >> p & 1) << 1) as u8)
            .collect();
        if let Some(piece) = self.moving_piece() {
            v.push(piece);
            let used = self.visited() & !(1 << piece);
            v.extend((0..POINTS as u8).filter(|p| used >> p & 1 == 1));
        }
        v
    }

    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Table>) -> Thought {
        let simple = matches!(level, Level::Beginner | Level::Casual);
        let mut profile = profile(level);
        if level == Level::Casual && mix(self.position_key() ^ 0xca5) % 100 < FORGETS {
            profile.limits.max_depth = 1;
        }
        let adjust = |s: &mut ai_core::Settings<Self>| {
            if simple {
                s.evaluate = |g, _| evaluate_simple(g);
                s.salt = 0x51_4d50_4c45;
            }
        };
        if self.moving_piece().is_some() {
            // The rest of a turn has few choices, and nobody likes to wait for each.
            profile.budget = profile.budget.scaled(0.3);
        }
        alpha_beta::play(self, &profile, adjust, clock, memory)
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
