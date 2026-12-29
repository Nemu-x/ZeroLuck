//! Browser bindings. Games are chosen by id, so JavaScript sees one API.

use ai_core::{Evaluate, Level, Limits, Report, Table, search, search_with};
use game_core::{Game, Outcome, Player};
use morris::Morris;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = performance)]
    fn now() -> f64;
}

/// What a board needs to draw a state. The byte layout belongs to each game.
trait View {
    fn view(&self) -> Vec<u8>;
}

impl View for Morris {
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
}

trait Session {
    fn player(&self) -> u8;
    fn legal(&self) -> Vec<u32>;
    fn apply(&mut self, code: u32) -> bool;
    fn outcome(&self) -> Outcome;
    fn notation(&self, code: u32) -> Option<String>;
    fn bytes(&self) -> Vec<u8>;
    fn hash(&self) -> u64;
    fn view(&self) -> Vec<u8>;
    fn think(&self, limits: Limits, ms: f64, table: &mut Table) -> SearchResult;
    fn play(&self, level: Level, time_scale: f64, table: &mut Table) -> SearchResult;
}

impl<G: Evaluate + View> Session for G {
    fn player(&self) -> u8 {
        self.current_player() as u8
    }
    fn legal(&self) -> Vec<u32> {
        let mut moves = Vec::new();
        self.legal_moves(&mut moves);
        moves.into_iter().map(G::encode_move).collect()
    }
    fn apply(&mut self, code: u32) -> bool {
        G::decode_move(code).is_some_and(|mv| Game::apply(self, mv).is_ok())
    }
    fn outcome(&self) -> Outcome {
        Game::outcome(self)
    }
    fn notation(&self, code: u32) -> Option<String> {
        G::decode_move(code).map(G::notation)
    }
    fn bytes(&self) -> Vec<u8> {
        self.serialize()
    }
    fn hash(&self) -> u64 {
        self.state_hash()
    }
    fn view(&self) -> Vec<u8> {
        View::view(self)
    }
    fn think(&self, limits: Limits, ms: f64, table: &mut Table) -> SearchResult {
        let end = now() + ms;
        let r = search(self, limits, table, &mut || now() >= end);
        result::<G>(r)
    }
    fn play(&self, level: Level, time_scale: f64, table: &mut Table) -> SearchResult {
        let profile = level.profile();
        let budget = profile.budget.scaled(time_scale);
        let start = now();
        let mut stop = |at| budget.expired(at, now() - start);
        result::<G>(search_with(self, &profile.settings(), table, &mut stop))
    }
}

fn result<G: Game>(r: Report<G::Move>) -> SearchResult {
    SearchResult {
        best: r.best.map(G::encode_move),
        score: r.score,
        depth: r.depth,
        nodes: r.nodes as f64,
        pv: r.pv.into_iter().map(G::encode_move).collect(),
    }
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

#[wasm_bindgen]
impl SearchResult {
    #[wasm_bindgen(getter)]
    pub fn pv(&self) -> Vec<u32> {
        self.pv.clone()
    }
}

#[wasm_bindgen]
pub struct Engine {
    session: Box<dyn Session>,
    table: Option<Table>,
}

#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new(game: &str, variant: &str) -> Result<Engine, JsError> {
        let session: Box<dyn Session> = match (game, variant) {
            ("morris", "standard") => Box::new(Morris::new(morris::Config { flying: true })),
            ("morris", "no-flying") => Box::new(Morris::new(morris::Config { flying: false })),
            _ => return Err(JsError::new("unknown game or variant")),
        };
        Ok(Self {
            session,
            table: None,
        })
    }

    #[wasm_bindgen(js_name = fromBytes)]
    pub fn from_bytes(game: &str, bytes: &[u8]) -> Result<Engine, JsError> {
        let session: Box<dyn Session> = match game {
            "morris" => {
                Box::new(Morris::deserialize(bytes).map_err(|_| JsError::new("invalid state"))?)
            }
            _ => return Err(JsError::new("unknown game")),
        };
        Ok(Self {
            session,
            table: None,
        })
    }

    #[wasm_bindgen(getter)]
    pub fn player(&self) -> u8 {
        self.session.player()
    }

    #[wasm_bindgen(js_name = legalMoves)]
    pub fn legal_moves(&self) -> Vec<u32> {
        self.session.legal()
    }

    /// Returns false, leaving the state untouched, if the move is not legal.
    pub fn apply(&mut self, code: u32) -> bool {
        self.session.apply(code)
    }

    /// `ongoing`, `win:<player>:<reason>` or `draw:<reason>`.
    #[wasm_bindgen(getter)]
    pub fn outcome(&self) -> String {
        match self.session.outcome() {
            Outcome::Ongoing => "ongoing".into(),
            Outcome::Win(p, why) => format!("win:{}:{why}", p as u8),
            Outcome::Draw(why) => format!("draw:{why}"),
        }
    }

    pub fn notation(&self, code: u32) -> Option<String> {
        self.session.notation(code)
    }

    pub fn serialize(&self) -> Vec<u8> {
        self.session.bytes()
    }

    #[wasm_bindgen(js_name = stateHash)]
    pub fn state_hash(&self) -> String {
        format!("{:016x}", self.session.hash())
    }

    pub fn view(&self) -> Vec<u8> {
        self.session.view()
    }

    /// Blocks its thread: call it from a Web Worker.
    pub fn search(&mut self, max_depth: u8, max_nodes: f64, ms: f64) -> SearchResult {
        let table = self.table.get_or_insert_with(|| Table::new(18));
        self.session.think(
            Limits {
                max_depth,
                max_nodes: max_nodes as u64,
            },
            ms,
            table,
        )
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
        let bits = level.profile().table_bits;
        if self.table.as_ref().is_none_or(|t| t.bits() < bits) {
            self.table = Some(Table::new(bits));
        }
        let table = self.table.get_or_insert_with(|| Table::new(bits));
        Ok(self.session.play(level, time_scale.unwrap_or(1.0), table))
    }
}
