//! Deterministic alpha-beta search shared by the game engines.
//!
//! Time is never read here: callers inject a `stop` callback, so a search
//! limited only by depth and nodes is fully reproducible.

mod level;
mod table;

pub use level::{Budget, Level, Profile};
pub use table::Table;

use game_core::{Game, Outcome, Player, mix};
use table::Bound;

pub const MATE: i32 = 1_000_000;
/// Scores beyond this are proven wins or losses, never estimates.
pub const PROVEN: i32 = MATE - 1000;
const INF: i32 = MATE + 1;
const MAX_PLY: usize = 128;
/// Deeper requests are cut to this. Games with a move counter in
/// [`Evaluate::search_key`] rely on it.
pub const MAX_DEPTH: u8 = 40;
/// Actions of an unfinished turn played out beyond the horizon before the static
/// score is trusted anyway. A bound for games whose turns can be long.
const MAX_TURN_EXTENSION: u8 = 12;
/// Threats in one line that are followed beyond the horizon.
const MAX_CHECKS: u8 = 3;
const HISTORY_MAX: i32 = 1 << 14;

/// What the search needs to know about a game beyond its rules.
pub trait Evaluate: Game {
    /// Move codes are told apart by this many low bits when the search remembers
    /// which quiet moves were good. Raise it for a game with longer codes.
    const HISTORY_BITS: u32 = 12;

    /// The search may try what happens if a side does nothing: if it stands well even
    /// then, its moves are not searched in full. Only for games where a turn is
    /// nearly always worth something. Needs [`Evaluate::pass`].
    const PASSES: bool = false;

    /// Static score from the point of view of the player on move. Must stay
    /// well inside `-PROVEN..PROVEN`.
    fn evaluate(&self) -> i32;

    /// The standard score as the given player sees it when the search thinks for
    /// him, from the point of view of the player on move. Worth overriding in games
    /// where the two sides play for different things.
    fn evaluate_as(&self, _thinker: Player) -> i32 {
        self.evaluate()
    }

    /// Must differ between the players if [`Evaluate::evaluate_as`] does, so that a
    /// table shared by both never mixes their scores.
    fn side_salt(_thinker: Player) -> u64 {
        0
    }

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

    /// True while the player on move has already acted in this turn and has not
    /// finished it, such as a capture still owed after closing a mill. Such a
    /// position is not scored statically and never counts as repeated. A game
    /// whose turns can take several actions must implement this.
    fn mid_turn(&self) -> bool {
        false
    }

    /// How much less deeply the quiet move at `index` is tried first when `depth`
    /// turns are left. Must be below `depth`. Games with many legal moves can
    /// afford more.
    fn reduction(depth: u8, index: usize) -> u8 {
        if depth >= 3 && index >= 2 {
            1 + u8::from(index >= 5 && depth >= 4) + u8::from(index >= 12 && depth >= 6)
        } else {
            0
        }
    }

    /// Appends the noisy moves in the order of `legal_moves`. Override it when
    /// they can be found without listing every move.
    fn noisy_moves(&self, out: &mut Vec<Self::Move>) {
        let from = out.len();
        self.legal_moves(out);
        let mut at = 0;
        out.retain(|mv| {
            at += 1;
            at <= from || self.is_noisy(*mv)
        });
    }

    /// True if the player on move loses unless he answers a threat at once. The
    /// static score of such a position is not trusted.
    fn in_check(&self) -> bool {
        false
    }

    /// With [`Evaluate::in_check`]: appends every move that can answer the threat.
    fn answers(&self, out: &mut Vec<Self::Move>) {
        self.legal_moves(out);
    }

    /// Appends moves that put the opponent in check and are not noisy. Beyond the
    /// horizon only a few of them are tried in a row, so chains may be endless.
    fn checks(&self, _out: &mut Vec<Self::Move>) {}

    /// With [`Evaluate::PASSES`]: hands the turn to the other side without an action,
    /// to be taken back with `unmake`. `None` when in check and where having to move
    /// can be a disadvantage.
    fn pass(&mut self) -> Option<Self::Undo> {
        None
    }

