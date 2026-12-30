//! Browser bindings. Games are chosen by id, so JavaScript sees one API. What
//! each game brings is defined in the `catalog` crate.

use catalog::{Clock, GAMES, Level, Limits, Session, Thought, find};
use game_core::Outcome;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = performance)]
    fn now() -> f64;
}

fn known(game: &str) -> Result<&'static dyn catalog::Entry, JsError> {
    find(game).ok_or_else(|| JsError::new("unknown game"))
}

/// Ids of all games.
#[wasm_bindgen(js_name = gameIds)]
pub fn game_ids() -> Vec<String> {
    GAMES.iter().map(|g| g.id().to_owned()).collect()
}

#[wasm_bindgen(js_name = rulesetVersion)]
pub fn ruleset_version(game: &str) -> Result<String, JsError> {
    Ok(known(game)?.ruleset_version().to_owned())
}

/// Rule variants of a game, in the order players see them.
#[wasm_bindgen(js_name = gameVariants)]
pub fn game_variants(game: &str) -> Result<Vec<String>, JsError> {
    let names = known(game)?.variants();
    Ok(names.into_iter().map(str::to_owned).collect())
}

/// Names accepted by [`Engine::search_level`], weakest first.
#[wasm_bindgen(js_name = aiLevels)]
pub fn ai_levels() -> Vec<String> {
    Level::ALL.map(|l| l.name().to_owned()).to_vec()
}

#[wasm_bindgen]
pub struct SearchResult {
    #[wasm_bindgen(readonly)]
    pub best: Option<u32>,
    #[wasm_bindgen(readonly)]
    pub score: i32,
    #[wasm_bindgen(readonly)]
    pub depth: u8,
    #[wasm_bindgen(readonly)]
    pub nodes: f64,
    pv: Vec<u32>,
}

impl From<Thought> for SearchResult {
    fn from(t: Thought) -> Self {
        Self {
            best: t.best,
            score: t.score,
            depth: t.depth,
            nodes: t.nodes as f64,
            pv: t.pv,
        }
    }
}

#[wasm_bindgen]
impl SearchResult {
    #[wasm_bindgen(getter)]
    pub fn pv(&self) -> Vec<u32> {
        self.pv.clone()
    }
}

#[wasm_bindgen]
pub struct Engine(Box<dyn Session>);

#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new(game: &str, variant: &str) -> Result<Engine, JsError> {
        let session = known(game)?.start(variant);
        session
            .map(Self)
            .ok_or_else(|| JsError::new("unknown variant"))
    }

    #[wasm_bindgen(js_name = fromBytes)]
    pub fn from_bytes(game: &str, bytes: &[u8]) -> Result<Engine, JsError> {
        let session = known(game)?.load(bytes);
        session
            .map(Self)
            .ok_or_else(|| JsError::new("invalid state"))
    }

    #[wasm_bindgen(getter)]
    pub fn player(&self) -> u8 {
        self.0.player() as u8
    }

    #[wasm_bindgen(js_name = legalMoves)]
    pub fn legal_moves(&self) -> Vec<u32> {
        self.0.legal()
    }

    /// Returns false, leaving the state untouched, if the move is not legal.
    pub fn apply(&mut self, code: u32) -> bool {
        self.0.apply(code)
    }

    /// `ongoing`, `win:<player>:<reason>` or `draw:<reason>`.
    #[wasm_bindgen(getter)]
    pub fn outcome(&self) -> String {
        match self.0.outcome() {
            Outcome::Ongoing => "ongoing".into(),
            Outcome::Win(p, why) => format!("win:{}:{why}", p as u8),
            Outcome::Draw(why) => format!("draw:{why}"),
        }
    }

    pub fn notation(&self, code: u32) -> Option<String> {
        self.0.notation(code)
    }

    pub fn serialize(&self) -> Vec<u8> {
        self.0.bytes()
    }

    #[wasm_bindgen(js_name = stateHash)]
    pub fn state_hash(&self) -> String {
        format!("{:016x}", self.0.hash())
    }

    /// What a board needs to draw the position, in the game's own layout.
    pub fn view(&self) -> Vec<u8> {
        self.0.view()
    }

    /// Blocks its thread: call it from a Web Worker.
    pub fn search(&mut self, max_depth: u8, max_nodes: f64, ms: f64) -> SearchResult {
        let end = now() + ms;
        let limits = Limits {
            max_depth,
            max_nodes: max_nodes as u64,
        };
        self.0.think(limits, &mut || now() >= end).into()
    }

    /// Chooses an action the way a named level plays. `timeScale` multiplies the
    /// thinking time: 1 if omitted, less to save battery (0.01 to 4).
    /// Blocks its thread: call it from a Web Worker.
    #[wasm_bindgen(js_name = searchLevel)]
    pub fn search_level(
        &mut self,
        level: &str,
        time_scale: Option<f64>,
    ) -> Result<SearchResult, JsError> {
        let level = Level::from_name(level).ok_or_else(|| JsError::new("unknown level"))?;
        let start = now();
        let clock = Clock {
            elapsed: &|| now() - start,
            scale: time_scale.unwrap_or(1.0),
        };
        Ok(self.0.play(level, &clock).into())
    }
}
