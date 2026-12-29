//! Fixed-size transposition table.

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Bound {
    Empty,
    Exact,
    Lower,
    Upper,
}

#[derive(Clone, Copy)]
pub(crate) struct Entry {
    /// High half of the key; the low half is mostly covered by the slot index.
    check: u32,
    pub score: i32,
    pub mv: u32,
    pub depth: u8,
    pub bound: Bound,
    age: u8,
}

pub struct Table {
    entries: Vec<Entry>,
    age: u8,
}

impl Table {
    /// Allocates `2^bits` entries of 16 bytes (at least two entries).
    pub fn new(bits: u32) -> Self {
        let empty = Entry {
            check: 0,
            score: 0,
            mv: 0,
            depth: 0,
            bound: Bound::Empty,
            age: 0,
        };
        Self {
            entries: vec![empty; 1 << bits.max(1)],
            age: 0,
        }
    }

    /// Size as the power of two given to [`Table::new`].
    pub fn bits(&self) -> u32 {
        self.entries.len().trailing_zeros()
    }

    /// Marks the start of a search, so entries of earlier searches give way.
    pub(crate) fn next_search(&mut self) {
        self.age = self.age.wrapping_add(1);
    }

    fn slots(&self, key: u64) -> [usize; 2] {
        let i = key as usize & (self.entries.len() - 1);
        [i, i ^ 1]
    }

    pub(crate) fn get(&self, key: u64) -> Option<Entry> {
        self.slots(key)
            .map(|i| self.entries[i])
            .into_iter()
            .find(|e| e.bound != Bound::Empty && e.check == (key >> 32) as u32)
    }

    pub(crate) fn put(&mut self, key: u64, score: i32, mv: u32, depth: u8, bound: Bound) {
        let entry = Entry {
            check: (key >> 32) as u32,
            score,
            mv,
            depth,
            bound,
            age: self.age,
        };
        let slots = self.slots(key);
        for i in slots {
            let old = self.entries[i];
            if old.bound != Bound::Empty && old.check == entry.check {
                if depth >= old.depth || bound == Bound::Exact || old.age != self.age {
                    self.entries[i] = entry;
                }
                return;
            }
        }
        // Give up the slot worth least: empty, then stale, then shallow.
        let worth = |i: usize| {
            let e = &self.entries[i];
            (e.bound != Bound::Empty, e.age == self.age, e.depth)
        };
        let [a, b] = slots;
        let out = if worth(b) < worth(a) { b } else { a };
        self.entries[out] = entry;
    }
}
