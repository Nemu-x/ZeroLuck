//! Deterministic alpha-beta search shared by the game engines.
//!
//! Time is never read here: callers inject a `stop` callback, so a search
//! limited only by depth and nodes is fully reproducible.

mod level;
mod table;

pub use level::{Budget, Level, Profile};
pub use table::Table;

use game_core::{Game, Outcome, mix};
use table::Bound;

pub const MATE: i32 = 1_000_000;
/// Scores beyond this are proven wins or losses, never estimates.
pub const PROVEN: i32 = MATE - 1000;
const INF: i32 = MATE + 1;
const MAX_PLY: usize = 128;
/// Deeper requests are cut to this. Games with a move counter in
/// [`Evaluate::search_key`] rely on it.
pub const MAX_DEPTH: u8 = 40;
const HISTORY_SIZE: usize = 1 << 13;
const HISTORY_MAX: i32 = 1 << 14;

/// What the search needs to know about a game beyond its rules.
pub trait Evaluate: Game {
    /// Static score from the point of view of the player on move. Must stay
    /// well inside `-PROVEN..PROVEN`.
    fn evaluate(&self) -> i32;

    /// A cruder score for the weak levels.
    fn evaluate_simple(&self) -> i32 {
        self.evaluate()
    }

    /// Key for the transposition table. Override it when the value of a position
    /// also depends on something `position_key` leaves out, such as a move counter.
    fn search_key(&self) -> u64 {
        self.position_key()
    }

    /// How promising a move looks before searching it. Only affects speed.
    fn move_hint(&self, _mv: Self::Move) -> i32 {
        0
    }

    /// True for forcing moves that must be resolved before trusting a static
    /// score. Chains of such moves must be finite.
    fn is_noisy(&self, _mv: Self::Move) -> bool {
        false
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub max_depth: u8,
    pub max_nodes: u64,
}

/// Search techniques, switchable so that each one can be measured.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Features {
    /// Order moves by [`Evaluate::move_hint`].
    pub hints: bool,
    /// Principal variation search.
    pub pvs: bool,
    /// Narrow window around the previous score.
    pub aspiration: bool,
    /// Resolve forcing moves at the horizon.
    pub quiescence: bool,
    /// Search late quiet moves less deeply first.
    pub reductions: bool,
    /// Use the finished part of an interrupted iteration.
    pub partial: bool,
}

impl Features {
    pub const ALL: Self = Self {
        hints: true,
        pvs: true,
        aspiration: true,
        quiescence: true,
        reductions: true,
        partial: true,
    };
    pub const NONE: Self = Self {
        hints: false,
        pvs: false,
        aspiration: false,
        quiescence: false,
        reductions: false,
        partial: false,
    };
}

/// Deliberate, reproducible imperfection for the weak levels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Slip {
    /// Share of positions, in percent, where a weaker move is taken.
    pub percent: u8,
    /// Largest loss accepted compared with the best move, in evaluation units.
    pub margin: i32,
}

pub struct Settings<G> {
    pub limits: Limits,
    pub features: Features,
    pub evaluate: fn(&G) -> i32,
    /// Keeps scores of different evaluations apart in a shared table.
    pub salt: u64,
    pub slip: Option<Slip>,
    /// Answer at once when only one move is legal, without a meaningful score.
    pub skip_forced: bool,
}

impl<G: Evaluate> Settings<G> {
    pub fn new(limits: Limits) -> Self {
        Self {
            limits,
            features: Features::ALL,
            evaluate: G::evaluate,
            salt: 0,
            slip: None,
            skip_forced: false,
        }
    }
}

/// When the search asks whether to stop.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Checkpoint {
    /// In the middle of an iteration.
    Node,
    /// Before starting a deeper iteration.
    Iteration,
}

#[derive(Clone, Debug)]
pub struct Report<M> {
    pub best: Option<M>,
    pub score: i32,
    /// Deepest fully completed iteration, in turns.
    pub depth: u8,
    pub nodes: u64,
    pub tt_probes: u64,
    /// Probes that ended the search of a node.
    pub tt_hits: u64,
    /// True if the `stop` callback, not depth or nodes, ended the search.
    pub stopped: bool,
    pub pv: Vec<M>,
}

struct Searcher<'a, G: Evaluate> {
    game: G,
    set: &'a Settings<G>,
    table: &'a mut Table,
    stop: &'a mut dyn FnMut(Checkpoint) -> bool,
    /// The first iteration ignores the clock, so there is always a searched move.
    may_stop: bool,
    stopped: bool,
    aborted: bool,
    max_nodes: u64,
    nodes: u64,
    tt_probes: u64,
    tt_hits: u64,
    killers: Vec<[u32; 2]>,
    history: Vec<i32>,
    root: Vec<G::Move>,
}

