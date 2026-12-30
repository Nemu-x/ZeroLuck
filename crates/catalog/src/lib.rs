//! Every game as the front ends see it: its variants, what a board needs to draw
//! a position, and how the computer plays each level.
//!
//! The rules crates know nothing about this. To add a game, implement
//! [`Playable`] in a file of its own and add one line to [`GAMES`].

mod alpha_beta;
mod bagh_chal;
mod fanorona;
mod gomoku;
mod hex;
mod morris;
mod raumschach;
mod session;
mod tafl;

pub use ai_core::{Level, Limits};
pub use session::{Entry, Judgement, Session};

use game_core::Game;
use session::Of;

/// Every game there is.
pub static GAMES: &[&dyn Entry] = &[
    &Of::<::morris::Morris>::NEW,
    &Of::<::morris::TwelveMorris>::NEW,
    &Of::<::bagh_chal::BaghChal>::NEW,
    &Of::<::gomoku::Gomoku>::NEW,
    &Of::<::hex::Hex>::NEW,
    &Of::<::fanorona::Fanorona>::NEW,
    &Of::<::tafl::Tafl>::NEW,
    &Of::<::raumschach::Raumschach>::NEW,
];

pub fn find(game: &str) -> Option<&'static dyn Entry> {
    GAMES.iter().copied().find(|g| g.id() == game)
}

/// What a game needs, besides its rules, to be played.
pub trait Playable: Game + 'static {
    /// Rule variants by name, in the order players see them.
    const VARIANTS: &'static [(&'static str, Self::Config)];

    /// How finished games of this game are analysed. Measure `scale` with
    /// `ai-lab <id> calibrate`, and choose limits that take a phone about a second.
    const ANALYSIS: Analysis = Analysis::USUAL;

    /// What the computer remembers from one move to the next, usually a table.
    type Memory: 'static;

    /// What a board needs to draw the position. Each game has its own layout,
    /// which its TypeScript side reads back.
    fn view(&self) -> Vec<u8>;

    /// Chooses an action the way a named level plays. Every game maps the level
    /// names to settings of its own and may bring its own search.
    fn play(&self, level: Level, clock: &Clock, memory: &mut Option<Self::Memory>) -> Thought;

    /// A search with explicit limits, for tests, tutorials and measurements.
    fn think(
        &self,
        limits: Limits,
        stop: &mut dyn FnMut() -> bool,
        memory: &mut Option<Self::Memory>,
    ) -> Thought;
}

/// Limits without a clock, so that every device comes to the same analysis.
#[derive(Clone, Copy, Debug)]
pub struct Analysis {
    pub limits: Limits,
    /// Puts the scores of [`Thought`] on a scale all games share: between two equal
    /// players, the one with a score of `scale` gets about 73% of the points.
    pub scale: f64,
}

impl Analysis {
    /// Fits the shared search and evaluations that count a piece as about 100.
    pub const USUAL: Self = Self {
        limits: Limits {
            max_depth: 40,
            max_nodes: 300_000,
        },
        scale: 200.0,
    };
}

/// Time, which only the front end can read. A clock that always says 0 leaves
/// nothing but the reproducible limits.
pub struct Clock<'a> {
    /// Milliseconds since the search began.
    pub elapsed: &'a dyn Fn() -> f64,
    /// Multiplies the thinking time of a level.
    pub scale: f64,
}

/// The answer of a search, with moves as codes.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Thought {
    /// `None` only if the game is over.
    pub best: Option<u32>,
    /// For the player on move, in units of the game's own evaluation. Only a proven
    /// result may be beyond `ai_core::PROVEN`.
    pub score: i32,
    pub depth: u8,
    pub nodes: u64,
    pub pv: Vec<u32>,
}
