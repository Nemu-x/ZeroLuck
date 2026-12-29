//! Deterministic alpha-beta search shared by the game engines.
//!
//! Time is never read here: callers inject a `stop` callback, so a search
//! limited only by depth and nodes is fully reproducible.

use game_core::{Game, Outcome};

pub const MATE: i32 = 1_000_000;
const INF: i32 = MATE + 1;
const MAX_PLY: usize = 128;
const HISTORY_SIZE: usize = 1 << 13;

pub trait Evaluate: Game {
    /// Static score from the point of view of the player on move.
    fn evaluate(&self) -> i32;
}

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub max_depth: u8,
    pub max_nodes: u64,
}

#[derive(Clone, Debug)]
pub struct Report<M> {
    pub best: Option<M>,
    pub score: i32,
    /// Deepest fully completed iteration, in turns.
    pub depth: u8,
    pub nodes: u64,
    pub tt_hits: u64,
    pub pv: Vec<M>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Bound {
    Empty,
    Exact,
    Lower,
    Upper,
}

#[derive(Clone, Copy)]
struct Entry {
    key: u64,
    score: i32,
    mv: u32,
    depth: u8,
    bound: Bound,
}

pub struct Table {
    entries: Vec<Entry>,
}

impl Table {
    /// Allocates `2^bits` entries.
    pub fn new(bits: u32) -> Self {
        let empty = Entry {
            key: 0,
            score: 0,
            mv: 0,
            depth: 0,
            bound: Bound::Empty,
        };
        Self {
            entries: vec![empty; 1 << bits],
        }
    }
    fn slot(&self, key: u64) -> usize {
        key as usize & (self.entries.len() - 1)
    }
    fn get(&self, key: u64) -> Option<Entry> {
        let e = self.entries[self.slot(key)];
        (e.bound != Bound::Empty && e.key == key).then_some(e)
    }
    fn put(&mut self, e: Entry) {
        let i = self.slot(e.key);
        let old = &self.entries[i];
        if old.key != e.key || old.depth <= e.depth || e.bound == Bound::Exact {
            self.entries[i] = e;
        }
    }
}

struct Searcher<'a, G: Evaluate> {
    game: G,
    table: &'a mut Table,
    stop: &'a mut dyn FnMut() -> bool,
    max_nodes: u64,
    nodes: u64,
    tt_hits: u64,
    aborted: bool,
    killers: Vec<[u32; 2]>,
    history: Vec<i32>,
    root: Vec<G::Move>,
}

// Mate scores are stored relative to the node, not to the root.
fn to_table(score: i32, ply: usize) -> i32 {
    if score > MATE - 1000 {
        score + ply as i32
    } else if score < -MATE + 1000 {
        score - ply as i32
    } else {
        score
    }
}
fn from_table(score: i32, ply: usize) -> i32 {
    if score > MATE - 1000 {
        score - ply as i32
    } else if score < -MATE + 1000 {
        score + ply as i32
    } else {
        score
    }
}

