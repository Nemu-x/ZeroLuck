//! Monte Carlo tree search for Hex, with proofs.
//!
//! Playouts fill the board at random but keep bridges, and every cell the winner
//! holds at the end counts as good for the winner (RAVE). Busy tree nodes are studied
//! once: dead and captured cells are filled in, and virtual connections either prove
//! the node or shrink it to the cells that still stop the opponent.
//!
//! The clock is never read here. Without a `stop` that fires, a search is fully
//! determined by the position and its limits.

use crate::board::{Board, EMPTY, Geometry, MAX_CELLS, NODES, Set, colour};
use crate::connect::Finder;
use crate::eval::shortest;
use crate::{Hex, Move};
use ai_core::MATE;
use game_core::{Game, Outcome, Player, mix};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Limits {
    /// Playouts to run.
    pub max_nodes: u64,
    /// Equal seeds give equal searches.
    pub seed: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Report {
    pub best: Option<Move>,
    /// From the point of view of the player on move: -1000 to 1000 for an estimated
    /// result, `MATE` or `-MATE` for a proven one.
    pub score: i32,
    /// Length of the principal line.
    pub depth: u8,
    /// Playouts run.
    pub nodes: u64,
    pub pv: Vec<Move>,
}

#[derive(Clone, Copy, Debug)]
pub struct Tuning {
    /// Visits before a leaf gets children.
    pub expand: u32,
    /// Visits before a node is studied; `u32::MAX` never.
    pub study: u32,
    /// Playouts at which RAVE and real results weigh the same.
    pub rave: f32,
    pub explore: f32,
    pub budget: u32,
    pub bridges: bool,
}

impl Default for Tuning {
    fn default() -> Self {
        Self {
            expand: 10,
            study: 128,
            rave: 1000.0,
            explore: 0.0,
            budget: 3000,
            bridges: true,
        }
    }
}

/// The tree never grows past this many nodes of 28 bytes.
const MAX_TREE: usize = 1 << 20;
/// The stop callback is asked once per this many playouts.
const POLL: u64 = 16;

/// Playouts spent on a position that is already proven lost.
const LOST_CAUSE: u64 = 10_000;

const OPEN: u8 = 0;
/// The player who moved into the node wins, or loses.
const WON: u8 = 1;
const LOST: u8 = 2;

#[derive(Clone, Copy, Default)]
struct Node {
    first: u32,
    visits: u32,
    /// Results and RAVE results for the player who moved into the node.
    wins: u32,
    rave_visits: u32,
    rave_wins: u32,
    /// Index in `fills` plus one once the node was studied.
    fill: u32,
    children: u8,
    cell: u8,
    status: u8,
}

struct Rng(u64);
impl Rng {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (((self.0 >> 32) * n as u64) >> 32) as usize
    }
}

struct Tree {
    geo: Geometry,
    tuning: Tuning,
    root: Board,
    /// Colour on move at the root.
    side: u8,
    nodes: Vec<Node>,
    fills: Vec<[Set; 2]>,
    finder: Finder,
    rng: Rng,
    path: Vec<u32>,
}

impl Tree {
    fn new(game: &Hex, seed: u64, tuning: Tuning) -> Self {
        Self {
            geo: Geometry::new(usize::from(game.size())),
            tuning,
            root: Board::new(game),
            side: colour(game.current_player()),
            nodes: vec![Node::default()],
            fills: vec![],
            finder: Finder::default(),
            // An xorshift state must not be zero.
            rng: Rng(mix(seed ^ game.position_key()) | 1),
            path: vec![],
        }
    }

    fn expand(&mut self, node: u32, board: &Board) {
        let first = self.nodes.len();
        if first + self.geo.count > MAX_TREE {
            return;
        }
        let empty = (0..self.geo.count as u8).filter(|c| board.at(*c) == EMPTY);
        self.nodes.extend(empty.map(|cell| Node {
            cell,
            ..Node::default()
        }));
        let children = (self.nodes.len() - first) as u8;
        let n = &mut self.nodes[node as usize];
        n.first = first as u32;
        n.children = children;
    }

    fn range(&self, node: u32) -> std::ops::Range<usize> {
        let n = &self.nodes[node as usize];
        n.first as usize..n.first as usize + usize::from(n.children)
    }

