//! Alpha-beta search over relevant cells, with forced replies played out.
//!
//! Time is never read here: callers inject a `stop` callback, so a search
//! limited only by depth and nodes is fully reproducible.
//!
//! A score beyond `MATE - 1000` is a proof: either a threat sequence, or a tree
//! in which the losing side had every reply that matters. When all the moves
//! looked at in a quiet position lose, others were left out, so the score stays
//! at about [`HOPELESS`] instead.

use crate::patterns::{Position, Set};
use crate::threats::{Failures, Mode, sorted};
use crate::{CELLS, Gomoku, Move};
use game_core::{Game, Outcome};

pub const MATE: i32 = 1_000_000;
const PROVEN: i32 = MATE - 1000;
/// Lost as far as the search can see, but not proven.
pub const HOPELESS: i32 = 50_000;
const INF: i32 = MATE + 1;
const MAX_PLY: usize = 100;
const WIDTH: usize = 14;
const ROOT_WIDTH: usize = 30;

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    /// Plies of the main search. Forced replies come on top. From 2 on, wins by
    /// fours are searched for, and from 4 on also wins by open threes.
    pub max_depth: u8,
    pub max_nodes: u64,
}

#[derive(Clone, Debug)]
pub struct Report {
    /// `None` only if the game is over.
    pub best: Option<Move>,
    /// For the player on move. `MATE - n` is a proven win in at most `n` plies.
    pub score: i32,
    /// Deepest fully completed iteration, in plies. Zero if the answer came
    /// from the threat search alone.
    pub depth: u8,
    pub nodes: u64,
    pub tt_hits: u64,
    pub pv: Vec<Move>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Bound {
    Exact,
    Lower,
    Upper,
}

#[derive(Clone, Copy)]
struct Entry {
    key: u64,
    score: i32,
    /// `None` marks an unused entry.
    bound: Option<Bound>,
    mv: u8,
    depth: u8,
}

/// Memory of earlier searches. Its size is fixed.
pub struct Table {
    entries: Vec<Entry>,
    pub(crate) failures: Failures,
}

impl Table {
    /// Allocates `2^bits` entries, 24 bytes each. `bits` is capped at 24.
    pub fn new(bits: u32) -> Self {
        let bits = bits.min(24);
        let empty = Entry {
            key: 0,
            score: 0,
            bound: None,
            mv: 0,
            depth: 0,
        };
        Self {
            entries: vec![empty; 1 << bits],
            failures: Failures::new(bits),
        }
    }
    fn get(&self, key: u64) -> Option<Entry> {
        let e = self.entries[key as usize & (self.entries.len() - 1)];
        (e.bound.is_some() && e.key == key).then_some(e)
    }
    fn put(&mut self, e: Entry) {
        let i = e.key as usize & (self.entries.len() - 1);
        let old = &self.entries[i];
        if old.key != e.key || old.depth <= e.depth || e.bound == Some(Bound::Exact) {
            self.entries[i] = e;
        }
    }
}

pub(crate) struct Searcher<'a> {
    pub pos: Position,
    pub table: &'a mut Table,
    stop: &'a mut dyn FnMut() -> bool,
    max_nodes: u64,
    pub nodes: u64,
    tt_hits: u64,
    pub aborted: bool,
    /// Budget of the threat search in progress, and whether it ran out.
    pub local_end: u64,
    pub cut: bool,
    max_depth: u8,
    /// Open threes are answered beyond the nominal depth only up to this ply.
    quiet_ply: usize,
    killers: [[u8; 2]; MAX_PLY],
}

// Mate scores are stored relative to the node, not to the root.
fn to_table(score: i32, ply: i32) -> i32 {
    match score {
        s if s > PROVEN => s + ply,
        s if s < -PROVEN => s - ply,
        s => s,
    }
}
fn from_table(score: i32, ply: i32) -> i32 {
    match score {
        s if s > PROVEN => s - ply,
        s if s < -PROVEN => s + ply,
        s => s,
    }
}

