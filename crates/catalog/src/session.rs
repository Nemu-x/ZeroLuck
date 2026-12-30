//! Hides the type of a game, so that front ends can choose one by its id.

use crate::{Analysis, Clock, Playable, Thought};
use ai_core::{Level, Limits, PROVEN};
use game_core::{Outcome, Player};
use std::marker::PhantomData;

/// A game that can be started.
pub trait Entry: Sync {
    fn id(&self) -> &'static str;
    fn ruleset_version(&self) -> &'static str;
    /// In the order players see them.
    fn variants(&self) -> Vec<&'static str>;
    fn analysis(&self) -> Analysis;
    fn start(&self, variant: &str) -> Option<Box<dyn Session>>;
    /// `None` if the bytes are not a state of this game.
    fn load(&self, bytes: &[u8]) -> Option<Box<dyn Session>>;
}

/// What an analysis says about a position.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Judgement {
    /// `None` only if the game is over.
    pub best: Option<u32>,
    /// The share of the points the first player can expect among equals. Exactly 0
    /// or 1 if and only if the result is proven.
    pub share: f64,
}

/// One game in progress, with moves as codes.
pub trait Session {
    fn player(&self) -> Player;
    fn legal(&self) -> Vec<u32>;
    /// Returns false, changing nothing, if the move is not legal.
    fn apply(&mut self, code: u32) -> bool;
    fn outcome(&self) -> Outcome;
    fn notation(&self, code: u32) -> Option<String>;
    fn bytes(&self) -> Vec<u8>;
    fn hash(&self) -> u64;
    fn view(&self) -> Vec<u8>;
    fn play(&mut self, level: Level, clock: &Clock) -> Thought;
    fn think(&mut self, limits: Limits, stop: &mut dyn FnMut() -> bool) -> Thought;
    /// Judges the position reached by `moves` from the present one, which stays as
    /// it is. `None` if one of them is illegal. What was learned about one position
    /// helps with the next, so a game is best judged from its end backwards.
    fn judge(&mut self, moves: &[u32]) -> Option<Judgement>;
}

pub(crate) struct Of<G>(PhantomData<fn() -> G>);

impl<G> Of<G> {
    pub const NEW: Self = Self(PhantomData);
}

struct Running<G: Playable> {
    game: G,
    memory: Option<G::Memory>,
}

fn boxed<G: Playable>(game: G) -> Box<dyn Session> {
    Box::new(Running { game, memory: None })
}

impl<G: Playable> Entry for Of<G> {
    fn id(&self) -> &'static str {
        G::ID
    }
    fn ruleset_version(&self) -> &'static str {
        G::RULESET_VERSION
    }
    fn variants(&self) -> Vec<&'static str> {
        G::VARIANTS.iter().map(|(name, _)| *name).collect()
    }
    fn analysis(&self) -> Analysis {
        G::ANALYSIS
    }
    fn start(&self, variant: &str) -> Option<Box<dyn Session>> {
        let (_, config) = G::VARIANTS.iter().find(|(name, _)| *name == variant)?;
        Some(boxed(G::new(config.clone())))
    }
    fn load(&self, bytes: &[u8]) -> Option<Box<dyn Session>> {
        G::deserialize(bytes).ok().map(boxed)
    }
}

impl<G: Playable> Session for Running<G> {
    fn player(&self) -> Player {
        self.game.current_player()
    }
    fn legal(&self) -> Vec<u32> {
        let mut moves = Vec::new();
        self.game.legal_moves(&mut moves);
        moves.into_iter().map(G::encode_move).collect()
    }
    fn apply(&mut self, code: u32) -> bool {
        G::decode_move(code).is_some_and(|mv| self.game.apply(mv).is_ok())
    }
    fn outcome(&self) -> Outcome {
        self.game.outcome()
    }
    fn notation(&self, code: u32) -> Option<String> {
        G::decode_move(code).map(G::notation)
    }
    fn bytes(&self) -> Vec<u8> {
        self.game.serialize()
    }
    fn hash(&self) -> u64 {
        self.game.state_hash()
    }
    fn view(&self) -> Vec<u8> {
        self.game.view()
    }
    fn play(&mut self, level: Level, clock: &Clock) -> Thought {
        self.game.play(level, clock, &mut self.memory)
    }
    fn think(&mut self, limits: Limits, stop: &mut dyn FnMut() -> bool) -> Thought {
        self.game.think(limits, stop, &mut self.memory)
    }
    fn judge(&mut self, moves: &[u32]) -> Option<Judgement> {
        let mut game = self.game.clone();
        for code in moves {
            game.apply(G::decode_move(*code)?).ok()?;
        }
        let first = game.current_player() == Player::First;
        let (best, share) = match game.outcome() {
            Outcome::Win(p, _) => return Some(judged(None, f64::from(p == Player::First))),
            Outcome::Draw(_) => return Some(judged(None, 0.5)),
            Outcome::Ongoing => {
                let t = game.think(G::ANALYSIS.limits, &mut || false, &mut self.memory);
                (t.best, share(t.score, G::ANALYSIS.scale))
            }
        };
        Some(judged(best, if first { share } else { 1.0 - share }))
    }
}

fn judged(best: Option<u32>, share: f64) -> Judgement {
    Judgement { best, share }
}

/// Certainty is reserved for proofs.
fn share(score: i32, scale: f64) -> f64 {
    if score.abs() > PROVEN {
        return f64::from(score > 0);
    }
    (1.0 / (1.0 + (-f64::from(score) / scale).exp())).clamp(0.001, 0.999)
}
