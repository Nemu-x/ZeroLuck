//! Virtual connections, after Anshelevich's hierarchical search.
//!
//! A *full* connection joins two points even if the opponent moves first, a *semi*
//! connection needs one more stone. Each comes with its carrier, the empty cells it
//! relies on. Two rules build large connections from small ones:
//!
//! * AND: full connections x-z and z-y with disjoint carriers join x and y. The result
//!   is full if z is already a stone, and semi (play z first) if z is empty.
//! * OR: if no cell is common to all of several semi connections between x and y, the
//!   opponent cannot break them all at once, so together they are full.
//!
//! The rules miss some connections, but every one they find is real.

use crate::board::{Board, EMPTY, Geometry, NODES, Set, TOP};

// Larger limits find a little more but slow the search down as much as they help.
const FULLS: usize = 4;
const SEMIS: usize = 8;
const GOAL_SEMIS: usize = 48;
const OR_DEPTH: u32 = 2;
/// Between two empty cells only bridges and adjacency are kept: they are the links of
/// longer chains, while larger connections grow from stones and sides.
const LOOSE_CARRIER: u32 = 2;

/// What `Finder::run` learned about one colour joining its two sides.
#[derive(Debug, Default)]
pub struct Links {
    /// Carrier of a full connection: the colour wins even if the opponent moves.
    pub full: Option<Set>,
    /// Carriers of semi connections with the cell to play first.
    pub semis: Vec<(Set, u8)>,
}

impl Links {
    /// The best cell to play for a win when this colour is on move.
    pub fn key(&self) -> Option<u8> {
        let smallest = self.semis.iter().min_by_key(|(s, _)| s.len());
        smallest.map(|(_, key)| *key)
    }
    /// Cells where the opponent can still stop every known threat.
    pub fn must_play(&self, all: Set) -> Set {
        self.semis.iter().fold(all, |a, (s, _)| a.and(s))
    }
}

#[derive(Default)]
pub struct Finder {
    points: usize,
    fulls: Vec<Vec<Set>>,
    semis: Vec<Vec<(Set, u8)>>,
    touched: Vec<usize>,
    /// Points that have a full connection to a point.
    near: Vec<Vec<u8>>,
    /// The cell of an empty point, or `None` for a group of stones or a side.
    cell: Vec<Option<u8>>,
    /// Waiting full connections by carrier size, so that small ones come first.
    queue: Vec<Vec<(u8, u8, Set)>>,
    goal: usize,
}

impl Finder {
    fn pair(&self, x: u8, y: u8) -> usize {
        usize::from(x.min(y)) * self.points + usize::from(x.max(y))
    }

    /// Point 0 and 1 are the two sides of the colour.
    fn number_points(&mut self, geo: &Geometry, board: &Board, c: u8) -> [u8; NODES] {
        const NONE: u8 = u8::MAX;
        let mut id = [NONE; NODES];
        self.cell.clear();
        self.cell.extend([None, None]);
        let sides = [TOP + 2 * (c - 1), TOP + 2 * c - 1];
        let mut stack = vec![];
        for (i, side) in sides.into_iter().enumerate() {
            id[usize::from(side)] = i as u8;
            for start in 0..geo.count as u8 {
                if board.at(start) == c && geo.ring[usize::from(start)].contains(&side) {
                    stack.push((start, i as u8));
                }
            }
        }
        for start in 0..geo.count as u8 {
            while let Some((s, point)) = stack.pop() {
                if id[usize::from(s)] == NONE {
                    id[usize::from(s)] = point;
                    for n in geo.ring[usize::from(s)] {
                        if usize::from(n) < geo.count && board.at(n) == c {
                            stack.push((n, point));
                        }
                    }
                }
            }
            if id[usize::from(start)] == NONE {
                let point = self.cell.len() as u8;
                if board.at(start) == EMPTY {
                    id[usize::from(start)] = point;
                    self.cell.push(Some(start));
                } else if board.at(start) == c {
                    self.cell.push(None);
                    stack.push((start, point));
                }
            }
        }
        while let Some((s, point)) = stack.pop() {
            id[usize::from(s)] = point;
        }
        id
    }