/// Weakens a loss that is not proven because some moves were not tried.
fn unproven(score: i32) -> i32 {
    if score < -PROVEN {
        -HOPELESS + (MATE + score)
    } else {
        score
    }
}

impl Searcher<'_> {
    /// Counts a node. True once the whole search has to end.
    pub fn tick(&mut self) -> bool {
        if !self.aborted
            && (self.nodes >= self.max_nodes || (self.nodes & 255 == 0 && (self.stop)()))
        {
            self.aborted = true;
        }
        self.nodes += u64::from(!self.aborted);
        self.aborted
    }

    /// Replies to an opponent who is ready to make a double: every one that
    /// does not lose at once.
    fn holding_moves(&self) -> Set {
        let me = self.pos.game().current_player();
        self.pos
            .defences(me.other())
            .union(self.pos.threats(me).four)
    }

    fn child(&mut self, cell: usize, depth: i32, alpha: i32, beta: i32, ply: usize) -> i32 {
        self.pos.play(cell);
        let score = -self.node(depth, -beta, -alpha, ply + 1);
        self.pos.undo(cell);
        score
    }

    /// Principal variation search: later moves only have to prove they are worse.
    fn probe(&mut self, i: usize, cell: usize, depth: i32, window: (i32, i32), ply: usize) -> i32 {
        let (alpha, beta) = window;
        if i == 0 {
            return self.child(cell, depth, alpha, beta, ply);
        }
        let reduction = i32::from(i >= 5 && depth >= 2);
        let mut score = self.child(cell, depth - reduction, alpha, alpha + 1, ply);
        if score > alpha && reduction > 0 && !self.aborted {
            score = self.child(cell, depth, alpha, alpha + 1, ply);
        }
        if score > alpha && score < beta && !self.aborted {
            score = self.child(cell, depth, alpha, beta, ply);
        }
        score
    }

    fn node(&mut self, depth: i32, mut alpha: i32, beta: i32, ply: usize) -> i32 {
        if self.tick() {
            return 0;
        }
        let from_root = ply as i32;
        if self.pos.game().stones_played() == CELLS {
            return 0;
        }
        let me = self.pos.game().current_player();
        let mine = *self.pos.threats(me);
        let theirs = *self.pos.threats(me.other());
        if !mine.five.is_empty() {
            return MATE - from_root - 1;
        }
        if let Some(c) = theirs.five.first() {
            if theirs.five.len() > 1 {
                return -(MATE - from_root - 2);
            }
            if ply + 1 >= MAX_PLY {
                return self.pos.evaluate();
            }
            return self.child(c, depth, alpha, beta, ply);
        }
        if !mine.double.is_empty() {
            return MATE - from_root - 3;
        }
        let danger = !theirs.double.is_empty();
        let key = self.pos.game().position_key();
        let entry = self.table.get(key);
        let stored = depth.max(0) as u8;
        if let Some(e) = entry.filter(|e| e.depth >= stored) {
            let s = from_table(e.score, from_root);
            let usable = match e.bound {
                Some(Bound::Exact) => true,
                Some(Bound::Lower) => s >= beta,
                Some(Bound::Upper) => s <= alpha,
                None => false,
            };
            if usable {
                self.tt_hits += 1;
                return s;
            }
        }
        if self.max_depth >= 2 && !mine.four.is_empty() {
            let budget = if depth > 0 { 300 } else { 60 };
            if let Some(line) = self.solve(Mode::Fours, 12, budget) {
                let score = MATE - from_root - line.len() as i32;
                self.table.put(Entry {
                    key,
                    score: to_table(score, from_root),
                    bound: Some(Bound::Lower),
                    mv: line[0],
                    depth: stored,
                });
                return score;
            }
            if self.aborted {
                return 0;
            }
        }
        if ply + 1 >= MAX_PLY || (depth <= 0 && !(danger && ply < self.quiet_ply)) {
            return self.pos.evaluate();
        }
        let set = if danger {
            self.holding_moves()
        } else {
            self.pos.relevant()
        };
        let mut moves = sorted(&self.pos, set);
        if moves.is_empty() {
            // Nothing stops the double. Without neighbours the board is odd but quiet.
            return if danger {
                -(MATE - from_root - 4)
            } else {
                self.pos.evaluate()
            };
        }
        if !danger {
            moves.truncate(WIDTH);
        }
        let killers = self.killers[ply];
        moves.sort_by_key(|c| {
            let c = *c as u8;
            if entry.is_some_and(|e| e.mv == c) {
                0
            } else if killers.contains(&c) {
                1
            } else {
                2
            }
        });
        let original = alpha;
        let (mut best, mut best_move) = (-INF, 0);
        for (i, cell) in moves.into_iter().enumerate() {
            let score = self.probe(i, cell, (depth - 1).max(0), (alpha, beta), ply);
            if self.aborted {
                return 0;
            }
            if score > best {
                (best, best_move) = (score, cell as u8);
            }
            alpha = alpha.max(score);
            if alpha >= beta {
                if self.killers[ply][0] != best_move {
                    self.killers[ply] = [best_move, self.killers[ply][0]];
                }
                break;
            }
        }
        if !danger {
            best = unproven(best);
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
            score: to_table(best, from_root),
            bound: Some(bound),
            mv: best_move,
            depth: stored,
        });
        best
    }

    /// Follows the table from `line`, playing forced moves where it has none.
    fn extend(&mut self, mut line: Vec<u8>, limit: usize) -> Vec<Move> {
        let mut played = vec![];
        let mut i = 0;
        while self.pos.game().outcome() == Outcome::Ongoing {
            if i == line.len() {
                if i >= limit {
                    break;
                }
                let me = self.pos.game().current_player();
                let (mine, theirs) = (self.pos.threats(me), self.pos.threats(me.other()));
                let forced = mine.five.first().or(theirs.five.first());
                let next = forced.or(mine.double.first()).or_else(|| {
                    self.table
                        .get(self.pos.game().position_key())
                        .map(|e| usize::from(e.mv))
                });
                match next {
                    Some(c) if self.pos.game().stone(c).is_none() => line.push(c as u8),
                    _ => break,
                }
            }
            let c = usize::from(line[i]);
            self.pos.play(c);
            played.push(c);
            i += 1;
        }
        for c in played.into_iter().rev() {
            self.pos.undo(c);
        }
        line.into_iter().map(Move).collect()
    }
}

