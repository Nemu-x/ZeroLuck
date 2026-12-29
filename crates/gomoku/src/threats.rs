//! Threat-sequence search: wins where every move of the attacker has to be
//! answered, first by fours alone, then by open threes as well.
//!
//! A win found here is a proof. The attacker's choices are limited to threats,
//! which can only miss wins. The defender gets every reply that does not lose
//! on the spot: the completing cell against a four, and against an open three
//! all of [`Position::defences`] plus every four of their own.

use crate::patterns::{Position, Set};
use crate::search::Searcher;
use game_core::{Game, Player};

/// The moves of a proven win, both sides included.
pub(crate) type Line = Vec<u8>;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Mode {
    Fours,
    Threes,
}

/// Positions with no forced win found up to a given depth.
pub(crate) struct Failures(Vec<u64>);

const DEPTH_BITS: u64 = 63;

impl Failures {
    pub fn new(bits: u32) -> Self {
        Self(vec![0; 1 << bits])
    }
    fn slot(&self, key: u64) -> usize {
        (key >> 6) as usize & (self.0.len() - 1)
    }
    fn known(&self, key: u64, depth: u8) -> bool {
        let e = self.0[self.slot(key)];
        e & !DEPTH_BITS == key & !DEPTH_BITS && e & DEPTH_BITS >= u64::from(depth)
    }
    fn add(&mut self, key: u64, depth: u8) {
        let slot = self.slot(key);
        self.0[slot] = key & !DEPTH_BITS | u64::from(depth).min(DEPTH_BITS);
    }
}

/// Cells of `set`, most interesting first.
pub(crate) fn sorted(pos: &Position, set: Set) -> Vec<usize> {
    let mut cells: Vec<usize> = set.iter().collect();
    cells.sort_by_key(|c| std::cmp::Reverse(pos.interest(*c)));
    cells
}

impl Searcher<'_> {
    /// Looks for a forced win for the player on move, spending at most `budget`
    /// nodes and `depth` attacking moves.
    pub(crate) fn solve(&mut self, mode: Mode, depth: u8, budget: u64) -> Option<Line> {
        self.local_end = self.nodes.saturating_add(budget);
        self.cut = false;
        self.attack(mode, depth)
    }

    /// Like [`Self::solve`], trying short wins first.
    pub(crate) fn solve_deepening(&mut self, depth: u8, budget: u64) -> Option<Line> {
        self.local_end = self.nodes.saturating_add(budget);
        self.cut = false;
        for d in 1..=depth {
            if let Some(line) = self.attack(Mode::Threes, d) {
                return Some(line);
            }
            if self.cut || self.aborted {
                break;
            }
        }
        None
    }

    fn exhausted(&mut self) -> bool {
        self.cut |= self.tick() || self.nodes >= self.local_end;
        self.cut
    }

    fn after(&mut self, cell: usize, next: impl FnOnce(&mut Self) -> Option<Line>) -> Option<Line> {
        self.pos.play(cell);
        let line = next(self);
        self.pos.undo(cell);
        line.map(|mut l| {
            l.insert(0, cell as u8);
            l
        })
    }

    fn attack(&mut self, mode: Mode, depth: u8) -> Option<Line> {
        if self.exhausted() {
            return None;
        }
        let me: Player = self.pos.game().current_player();
        let mine = *self.pos.threats(me);
        let theirs = *self.pos.threats(me.other());
        if let Some(c) = mine.five.first() {
            return Some(vec![c as u8]);
        }
        if let Some(c) = theirs.five.first() {
            if theirs.five.len() > 1 || depth == 0 {
                return None;
            }
            return self.after(c, |s| s.defend(mode, depth - 1));
        }
        if let Some(c) = mine.double.first() {
            return self.after(c, |s| s.defend(mode, 0));
        }
        if depth == 0 {
            return None;
        }
        let salt = if mode == Mode::Fours {
            0
        } else {
            0x5bd1_e995_9e37_79b9
        };
        let key = self.pos.game().position_key() ^ salt;
        if self.table.failures.known(key, depth) {
            return None;
        }
        let mut moves = sorted(&self.pos, mine.four);
        // A three is too slow against an opponent who is ready to make a double.
        if mode == Mode::Threes && theirs.double.is_empty() {
            let quiet = sorted(&self.pos, mine.three);
            moves.extend(quiet.into_iter().filter(|c| !mine.four.contains(*c)));
        }
        for c in moves {
            let line = self.after(c, |s| s.defend(mode, depth - 1));
            if line.is_some() {
                return line;
            }
            if self.cut {
                return None;
            }
        }
        self.table.failures.add(key, depth);
        None
    }

    /// The attacker has just moved. Succeeds only if every reply loses.
    fn defend(&mut self, mode: Mode, depth: u8) -> Option<Line> {
        if self.exhausted() {
            return None;
        }
        let me: Player = self.pos.game().current_player();
        let mine = *self.pos.threats(me);
        let theirs = *self.pos.threats(me.other());
        if !mine.five.is_empty() {
            return None;
        }
        if let Some(c) = theirs.five.first() {
            return self.after(c, |s| s.attack(mode, depth));
        }
        let target = theirs.double.first()?;
        if !mine.double.is_empty() {
            return None;
        }
        let held = self.pos.defences(me.other());
        let mut replies = sorted(&self.pos, held);
        let fours = sorted(&self.pos, mine.four);
        replies.extend(fours.into_iter().filter(|c| !held.contains(*c)));
        if replies.is_empty() {
            replies.push(target);
        }
        let mut longest: Option<Line> = None;
        for c in replies {
            let line = self.after(c, |s| s.attack(mode, depth))?;
            if longest.as_ref().is_none_or(|l| l.len() < line.len()) {
                longest = Some(line);
            }
        }
        longest
    }
}