impl<G: Evaluate> Searcher<'_, G> {
    fn out_of_budget(&mut self) -> bool {
        if !self.aborted
            && (self.nodes >= self.max_nodes || (self.nodes & 1023 == 0 && (self.stop)()))
        {
            self.aborted = true;
        }
        self.aborted
    }

    fn history_index(&self, code: u32) -> usize {
        (self.game.current_player().index() * HISTORY_SIZE / 2)
            + (code as usize % (HISTORY_SIZE / 2))
    }

    fn order(&self, moves: &mut [G::Move], tt_move: Option<u32>, ply: usize) {
        moves.sort_by_cached_key(|m| {
            let code = G::encode_move(*m);
            let rank = if tt_move == Some(code) {
                i32::MAX
            } else if self.killers[ply].contains(&code) {
                i32::MAX - 1
            } else {
                self.history[self.history_index(code)]
            };
            std::cmp::Reverse(rank)
        });
    }

    fn child(&mut self, mv: G::Move, depth: u8, alpha: i32, beta: i32, ply: usize) -> i32 {
        let side = self.game.current_player();
        let undo = self.game.make(mv);
        // An action that keeps the turn costs no depth, so a turn is never cut in half.
        let score = if self.game.current_player() == side {
            self.node(depth, alpha, beta, ply + 1)
        } else {
            -self.node(depth - 1, -beta, -alpha, ply + 1)
        };
        self.game.unmake(undo);
        score
    }

    fn node(&mut self, depth: u8, mut alpha: i32, beta: i32, ply: usize) -> i32 {
        if self.out_of_budget() {
            return 0;
        }
        self.nodes += 1;
        match self.game.outcome() {
            Outcome::Win(p, _) => {
                let s = MATE - ply as i32;
                return if p == self.game.current_player() {
                    s
                } else {
                    -s
                };
            }
            Outcome::Draw(_) => return 0,
            Outcome::Ongoing => {}
        }
        if self.game.is_repeated() {
            return 0;
        }
        let key = self.game.position_key();
        let entry = self.table.get(key);
        if let Some(e) = entry.filter(|e| e.depth >= depth) {
            let s = from_table(e.score, ply);
            let usable = match e.bound {
                Bound::Exact => true,
                Bound::Lower => s >= beta,
                Bound::Upper => s <= alpha,
                Bound::Empty => false,
            };
            if usable {
                self.tt_hits += 1;
                return s;
            }
        }
        let mut moves = Vec::with_capacity(32);
        self.game.legal_moves(&mut moves);
        if ply + 1 >= MAX_PLY {
            return self.game.evaluate();
        }
        if depth == 0 {
            // Finish a turn in progress before trusting the static score.
            let undo = self.game.make(moves[0]);
            let mid_turn = {
                let after = self.game.current_player();
                self.game.unmake(undo);
                after == self.game.current_player()
            };
            if !mid_turn {
                return self.game.evaluate();
            }
        }
        self.order(&mut moves, entry.map(|e| e.mv), ply);
        let original = alpha;
        let mut best = -INF;
        let mut best_move = 0;
        for mv in moves {
            let score = self.child(mv, depth.max(1), alpha, beta, ply);
            if self.aborted {
                return 0;
            }
            if score > best {
                best = score;
                best_move = G::encode_move(mv);
            }
            alpha = alpha.max(score);
            if alpha >= beta {
                if self.killers[ply][0] != best_move {
                    self.killers[ply] = [best_move, self.killers[ply][0]];
                }
                let i = self.history_index(best_move);
                self.history[i] = (self.history[i] + i32::from(depth).pow(2)).min(1 << 24);
                break;
            }
        }
        let bound = if best <= original {
            Bound::Upper
        } else if best >= beta {
            Bound::Lower
        } else {
            Bound::Exact
        };
        self.table.put(Entry {
            key,
            score: to_table(best, ply),
            mv: best_move,
            depth,
            bound,
        });
        best
    }

    fn iterate(&mut self, depth: u8) -> Option<(G::Move, i32)> {
        let (mut alpha, mut best) = (-INF, None);
        for mv in self.root.clone() {
            let score = self.child(mv, depth, alpha, INF, 0);
            if self.aborted {
                return None;
            }
            if score > alpha {
                alpha = score;
                best = Some((mv, score));
            }
        }
        best
    }

    fn pv(&self, first: G::Move, limit: usize) -> Vec<G::Move> {
        let mut game = self.game.clone();
        let mut line = vec![first];
        game.make(first);
        while line.len() < limit && game.outcome() == Outcome::Ongoing {
            let Some(mv) = self
                .table
                .get(game.position_key())
                .and_then(|e| G::decode_move(e.mv))
            else {
                break;
            };
            if game.apply(mv).is_err() {
                break;
            }
            line.push(mv);
        }
        line
    }
}

/// Iterative deepening. Always returns the last fully completed iteration, or
/// the first legal move if not even one iteration fitted into the budget.
pub fn search<G: Evaluate>(
    game: &G,
    limits: Limits,
    table: &mut Table,
    stop: &mut dyn FnMut() -> bool,
) -> Report<G::Move> {
    let mut root = Vec::new();
    if game.outcome() == Outcome::Ongoing {
        game.legal_moves(&mut root);
    }
    let mut report = Report {
        best: root.first().copied(),
        score: 0,
        depth: 0,
        nodes: 0,
        tt_hits: 0,
        pv: vec![],
    };
    if root.is_empty() {
        return report;
    }
    let mut s = Searcher {
        game: game.clone(),
        table,
        stop,
        max_nodes: limits.max_nodes,
        nodes: 0,
        tt_hits: 0,
        aborted: false,
        killers: vec![[0; 2]; MAX_PLY],
        history: vec![0; HISTORY_SIZE],
        root,
    };
    for depth in 1..=limits.max_depth.max(1) {
        let Some((mv, score)) = s.iterate(depth) else {
            break;
        };
        report.best = Some(mv);
        report.score = score;
        report.depth = depth;
        report.pv = s.pv(mv, usize::from(depth) * 2);
        if let Some(i) = s.root.iter().position(|m| *m == mv) {
            s.root[..=i].rotate_right(1);
        }
        if score.abs() > MATE - 1000 {
            break;
        }
    }
    report.nodes = s.nodes;
    report.tt_hits = s.tt_hits;
    report
}