/// Picks a move. Always returns the best one known when the limits are reached.
///
/// Whatever the limits, it completes a five, blocks one, makes an open four, and
/// answers an open three with a move that holds, if there is one. The result
/// depends only on the position, the limits and what `table` already holds.
pub fn search(
    game: &Gomoku,
    limits: Limits,
    table: &mut Table,
    stop: &mut dyn FnMut() -> bool,
) -> Report {
    let mut report = Report {
        best: None,
        score: 0,
        depth: 0,
        nodes: 0,
        tt_hits: 0,
        pv: vec![],
    };
    if game.outcome() != Outcome::Ongoing {
        return report;
    }
    let mut s = Searcher {
        pos: Position::new(game.clone()),
        table,
        stop,
        max_nodes: limits.max_nodes,
        nodes: 0,
        tt_hits: 0,
        aborted: false,
        local_end: 0,
        cut: false,
        max_depth: limits.max_depth.max(1),
        quiet_ply: 0,
        killers: [[u8::MAX; 2]; MAX_PLY],
    };
    s.run(limits.max_nodes, &mut report);
    report.nodes = s.nodes;
    report.tt_hits = s.tt_hits;
    report
}

struct RootMove {
    cell: usize,
    /// The opponent's threat search was tried after this move and found nothing.
    vetted: bool,
}

