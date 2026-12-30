use crate::{Analysis, Clock, Playable, Thought};
use ai_core::{Budget, Level};
use game_core::{Game, Player, mix};
use hex::{Config, Hex, Limits, Move, search};

/// Playouts of a level and its hard time limit in milliseconds.
fn limits(level: Level) -> (u64, f64) {
    match level {
        // These two do not search, see [`glance`].
        Level::Beginner | Level::Casual => (0, 0.0),
        Level::Advanced => (100, 1_000.0),
        Level::Expert => (3_000, 2_500.0),
        Level::Master => (150_000, 5_000.0),
    }
}

/// Share of positions, in percent, where a weak level forgets about the other side.
fn overlooks(level: Level) -> Option<u64> {
    match level {
        Level::Beginner => Some(65),
        Level::Casual => Some(0),
        _ => None,
    }
}

/// Counts how many stones each side still needs if the other one passes, and looks
/// no further than its own next stone. In some positions, always the same ones, it
/// only counts its own. Of equally good cells it takes one beside a stone.
fn glance(game: &Hex, overlooks: u64) -> Option<Move> {
    let roll = mix(game.position_key() ^ 0x4e8);
    let careless = roll % 100 < overlooks;
    let me = game.current_player();
    let mut next = game.clone();
    let mut moves = Vec::new();
    game.legal_moves(&mut moves);
    let mut scored: Vec<(i32, Move)> = Vec::new();
    for mv in moves {
        let undo = next.make(mv);
        let (mine, theirs) = (next.need(me), next.need(me.other()));
        next.unmake(undo);
        if mine == 0 {
            return Some(mv);
        }
        // A win that is one stone away is never overlooked.
        let threat = if theirs == 1 { -100 } else { 0 };
        let care = if careless { 0 } else { 2 * theirs };
        let beside = i32::from(touches(game, mv));
        scored.push((threat + care - 2 * mine + beside, mv));
    }
    let best = scored.iter().map(|(score, _)| *score).max()?;
    scored.retain(|(score, _)| *score == best);
    let pick = (roll >> 32) as usize % scored.len();
    Some(scored[pick].1)
}

fn touches(game: &Hex, mv: Move) -> bool {
    let Move::Place { col, row } = mv else {
        return true;
    };
    let near = [(0, 1), (2, 1), (1, 0), (1, 2), (2, 0), (0, 2)];
    near.into_iter().any(|(dc, dr)| {
        let (c, r) = ((col + dc).checked_sub(1), (row + dr).checked_sub(1));
        c.zip(r).is_some_and(|(c, r)| game.stone(c, r).is_some())
    })
}

const fn size(size: u8) -> Config {
    match Config::new(size, true) {
        Some(config) => config,
        None => panic!("a supported size"),
    }
}

/// Equal positions get equal searches, so that a game can be repeated.
fn run(game: &Hex, max_nodes: u64, stop: &mut dyn FnMut() -> bool) -> Thought {
    let seed = game.position_key();
    let r = search(game, Limits { max_nodes, seed }, stop);
    Thought {
        best: r.best.map(Hex::encode_move),
        score: r.score,
        depth: r.depth,
        nodes: r.nodes,
        pv: r.pv.into_iter().map(Hex::encode_move).collect(),
    }
}

impl Playable for Hex {
    const VARIANTS: &'static [(&'static str, Config)] = &[
        ("7x7", size(7)),
        ("9x9", size(9)),
        ("11x11", size(11)),
        ("13x13", size(13)),
    ];
    /// Every move is searched from scratch.
    type Memory = ();
    /// Playouts, not positions.
    const ANALYSIS: Analysis = Analysis {
        limits: ai_core::Limits {
            max_depth: 0,
            max_nodes: 10_000,
        },
        scale: 500.0,
    };

    /// See [`Hex::board_view`].
    fn view(&self) -> Vec<u8> {
        self.board_view()
    }

    fn play(&self, level: Level, clock: &Clock, _: &mut Option<()>) -> Thought {
        if let Some(overlooks) = overlooks(level).filter(|_| self.stones(Player::First) > 0) {
            let best = glance(self, overlooks).map(Hex::encode_move);
            return Thought {
                best,
                nodes: 1,
                pv: best.into_iter().collect(),
                ..Thought::default()
            };
        }
        let (playouts, hard) = limits(level);
        let budget = Budget { soft: hard, hard }.scaled(clock.scale);
        run(self, playouts, &mut || (clock.elapsed)() >= budget.hard)
    }

    fn think(
        &self,
        limits: ai_core::Limits,
        stop: &mut dyn FnMut() -> bool,
        _: &mut Option<()>,
    ) -> Thought {
        run(self, limits.max_nodes, stop)
    }
}