    /// Studies a node with `c` on move: fills cells in, looks for a proof and keeps
    /// only the moves that can matter. Returns the cell that completes a winning
    /// connection, unless the node is open, lost, or won whatever `c` plays.
    fn study(&mut self, node: u32, board: &mut Board, c: u8) -> Option<u8> {
        let filled = board.fill_in(&self.geo);
        self.fills.push(filled);
        self.nodes[node as usize].fill = self.fills.len() as u32;

        let mine = self.finder.run(&self.geo, board, c, self.tuning.budget);
        if mine.full.is_some() || !mine.semis.is_empty() {
            self.nodes[node as usize].status = LOST;
            return mine.key();
        }
        let theirs = self.finder.run(&self.geo, board, 3 - c, self.tuning.budget);
        if theirs.full.is_some() {
            self.nodes[node as usize].status = WON;
            return None;
        }
        let empty = (0..self.geo.count as u8).filter(|x| board.at(*x) == EMPTY);
        let mut moves = Set::default();
        empty.for_each(|x| moves.insert(x));
        moves = theirs.must_play(moves);
        let dominated = board.dominated(&self.geo, &moves, c);

        if self.nodes[node as usize].children == 0 {
            self.expand(node, board);
        }
        let range = self.range(node);
        let mut kept = range.start;
        for i in range.clone() {
            let mut child = self.nodes[i];
            if moves.has(child.cell) && !dominated.has(child.cell) {
                // Its children were made before the fill-in and may be filled cells.
                child.children = 0;
                self.nodes[kept] = child;
                kept += 1;
            }
        }
        let count = kept - range.start;
        self.nodes[node as usize].children = count as u8;
        if count == 0 && !range.is_empty() {
            self.nodes[node as usize].status = WON;
        }
        None
    }

    fn select(&self, node: u32) -> Option<u32> {
        let parent = &self.nodes[node as usize];
        let log = (parent.visits.max(1) as f32).ln();
        let mut best = (f32::MIN, None);
        for i in self.range(node) {
            let n = &self.nodes[i];
            if n.status == LOST {
                continue;
            }
            let (v, rv) = (n.visits as f32, n.rave_visits as f32);
            // One virtual win and loss keep untried moves near one half.
            let rave = (n.rave_wins as f32 + 1.0) / (rv + 2.0);
            let mut value = rave;
            if n.visits > 0 {
                let weight = (self.tuning.rave / (3.0 * v + self.tuning.rave)).sqrt();
                value = weight * rave + (1.0 - weight) * n.wins as f32 / v;
            }
            value += self.tuning.explore * (log / (v + 1.0)).sqrt();
            if value > best.0 {
                best = (value, Some(i as u32));
            }
        }
        best.1
    }

    /// One playout. Returns false once the root is decided.
    fn simulate(&mut self) -> bool {
        let mut board = self.root.clone();
        let mut side = self.side;
        let mut node = 0u32;
        let mut last = None;
        self.path.clear();
        self.path.push(0);
        let mut winner = None;
        loop {
            let n = self.nodes[node as usize];
            if n.status != OPEN {
                winner = Some(if n.status == WON { 3 - side } else { side });
                break;
            }
            if n.fill > 0 {
                let [a, b] = self.fills[n.fill as usize - 1];
                a.iter().for_each(|c| board.set(c, 1));
                b.iter().for_each(|c| board.set(c, 2));
            } else if n.visits >= self.tuning.study {
                self.study(node, &mut board, side);
                continue;
            }
            if self.nodes[node as usize].children == 0 {
                // The fuller the tree, the more a leaf has to earn its children.
                let crowding = self.nodes.len() * 4 / MAX_TREE;
                if n.visits < self.tuning.expand << crowding && node != 0 {
                    break;
                }
                self.expand(node, &board);
                if self.nodes[node as usize].children == 0 {
                    break;
                }
            }
            let Some(child) = self.select(node) else {
                // Every reply loses.
                self.nodes[node as usize].status = WON;
                continue;
            };
            node = child;
            let cell = self.nodes[node as usize].cell;
            board.set(cell, side);
            last = Some(cell);
            side = 3 - side;
            self.path.push(node);
        }
        let winner = winner.unwrap_or_else(|| self.playout(&mut board, side, last));
        self.back_up(&board, winner);
        self.nodes[0].status == OPEN
    }