    /// What a position that has occurred before is worth to the player on move.
    /// A draw unless the rules say otherwise; `None` searches on as if it were new.
    /// An estimate, not a proof: stay well inside `-PROVEN..PROVEN`.
    fn repetition_score(&self) -> Option<i32> {
        Some(0)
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
    /// Try passing first, see [`Evaluate::pass`].
    pub passes: bool,
}

impl Features {
    pub const ALL: Self = Self {
        hints: true,
        pvs: true,
        aspiration: true,
        quiescence: true,
        reductions: true,
        partial: true,
        passes: true,
    };
    pub const NONE: Self = Self {
        hints: false,
        pvs: false,
        aspiration: false,
        quiescence: false,
        reductions: false,
        partial: false,
        passes: false,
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
    /// Static score, given the player the search thinks for.
    pub evaluate: fn(&G, Player) -> i32,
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
            evaluate: G::evaluate_as,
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
    /// The player on move at the root.
    thinker: Player,
    /// Table keys of different evaluations must not meet.
    salt: u64,
    set: &'a Settings<G>,
    table: &'a mut Table,
    stop: &'a mut dyn FnMut(Checkpoint) -> bool,
    /// The first iteration ignores the clock, so there is always a searched move.
    may_stop: bool,
    /// False right after a pass.
    may_pass: bool,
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

/// What a line has used up beyond the horizon.
#[derive(Clone, Copy, Default)]
struct Spent {
    actions: u8,
    checks: u8,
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
        self.game.search_key() ^ self.salt
    }

    fn history_index(&self, code: u32) -> usize {
        (self.game.current_player().index() << G::HISTORY_BITS)
            + (code as usize & ((1 << G::HISTORY_BITS) - 1))
    }

    /// Legal moves with their codes, best candidates first. Ties keep the
    /// generation order, so the result is reproducible.
    fn ordered(&self, tt_move: Option<u32>, ply: usize) -> Vec<(i32, G::Move)> {
        let mut moves = Vec::with_capacity(32);
        if self.game.in_check() {
            self.game.answers(&mut moves);
        }
        if moves.is_empty() {
            self.game.legal_moves(&mut moves);
        }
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
        let after_pass = !std::mem::replace(&mut self.may_pass, true);
        let undo = self.game.make(mv);
        // An action that keeps the turn costs no depth, so a turn is never cut in half.
        let score = if self.game.current_player() == side {
            self.node(depth, w.alpha, w.beta, ply + 1)
        } else {
            -self.node(depth - 1, -w.beta, -w.alpha, ply + 1)
        };
        self.game.unmake(undo);
        self.may_pass = !after_pass;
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
    fn terminal(&self, ply: usize) -> Option<i32> {
        match self.game.outcome() {
            Outcome::Win(p, _) if p == self.game.current_player() => Some(MATE - ply as i32),
            Outcome::Win(..) => Some(ply as i32 - MATE),
            Outcome::Draw(_) => Some(0),
            // One repetition is scored like the result it leads to: the side that
            // likes it aims for it, the other one steers away.
            Outcome::Ongoing if !self.game.mid_turn() && self.game.is_repeated() => {
                self.game.repetition_score()
            }
            Outcome::Ongoing => None,
        }
    }

    /// Plays out forcing moves until the position is quiet. `spent` counts what
    /// has been followed beyond the horizon on the way here.
    fn quiesce(&mut self, mut alpha: i32, beta: i32, ply: usize, spent: Spent) -> i32 {
        if self.out_of_budget() {
            return 0;
        }
        self.nodes += 1;
        if let Some(score) = self.terminal(ply) {
            return score;
        }
        let mid_turn = self.game.mid_turn();
        let mut best = -INF;
        if mid_turn && spent.actions >= MAX_TURN_EXTENSION {
            return (self.set.evaluate)(&self.game, self.thinker);
        }
        let in_check = !mid_turn && self.game.in_check();
        if !(mid_turn || in_check) || ply + 1 >= MAX_PLY {
            best = (self.set.evaluate)(&self.game, self.thinker);
            if best >= beta || ply + 1 >= MAX_PLY {
                return best;
            }
            alpha = alpha.max(best);
        }
        let mut moves = Vec::with_capacity(32);
        // A turn in progress has to be finished; otherwise only forcing moves count.
        if mid_turn {
            self.game.legal_moves(&mut moves);
        } else if in_check {
            self.game.answers(&mut moves);
            if moves.is_empty() {
                return (self.set.evaluate)(&self.game, self.thinker);
            }
        } else {
            self.game.noisy_moves(&mut moves);
        }
        moves.sort_by_cached_key(|mv| std::cmp::Reverse(self.game.move_hint(*mv)));
        let checks_from = moves.len();
        if !mid_turn && !in_check && spent.checks < MAX_CHECKS {
            self.game.checks(&mut moves);
        }
        for (i, mv) in moves.into_iter().enumerate() {
            let next = Spent {
                actions: spent.actions + u8::from(mid_turn),
                checks: spent.checks + u8::from(i >= checks_from),
            };
            let side = self.game.current_player();
            let undo = self.game.make(mv);
            let score = if self.game.current_player() == side {
                self.quiesce(alpha, beta, ply + 1, next)
            } else {
                -self.quiesce(-beta, -alpha, ply + 1, next)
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

    /// Whether the player on move would reach `beta` even without moving, by a search
    /// that is less deep.
    fn passing_holds(&mut self, depth: u8, beta: i32, narrow: bool, ply: usize) -> bool {
        const LESS: u8 = 3;
        let allowed = G::PASSES && self.set.features.passes && self.may_pass;
        if !allowed
            || !narrow
            || depth < 2
            || beta.abs() > PROVEN
            || (self.set.evaluate)(&self.game, self.thinker) < beta
        {
            return false;
        }
        let Some(undo) = self.game.pass() else {
            return false;
        };
        // Two passes in a row would only give the same position less depth.
        self.may_pass = false;
        let left = depth.saturating_sub(LESS);
        let score = -self.node(left, -beta, 1 - beta, ply + 1);
        self.may_pass = true;
        self.game.unmake(undo);
        score >= beta && !self.aborted
    }

    fn node(&mut self, depth: u8, alpha: i32, beta: i32, ply: usize) -> i32 {
        if depth == 0 && self.set.features.quiescence {
            return self.quiesce(alpha, beta, ply, Spent::default());
        }
        if self.out_of_budget() {
            return 0;
        }
        self.nodes += 1;
        if let Some(score) = self.terminal(ply) {
            return score;
        }
        if depth == 0 || ply + 1 >= MAX_PLY {
            return (self.set.evaluate)(&self.game, self.thinker);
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
        if self.passing_holds(depth, beta, beta - alpha == 1, ply) {
            return beta;
        }
        if self.aborted {
            return 0;
        }
        let moves = self.ordered(entry.map(|e| e.mv), ply);
        let in_check = self.game.in_check();
        // An answer costs no depth, so threats cannot push trouble out of sight.
        let reach = depth + u8::from(in_check);
        let (mut low, mut best, mut best_move) = (alpha, -INF, 0);
        for (i, (_, mv)) in moves.into_iter().enumerate() {
            let quiet = !self.game.mid_turn() && !in_check && !self.game.is_noisy(mv);
            let cut = if self.set.features.reductions && quiet {
                G::reduction(depth, i)
            } else {
                0
            };
            let score = self.late(mv, i, reach, cut, Window { alpha: low, beta }, ply);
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
            let next = self.table.get(game.search_key() ^ self.salt);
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
    let salt = settings.salt ^ G::side_salt(game.current_player());
    let mut s = Searcher {
        game: game.clone(),
        thinker: game.current_player(),
        salt,
        set: settings,
        table,
        stop,
        may_stop: false,
        may_pass: true,
        stopped: false,
        aborted: false,
        max_nodes: settings.limits.max_nodes,
        nodes: 0,
        tt_probes: 0,
        tt_hits: 0,
        killers: vec![[u32::MAX; 2]; MAX_PLY],
        history: vec![0; 2 << G::HISTORY_BITS],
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