// Mate scores are stored relative to the node, not to the root.
fn to_table(score: i32, ply: usize) -> i32 {
    if score > PROVEN {
        score + ply as i32
    } else if score < -PROVEN {
        score - ply as i32
    } else {
        score
    }
}
fn from_table(score: i32, ply: usize) -> i32 {
    if score > PROVEN {
        score - ply as i32
    } else if score < -PROVEN {
        score + ply as i32
    } else {
        score
    }
}

struct Window {
    alpha: i32,
    beta: i32,
}

impl<G: Evaluate> Searcher<'_, G> {
    fn out_of_budget(&mut self) -> bool {
        if self.aborted {
            return true;
        }
        if self.nodes >= self.max_nodes {
            self.aborted = true;
        } else if self.may_stop && self.nodes & 1023 == 0 && (self.stop)(Checkpoint::Node) {
            self.aborted = true;
            self.stopped = true;
        }
        self.aborted
    }

    fn key(&self) -> u64 {
        self.game.search_key() ^ self.set.salt
    }

    fn history_index(&self, code: u32) -> usize {
        (self.game.current_player().index() * HISTORY_SIZE / 2)
            + (code as usize % (HISTORY_SIZE / 2))
    }

    /// Legal moves with their codes, best candidates first. Ties keep the
    /// generation order, so the result is reproducible.
    fn ordered(&self, tt_move: Option<u32>, ply: usize) -> Vec<(i32, G::Move)> {
        let mut moves = Vec::with_capacity(32);
        self.game.legal_moves(&mut moves);
        let mut ranked: Vec<_> = moves
            .into_iter()
            .map(|mv| {
                let code = G::encode_move(mv);
                let hint = if self.set.features.hints {
                    self.game.move_hint(mv)
                } else {
                    0
                };
                let rank = if tt_move == Some(code) {
                    i32::MAX
                } else if self.set.features.hints && self.game.is_noisy(mv) {
                    (1 << 28) + hint
                } else if self.killers[ply].contains(&code) {
                    1 << 27
                } else {
                    hint * 128 + self.history[self.history_index(code)]
                };
                (rank, mv)
            })
            .collect();
        ranked.sort_by_key(|(rank, _)| std::cmp::Reverse(*rank));
        ranked
    }

    /// Score of `mv` for the player making it.
    fn child(&mut self, mv: G::Move, depth: u8, w: Window, ply: usize) -> i32 {
        let side = self.game.current_player();
        let undo = self.game.make(mv);
        // An action that keeps the turn costs no depth, so a turn is never cut in half.
        let score = if self.game.current_player() == side {
            self.node(depth, w.alpha, w.beta, ply + 1, true)
        } else {
            -self.node(depth - 1, -w.beta, -w.alpha, ply + 1, false)
        };
        self.game.unmake(undo);
        score
    }

    /// Score of the `index`-th move, exact only if it falls inside the window.
    fn late(&mut self, mv: G::Move, index: usize, depth: u8, cut: u8, w: Window, p: usize) -> i32 {
        let Window { alpha, beta } = w;
        if index == 0 {
            return self.child(mv, depth, w, p);
        }
        let narrow = if self.set.features.pvs {
            alpha + 1
        } else {
            beta
        };
        let probe = |beta| Window { alpha, beta };
        let mut score = self.child(mv, depth - cut, probe(narrow), p);
        if cut > 0 && score > alpha && !self.aborted {
            score = self.child(mv, depth, probe(narrow), p);
        }
        if narrow < beta && score > alpha && score < beta && !self.aborted {
            score = self.child(mv, depth, probe(beta), p);
        }
        score
    }

    /// Result fixed by the rules, if any, for the player on move.
    fn terminal(&self, ply: usize, mid_turn: bool) -> Option<i32> {
        match self.game.outcome() {
            Outcome::Win(p, _) if p == self.game.current_player() => Some(MATE - ply as i32),
            Outcome::Win(..) => Some(ply as i32 - MATE),
            Outcome::Draw(_) => Some(0),
            // One repetition is scored like the draw it leads to: the side that is
            // ahead steers away from it, the side that is behind aims for it.
            Outcome::Ongoing => (!mid_turn && self.game.is_repeated()).then_some(0),
        }
    }

    /// Plays out forcing moves until the position is quiet.
    fn quiesce(&mut self, mut alpha: i32, beta: i32, ply: usize, mid_turn: bool) -> i32 {
        if self.out_of_budget() {
            return 0;
        }
        self.nodes += 1;
        if let Some(score) = self.terminal(ply, mid_turn) {
            return score;
        }
        let mut best = -INF;
        if !mid_turn || ply + 1 >= MAX_PLY {
            best = (self.set.evaluate)(&self.game);
            if best >= beta || ply + 1 >= MAX_PLY {
                return best;
            }
            alpha = alpha.max(best);
        }
        let mut moves = Vec::with_capacity(32);
        self.game.legal_moves(&mut moves);
        // A turn in progress has to be finished; otherwise only forcing moves count.
        moves.retain(|mv| mid_turn || self.game.is_noisy(*mv));
        moves.sort_by_cached_key(|mv| std::cmp::Reverse(self.game.move_hint(*mv)));
        for mv in moves {
            let side = self.game.current_player();
            let undo = self.game.make(mv);
            let score = if self.game.current_player() == side {
                self.quiesce(alpha, beta, ply + 1, true)
            } else {
                -self.quiesce(-beta, -alpha, ply + 1, false)
            };
            self.game.unmake(undo);
            if self.aborted {
                return 0;
            }
            best = best.max(score);
            alpha = alpha.max(score);
            if alpha >= beta {
                break;
            }
        }
        best
    }

    /// `mid_turn` means the player on move has already acted in this turn.
    fn node(&mut self, depth: u8, alpha: i32, beta: i32, ply: usize, mid_turn: bool) -> i32 {
        if depth == 0 && self.set.features.quiescence {
            return self.quiesce(alpha, beta, ply, mid_turn);
        }
        if self.out_of_budget() {
            return 0;
        }
        self.nodes += 1;
        if let Some(score) = self.terminal(ply, mid_turn) {
            return score;
        }
        if depth == 0 || ply + 1 >= MAX_PLY {
            return (self.set.evaluate)(&self.game);
        }
        let key = self.key();
        let entry = self.table.get(key);
        self.tt_probes += 1;
        if let Some(e) = entry {
            let s = from_table(e.score, ply);
            // A proven result stays proven at any remaining depth.
            let deep_enough = e.depth >= depth
                || (s > PROVEN && e.bound != Bound::Upper)
                || (s < -PROVEN && e.bound != Bound::Lower);
            let usable = match e.bound {
                Bound::Exact => true,
                Bound::Lower => s >= beta,
                Bound::Upper => s <= alpha,
                Bound::Empty => false,
            };
            if deep_enough && usable {
                self.tt_hits += 1;
                return s;
            }
        }
        let moves = self.ordered(entry.map(|e| e.mv), ply);
        let (mut low, mut best, mut best_move) = (alpha, -INF, 0);
        for (i, (_, mv)) in moves.into_iter().enumerate() {
            let quiet = !mid_turn && !self.game.is_noisy(mv);
            let cut = if self.set.features.reductions && quiet && depth >= 3 && i >= 2 {
                1 + u8::from(i >= 5 && depth >= 4) + u8::from(i >= 12 && depth >= 6)
            } else {
                0
            };
            let score = self.late(mv, i, depth, cut, Window { alpha: low, beta }, ply);
            if self.aborted {
                return 0;
            }
            if score > best {
                best = score;
                best_move = G::encode_move(mv);
            }
            low = low.max(score);
            if low >= beta {
                if quiet {
                    if self.killers[ply][0] != best_move {
                        self.killers[ply] = [best_move, self.killers[ply][0]];
                    }
                    let i = self.history_index(best_move);
                    let bonus = i32::from(depth).pow(2).min(400);
                    self.history[i] += bonus - self.history[i] * bonus / HISTORY_MAX;
                }
                break;
            }
        }
        let bound = if best <= alpha {
            Bound::Upper
        } else if best >= beta {
            Bound::Lower
        } else {
            Bound::Exact
        };
        self.table
            .put(key, to_table(best, ply), best_move, depth, bound);
        best
    }

    /// One pass over the root moves. The best move is moved to the front, so an
    /// interrupted pass still leaves the best move found so far there.
    fn root_pass(&mut self, depth: u8, alpha: i32, beta: i32) -> i32 {
        let (mut low, mut best) = (alpha, -INF);
        for (i, mv) in self.root.clone().into_iter().enumerate() {
            let score = self.late(mv, i, depth, 0, Window { alpha: low, beta }, 0);
            if self.aborted {
                break;
            }
            best = best.max(score);
            if score > low {
                low = score;
                if let Some(at) = self.root.iter().position(|m| *m == mv) {
                    self.root[..=at].rotate_right(1);
                }
            }
            if low >= beta {
                break;
            }
        }
        best
    }

    /// Searches one depth completely. `None` if the budget ran out.
    fn iterate(&mut self, depth: u8, previous: i32) -> Option<i32> {
        let mut margin = 30;
        let (mut alpha, mut beta) = (-INF, INF);
        if self.set.features.aspiration && depth >= 4 && previous.abs() < PROVEN {
            (alpha, beta) = (previous - margin, previous + margin);
        }
        loop {
            let score = self.root_pass(depth, alpha, beta);
            if self.aborted {
                return None;
            }
            margin *= 4;
            let wide = |bound: i32| if margin > 1000 { INF } else { bound };
            if score <= alpha && alpha > -INF {
                alpha = -wide(margin - previous);
            } else if score >= beta && beta < INF {
                beta = wide(previous + margin);
            } else {
                return Some(score);
            }
        }
    }

    /// Picks a move that is a little worse than the best one, in a share of
    /// positions fixed by the position itself.
    fn slip(&mut self, slip: Slip, depth: u8, best: i32) -> Option<(G::Move, i32)> {
        let roll = mix(self.game.position_key() ^ 0x511b);
        if roll % 100 >= u64::from(slip.percent) || best.abs() > PROVEN {
            return None;
        }
        // The main search may have used up its nodes; this one gets its own share.
        self.aborted = false;
        self.max_nodes = self.nodes + self.set.limits.max_nodes;
        let floor = best - slip.margin;
        let mut weaker = Vec::new();
        for mv in self.root.clone().into_iter().skip(1) {
            let window = Window {
                alpha: floor - 1,
                beta: INF,
            };
            let score = self.child(mv, depth, window, 0);
            if self.aborted {
                break;
            }
            if score >= floor && score.abs() < PROVEN {
                weaker.push((mv, score));
            }
        }
        let pick = (roll >> 32) as usize % weaker.len().max(1);
        weaker.get(pick).copied()
    }

    fn pv(&self, limit: usize) -> Vec<G::Move> {
        let mut game = self.game.clone();
        let mut line = vec![self.root[0]];
        game.make(self.root[0]);
        while line.len() < limit && game.outcome() == Outcome::Ongoing {
            let next = self.table.get(game.search_key() ^ self.set.salt);
            let Some(mv) = next.and_then(|e| G::decode_move(e.mv)) else {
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

/// Iterative deepening with the standard evaluation and every technique on.
pub fn search<G: Evaluate>(
    game: &G,
    limits: Limits,
    table: &mut Table,
    stop: &mut dyn FnMut() -> bool,
) -> Report<G::Move> {
    search_with(game, &Settings::new(limits), table, &mut |at| {
        at == Checkpoint::Node && stop()
    })
}

/// Iterative deepening. Returns a legal move whenever there is one: the best of
/// the deepest search that fitted, or the first legal move if the node limit did
/// not even allow one turn.
pub fn search_with<G: Evaluate>(
    game: &G,
    settings: &Settings<G>,
    table: &mut Table,
    stop: &mut dyn FnMut(Checkpoint) -> bool,
) -> Report<G::Move> {
    table.next_search();
    let mut s = Searcher {
        game: game.clone(),
        set: settings,
        table,
        stop,
        may_stop: false,
        stopped: false,
        aborted: false,
        max_nodes: settings.limits.max_nodes,
        nodes: 0,
        tt_probes: 0,
        tt_hits: 0,
        killers: vec![[u32::MAX; 2]; MAX_PLY],
        history: vec![0; HISTORY_SIZE],
        root: vec![],
    };
    s.root = s.ordered(None, 0).into_iter().map(|(_, m)| m).collect();
    let mut report = Report {
        best: s.root.first().copied(),
        score: 0,
        depth: 0,
        nodes: 0,
        tt_probes: 0,
        tt_hits: 0,
        stopped: false,
        pv: vec![],
    };
    if s.root.is_empty() {
        return report;
    }
    let max_depth = if settings.skip_forced && s.root.len() == 1 {
        1
    } else {
        settings.limits.max_depth.clamp(1, MAX_DEPTH)
    };
    for depth in 1..=max_depth {
        let Some(score) = s.iterate(depth, report.score) else {
            if settings.features.partial || depth == 1 {
                report.best = s.root.first().copied();
            }
            break;
        };
        report.best = s.root.first().copied();
        report.score = score;
        report.depth = depth;
        report.pv = s.pv(usize::from(depth) * 2);
        if score.abs() > PROVEN {
            break;
        }
        s.may_stop = true;
        if depth < max_depth && (s.stop)(Checkpoint::Iteration) {
            s.stopped = true;
            break;
        }
    }
    if let Some(slip) = settings.slip
        && let Some((mv, score)) = s.slip(slip, report.depth.max(1), report.score)
    {
        report.best = Some(mv);
        report.score = score;
        report.pv = vec![mv];
    }
    report.nodes = s.nodes;
    report.tt_probes = s.tt_probes;
    report.tt_hits = s.tt_hits;
    report.stopped = s.stopped;
    report
}