    fn back_up(&mut self, board: &Board, winner: u8) {
        for i in (0..self.path.len()).rev() {
            let id = self.path[i];
            // The colour on move at this node.
            let mover = if i % 2 == 0 { self.side } else { 3 - self.side };
            let node = &mut self.nodes[id as usize];
            node.visits += 1;
            node.wins += u32::from(winner != mover);
            let (status, won) = (node.status, u32::from(winner == mover));
            // A winning reply refutes the move that led here.
            if status == WON && i > 0 {
                self.nodes[self.path[i - 1] as usize].status = LOST;
            }
            for child in self.range(id) {
                let n = &mut self.nodes[child];
                if board.at(n.cell) == mover {
                    n.rave_visits += 1;
                    n.rave_wins += won;
                }
            }
        }
    }

    /// Fills the board and returns the winning colour.
    fn playout(&mut self, board: &mut Board, mut side: u8, mut last: Option<u8>) -> u8 {
        let (mut empty, mut at, mut len) = ([0u8; MAX_CELLS], [0u8; NODES], 0);
        for c in 0..self.geo.count as u8 {
            if board.at(c) == EMPTY {
                empty[len] = c;
                at[usize::from(c)] = len as u8;
                len += 1;
            }
        }
        while len > 0 {
            let reply = if self.tuning.bridges {
                last.and_then(|l| self.save_bridge(board, l, side))
            } else {
                None
            };
            let cell = reply.unwrap_or_else(|| empty[self.rng.below(len)]);
            len -= 1;
            let hole = at[usize::from(cell)];
            empty[usize::from(hole)] = empty[len];
            at[usize::from(empty[len])] = hole;
            board.set(cell, side);
            last = Some(cell);
            side = 3 - side;
        }
        if board.connected(&self.geo, 1) { 1 } else { 2 }
    }

    /// If the stone at `last` cut one of two ways between stones of `c`, the other way.
    fn save_bridge(&mut self, board: &Board, last: u8, c: u8) -> Option<u8> {
        let ring = &self.geo.ring[usize::from(last)];
        let start = self.rng.below(6);
        (start..start + 6).find_map(|i| {
            let middle = ring[(i + 1) % 6];
            (board.at(middle) == EMPTY
                && board.at(ring[i % 6]) == c
                && board.at(ring[(i + 2) % 6]) == c)
                .then_some(middle)
        })
    }

    /// The child to play: a proven win, else the most visited move not proven lost.
    fn best_child(&self, node: u32) -> Option<u32> {
        let rank = |i: &usize| {
            let n = &self.nodes[*i];
            let status = match n.status {
                WON => 2,
                OPEN => 1,
                _ => 0,
            };
            (status, n.visits, n.rave_wins, std::cmp::Reverse(*i))
        };
        self.range(node).max_by_key(rank).map(|i| i as u32)
    }

    /// The cell that leaves `side` the fewest stones to add.
    fn shortcut(&self, side: u8) -> u8 {
        let mut board = self.root.clone();
        let empty = (0..self.geo.count as u8).filter(|c| self.root.at(*c) == EMPTY);
        let best = empty.min_by_key(|c| {
            board.set(*c, side);
            let left = shortest(&self.geo, &board, side);
            board.set(*c, EMPTY);
            left
        });
        best.expect("an unfinished game has empty cells")
    }

    fn line(&mut self) -> Vec<Move> {
        if self.nodes[0].visits == 0 {
            // No time at all: the empty cell nearest to the centre.
            let n = self.geo.size as i32;
            let empty = (0..self.geo.count as u8).filter(|c| self.root.at(*c) == EMPTY);
            let centre = empty.min_by_key(|c| {
                let (x, y) = (i32::from(*c) % n * 2 - n + 1, i32::from(*c) / n * 2 - n + 1);
                x * x + y * y + x * y
            });
            return centre.map(|c| to_move(&self.geo, c)).into_iter().collect();
        }
        let (mut node, mut line) = (0, vec![]);
        while let Some(child) = self.best_child(node) {
            let n = &self.nodes[child as usize];
            if node != 0 && n.visits == 0 {
                break;
            }
            line.push(to_move(&self.geo, n.cell));
            node = child;
        }
        line
    }
}