impl Searcher<'_> {
    fn conclude(&mut self, report: &mut Report, line: Vec<u8>, score: i32) {
        report.best = Some(Move(line[0]));
        report.score = score;
        report.pv = self.extend(line, 8);
    }

    fn run(&mut self, max_nodes: u64, report: &mut Report) {
        let me = self.pos.game().current_player();
        let mine = *self.pos.threats(me);
        let theirs = *self.pos.threats(me.other());
        if let Some(c) = mine.five.first() {
            return self.conclude(report, vec![c as u8], MATE - 1);
        }
        // `complete`: every move left out loses for certain.
        let (set, complete) = if let Some(c) = theirs.five.first() {
            if theirs.five.len() > 1 {
                return self.conclude(report, vec![c as u8], -(MATE - 2));
            }
            let mut only = Set::default();
            only.insert(c);
            (only, true)
        } else if let Some(c) = mine.double.first() {
            return self.conclude(report, vec![c as u8], MATE - 3);
        } else if let Some(c) = theirs.double.first() {
            let holding = self.holding_moves();
            if holding.is_empty() {
                return self.conclude(report, vec![c as u8], -(MATE - 4));
            }
            (holding, true)
        } else {
            (self.pos.relevant(), false)
        };
        let mut cells = sorted(&self.pos, set);
        if cells.is_empty() {
            // A nearly full board, or a set-up position with nothing nearby.
            cells.extend((0..CELLS).find(|c| self.pos.game().stone(*c).is_none()));
        }
        if !complete {
            cells.truncate(ROOT_WIDTH);
        }
        report.best = Some(Move(cells[0] as u8));
        report.pv = vec![Move(cells[0] as u8)];
        report.score = self.pos.evaluate();

        if self.max_depth >= 2
            && let Some(line) = self.solve(Mode::Fours, 30, max_nodes / 8)
        {
            let score = MATE - line.len() as i32;
            return self.conclude(report, line, score);
        }
        if self.max_depth >= 4
            && let Some(line) = self.solve_deepening(self.max_depth.max(6), max_nodes / 4)
        {
            let score = MATE - line.len() as i32;
            return self.conclude(report, line, score);
        }
        // With a single sensible move there is nothing to choose.
        let max_depth = match cells.len() {
            1 => self.max_depth.min(4),
            _ => self.max_depth,
        };
        let mut root: Vec<RootMove> = cells
            .into_iter()
            .map(|cell| RootMove {
                cell,
                vetted: false,
            })
            .collect();
        let mut lost: Option<(Vec<u8>, i32)> = None;
        let mut depth = 1;
        while depth <= max_depth && !root.is_empty() {
            self.quiet_ply = 2 * usize::from(depth) + 4;
            let (mut alpha, mut best) = (-INF, None);
            for (i, m) in root.iter().enumerate() {
                let cell = m.cell;
                let score = self.probe(i, cell, i32::from(depth) - 1, (alpha, INF), 0);
                if self.aborted {
                    break;
                }
                if score > alpha {
                    (alpha, best) = (score, Some(i));
                }
            }
            // The previous best came first, so a partial iteration can only improve.
            let Some(i) = best else { break };
            root[..=i].rotate_right(1);
            let cell = root[0].cell;
            if self.max_depth >= 4 && !root[0].vetted && alpha.abs() < HOPELESS / 2 && !self.aborted
            {
                self.pos.play(cell);
                let refutation = self.solve_deepening(self.max_depth.max(6), max_nodes / 16);
                self.pos.undo(cell);
                if let Some(mut line) = refutation {
                    line.insert(0, cell as u8);
                    let score = -(MATE - line.len() as i32);
                    if lost.as_ref().is_none_or(|(_, s)| *s < score) {
                        lost = Some((line, score));
                    }
                    root.remove(0);
                    if let Some(next) = root.first() {
                        report.best = Some(Move(next.cell as u8));
                        report.pv = vec![Move(next.cell as u8)];
                    }
                    continue;
                }
                root[0].vetted = true;
            }
            let score = if complete { alpha } else { unproven(alpha) };
            self.conclude(report, vec![cell as u8], score);
            if self.aborted {
                break;
            }
            report.depth = depth;
            if alpha.abs() > PROVEN {
                break;
            }
            depth += 1;
        }
        if root.is_empty()
            && let Some((line, score)) = lost
        {
            let score = if complete { score } else { unproven(score) };
            self.conclude(report, line, score);
        }
    }
}