    /// Finds connections of colour `c`, taking at most `budget` full ones into account.
    pub fn run(&mut self, geo: &Geometry, board: &Board, c: u8, budget: u32) -> Links {
        if board.connected(geo, c) {
            return Links {
                full: Some(Set::default()),
                semis: vec![],
            };
        }
        let id = self.number_points(geo, board, c);
        for pair in self.touched.drain(..) {
            self.fulls[pair].clear();
            self.semis[pair].clear();
        }
        self.points = self.cell.len();
        let pairs = self.points * self.points;
        if self.fulls.len() < pairs {
            self.fulls.resize_with(pairs, Vec::new);
            self.semis.resize_with(pairs, Vec::new);
        }
        self.near.iter_mut().for_each(Vec::clear);
        self.near
            .resize_with(self.points.max(self.near.len()), Vec::new);
        self.queue.iter_mut().for_each(Vec::clear);
        self.queue.resize_with(geo.count + 1, Vec::new);
        self.goal = self.pair(0, 1);

        for a in 0..geo.count {
            let x = id[a];
            if board.cells[a] != EMPTY && board.cells[a] != c {
                continue;
            }
            for n in geo.ring[a] {
                let y = id[usize::from(n)];
                if y != u8::MAX && y != x {
                    self.add_full(x, y, Set::default());
                }
            }
        }
        let mut left = budget;
        let mut size = 0;
        while size < self.queue.len() && left > 0 && self.fulls[self.goal].is_empty() {
            let Some((x, y, carrier)) = self.queue[size].pop() else {
                size += 1;
                continue;
            };
            if !self.fulls[self.pair(x, y)].contains(&carrier) {
                continue;
            }
            left -= 1;
            self.extend(x, y, carrier);
            self.extend(y, x, carrier);
        }
        Links {
            full: self.fulls[self.goal].first().copied(),
            semis: self.semis[self.goal].clone(),
        }
    }

    /// Applies the AND rule to `from`-`via` and every full connection of `via`.
    fn extend(&mut self, from: u8, via: u8, carrier: Set) {
        if via < 2 {
            return; // A path that passes a side can start or end there instead.
        }
        let from_cell = self.cell[usize::from(from)];
        let key = self.cell[usize::from(via)];
        for i in 0..self.near[usize::from(via)].len() {
            let to = self.near[usize::from(via)][i];
            let to_cell = self.cell[usize::from(to)];
            if to == from || to_cell.is_some_and(|c| carrier.has(c)) {
                continue;
            }
            let pair = self.pair(via, to);
            for k in 0..self.fulls[pair].len() {
                let Some(&other) = self.fulls[pair].get(k) else {
                    break;
                };
                if !other.and(&carrier).is_empty() || from_cell.is_some_and(|c| other.has(c)) {
                    continue;
                }
                let mut union = carrier.or(&other);
                if let Some(key) = key {
                    union.insert(key);
                    self.add_semi(from, to, union, key);
                } else {
                    self.add_full(from, to, union);
                }
            }
        }
    }

    fn too_loose(&self, x: u8, y: u8, carrier: &Set) -> bool {
        self.cell[usize::from(x)].is_some()
            && self.cell[usize::from(y)].is_some()
            && carrier.len() > LOOSE_CARRIER
    }

    fn add_full(&mut self, x: u8, y: u8, carrier: Set) {
        let pair = self.pair(x, y);
        if self.too_loose(x, y, &carrier) || self.fulls[pair].iter().any(|f| f.within(&carrier)) {
            return;
        }
        let list = &mut self.fulls[pair];
        if list.is_empty() {
            self.near[usize::from(x)].push(y);
            self.near[usize::from(y)].push(x);
            self.touched.push(pair);
        }
        list.retain(|f| !carrier.within(f));
        if list.len() >= FULLS {
            let (worst, size) = largest(list.iter());
            if size <= carrier.len() {
                return;
            }
            list.swap_remove(worst);
        }
        list.push(carrier);
        self.semis[pair].retain(|(s, _)| !carrier.within(s));
        self.queue[carrier.len() as usize].push((x, y, carrier));
    }

    fn add_semi(&mut self, x: u8, y: u8, carrier: Set, key: u8) {
        let pair = self.pair(x, y);
        if self.too_loose(x, y, &carrier)
            || self.fulls[pair].iter().any(|f| f.within(&carrier))
            || self.semis[pair].iter().any(|(s, _)| s.within(&carrier))
        {
            return;
        }
        self.semis[pair].retain(|(s, _)| !carrier.within(s));
        // The two sides decide the must-play region, so keep more threats there.
        let cap = if pair == self.goal { GOAL_SEMIS } else { SEMIS };
        if self.semis[pair].len() >= cap {
            let (worst, size) = largest(self.semis[pair].iter().map(|(s, _)| s));
            if size <= carrier.len() {
                return;
            }
            self.semis[pair].swap_remove(worst);
        }
        self.touched.push(pair);
        let count = self.semis[pair].len();
        self.semis[pair].push((carrier, key));
        self.or_rule(x, y, carrier, carrier, count, OR_DEPTH);
    }

    /// Joins the newest semi connection with earlier ones until nothing is common.
    fn or_rule(&mut self, x: u8, y: u8, union: Set, common: Set, end: usize, depth: u32) {
        let pair = self.pair(x, y);
        for i in (0..end).rev() {
            let Some(&(other, _)) = self.semis[pair].get(i) else {
                continue;
            };
            let rest = common.and(&other);
            if rest == common {
                continue;
            }
            let all = union.or(&other);
            if rest.is_empty() {
                self.add_full(x, y, all);
            } else if depth > 1 {
                self.or_rule(x, y, all, rest, i, depth - 1);
            }
        }
    }
}

fn largest<'a>(sets: impl Iterator<Item = &'a Set>) -> (usize, u32) {
    let sizes = sets.map(Set::len).enumerate();
    sizes.max_by_key(|(_, n)| *n).expect("a full list")
}