fn to_move(geo: &Geometry, cell: u8) -> Move {
    let size = geo.size as u8;
    Move::Place {
        col: cell % size,
        row: cell / size,
    }
}

/// Under the pie rule the opponent takes a strong first stone, so open with one that
/// is worth about as much to either side. `docs/games/hex.md` tells how they were found.
fn opening(game: &Hex, seed: u64) -> Option<Move> {
    if !game.config().pie() || game.swapped() || game.stones(Player::First) > 0 {
        return None;
    }
    let fair: &[(u8, u8)] = match game.size() {
        7 => &[(0, 6), (1, 1)],
        9 => &[(0, 4), (0, 6), (1, 3)],
        11 => &[(0, 4), (0, 6), (0, 10), (2, 9)],
        13 => &[(0, 2), (0, 9), (0, 12)],
        // The weakest cell of all. The smallest boards have no fair opening.
        _ => &[(0, 0)],
    };
    let pick = mix(seed);
    let (col, row) = fair[(pick >> 1) as usize % fair.len()];
    // The board looks the same after half a turn.
    let last = game.size() - 1;
    Some(if pick & 1 == 0 {
        Move::Place { col, row }
    } else {
        Move::Place {
            col: last - col,
            row: last - row,
        }
    })
}

/// Searches a position. Always names a legal move while the game goes on, however
/// small the limits are.
pub fn search(game: &Hex, limits: Limits, stop: &mut dyn FnMut() -> bool) -> Report {
    if let Some(best) = opening(game, limits.seed) {
        return Report {
            best: Some(best),
            score: 0,
            depth: 1,
            nodes: 0,
            pv: vec![best],
        };
    }
    search_tuned(game, limits, Tuning::default(), stop)
}

#[doc(hidden)]
pub fn search_tuned(
    game: &Hex,
    limits: Limits,
    tuning: Tuning,
    stop: &mut dyn FnMut() -> bool,
) -> Report {
    let mut report = Report {
        best: None,
        score: 0,
        depth: 0,
        nodes: 0,
        pv: vec![],
    };
    if game.outcome() != Outcome::Ongoing {
        return report;
    }
    let mut tree = Tree::new(game, limits.seed, tuning);
    let mut budget = limits.max_nodes;
    if tuning.study != u32::MAX {
        let key = tree.study(0, &mut tree.root.clone(), tree.side);
        if tree.nodes[0].status == LOST {
            // Without a key, or one stone from the end, just take the shortest way home.
            let far = shortest(&tree.geo, &tree.root, tree.side) > 1;
            let cell = key
                .filter(|_| far)
                .unwrap_or_else(|| tree.shortcut(tree.side));
            report.score = MATE;
            report.pv = vec![to_move(&tree.geo, cell)];
        } else if tree.nodes[0].status == WON {
            // Lost against perfect play. Stop a win in one, else set the proof aside
            // and look for the move that leaves the most ways to go wrong.
            report.score = -MATE;
            budget = budget.min(LOST_CAUSE);
            let hopeful = Tuning {
                study: u32::MAX,
                ..tuning
            };
            let side = 3 - tree.side;
            tree = Tree::new(game, limits.seed, hopeful);
            if shortest(&tree.geo, &tree.root, side) == 1 {
                report.pv = vec![to_move(&tree.geo, tree.shortcut(side))];
            }
        }
    }
    if report.pv.is_empty() {
        while report.nodes < budget && !(report.nodes.is_multiple_of(POLL) && stop()) {
            report.nodes += 1;
            if !tree.simulate() {
                break;
            }
        }
        report.pv = tree.line();
        let n = &tree.nodes[0];
        report.score = match n.status {
            _ if report.score != 0 => report.score,
            LOST => MATE,
            WON => -MATE,
            _ if n.visits > 0 => {
                let lost = f64::from(n.wins) / f64::from(n.visits);
                ((1.0 - 2.0 * lost) * 1000.0) as i32
            }
            _ => 0,
        };
    }
    if game.can_swap() && report.score < 0 {
        // The position after a swap is this one in a mirror with the sides exchanged,
        // so its value is exactly the opposite.
        report.score = -report.score;
        report.pv = vec![Move::Swap];
    }
    report.best = report.pv.first().copied();
    report.depth = report.pv.len() as u8;
    report
}
