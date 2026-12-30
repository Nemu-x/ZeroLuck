//! Static evaluation and the hints that guide the search.

use crate::board::{
    ALL, CORNERS, EDGE, FILE_A, FILE_K, RAYS, RESTRICTED, ROW_1, ROW_11, SQUARES, THRONE, around,
    bit, bits, flood, slide_all, slides, step,
};
use crate::fort::{Fort, inspect};
use crate::weights::{ATTACK, DEFENCE};
use crate::{Core, Move, QUIET_LIMIT, Tafl, strikes};
use ai_core::{Evaluate, MAX_DEPTH};
use game_core::Player::{First, Second};
use game_core::{Game, Player, mix};

/// Squares that mirror into each other share a class: 21 in all.
const CLASSES: usize = 21;
const CLASS_OF: [u8; SQUARES] = {
    let mut table = [0; SQUARES];
    let mut s = 0;
    while s < SQUARES {
        let (row, col) = (s / 11, s % 11);
        // Distance from the centre lines; the larger one picks the triangle row.
        let a = row.abs_diff(5);
        let b = col.abs_diff(5);
        let (low, high) = if a < b { (a, b) } else { (b, a) };
        table[s] = (high * (high + 1) / 2 + low) as u8;
        s += 1;
    }
    table
};
const CLASS_SETS: [u128; CLASSES] = {
    let mut sets = [0; CLASSES];
    let mut s = 0;
    while s < SQUARES {
        sets[CLASS_OF[s] as usize] |= 1 << s;
        s += 1;
    }
    sets
};

const ATTACKER_AT: usize = 0;
const DEFENDER_AT: usize = CLASSES;
const KING_AT: usize = 2 * CLASSES;
const SHAPE: usize = 3 * CLASSES;
pub const FEATURES: usize = GAPS + 2 * GAP_STEPS;
const GAPS: usize = SHAPE + 30;
/// Men missing in a chain: none, one, ... or this many and more.
const GAP_STEPS: usize = 6;
/// What a position looks like, in numbers a weighted sum can use.
pub type Features = [i32; FEATURES];
/// Per side to move, and per feature the value on a full and on an empty board,
/// in sixteenths, positive for the king's side.
pub type Weights = [[[i32; 2]; FEATURES]; 2];

/// Certain within two moves, though not proven by the search.
const FORCED: i32 = 5000;
/// Scores of ordinary positions stay below this.
const CEILING: i32 = 3000;
/// A repetition is one step from the loss of the king's side.
const REPETITION: i32 = 2000;
/// From here on the counter is part of the table key, so that no stored result
/// reaches past the limit. Answers to threats cost no depth, hence twice the depth.
const LATE: u16 = QUIET_LIMIT - 2 * MAX_DEPTH as u16;

const SIDES: [(u128, usize, usize); 4] = [
    (ROW_1, 0, 1),
    (FILE_A, 1, 0),
    (ROW_11, 2, 1),
    (FILE_K, 3, 0),
];

/// Squares between the king and the corners he sees; he must stand on the edge.
fn roads(c: &Core) -> [u128; 4] {
    let king = c.king_set();
    let mut roads = [0; 4];
    if king & EDGE != 0 {
        let occupied = c.occupied();
        let one = slides(c.king, occupied);
        for (road, corner) in roads.iter_mut().zip(bits(one & CORNERS)) {
            *road = one & slides(corner, occupied) & !CORNERS | bit(corner);
        }
    }
    roads
}

/// The free square an attacker must reach to take the king, if just one is left.
fn last_side(c: &Core) -> u128 {
    let king = c.king_set();
    if king & EDGE != 0 {
        return 0;
    }
    let open = around(king) & !(c.attackers | THRONE);
    if open.count_ones() == 1 { open } else { 0 }
}

/// Endings one or two moves away that can be read off the board, for the king's side.
fn forced(c: &Core, one: u128, double: u128, reach: u128) -> Option<i32> {
    match c.side {
        Second if one & CORNERS != 0 => Some(FORCED + 500),
        // From there he sees two corners, and one move blocks only one road.
        Second if one & double != 0 => Some(FORCED),
        Second => None,
        First if last_side(c) & reach != 0 => Some(-FORCED - 500),
        First => {
            let mut open = roads(c).into_iter().filter(|r| *r != 0);
            let first = open.next()?;
            (open.next().is_some() || first & !CORNERS & reach == 0).then_some(FORCED)
        }
    }
}

struct Scan {
    features: Features,
    forced: Option<i32>,
    /// The king can still walk around the attackers to a corner.
    loose: bool,
}

fn scan(c: &Core) -> Scan {
    let mut f = [0; FEATURES];
    let king = c.king_set();
    let occupied = c.occupied();
    let empty = ALL & !occupied;
    let count = |set: u128| set.count_ones() as i32;
    for (i, set) in CLASS_SETS.iter().enumerate() {
        f[ATTACKER_AT + i] = count(c.attackers & set);
        f[DEFENDER_AT + i] = count(c.defenders & set);
    }
    f[KING_AT + usize::from(CLASS_OF[usize::from(c.king)])] = 1;

    let reach = [c.attackers, c.defenders].map(|men| slide_all(men, empty) & !RESTRICTED);
    let one = slides(c.king, occupied);
    let two = slide_all(one | king, empty | king);
    let three = slide_all(two | king, empty | king);
    // Squares that see one corner, and those that see two.
    let (mut lines, mut double) = (0, 0);
    for corner in bits(CORNERS) {
        let line = slides(corner, occupied & !king) & !CORNERS;
        double |= lines & line;
        lines |= line;
    }
    let region = flood(king, ALL & !c.attackers);
    let shut = 4 - count(region & CORNERS);

    let g = &mut f[SHAPE..];
    g[0] = 1;
    // The king's freedom.
    g[1] = count(one).min(16);
    g[2] = count(one & EDGE);
    g[3] = count(one & lines).min(6);
    g[4] = count(one & double).min(3);
    g[5] = count(two & EDGE).min(20);
    g[6] = count(two & lines).min(12);
    g[7] = count(two & double).min(6);
    g[8] = i32::from(three & lines != 0);
    g[9] = i32::from(three & double != 0);
    // Threatened captures.
    let king_side = reach[1] | one;
    g[10] = count(strikes(c, Second) & king_side).min(4);
    g[11] = count(strikes(c, First) & reach[0]).min(4);
    g[12] = shieldwalls(c, Second);
    g[13] = shieldwalls(c, First);
    // The blockade.
    g[14] = shut;
    g[15] = i32::from(shut == 4);
    g[16] = if shut == 4 { count(region) } else { 0 };
    // Diagonal pairs are the links of a chain; a man without neighbours is none.
    let rows = [0, 2].map(|d| step(c.attackers, d));
    let diagonals = rows.map(|row| step(row, 1));
    g[17] = diagonals.into_iter().map(|d| count(c.attackers & d)).sum();
    let near = around(c.attackers) | rows.iter().fold(0, |n, r| n | step(*r, 1) | step(*r, 3));
    g[18] = count(c.attackers & !near);
    // Attackers beyond the king on each side of the board, and ranks and files
    // nobody guards.
    let (row, col) = (c.king / 11, c.king % 11);
    let mut beyond = [0; 4];
    for i in 0..11u8 {
        let rank = count(c.attackers & (ROW_1 << (11 * i)));
        let file = count(c.attackers & (FILE_A << i));
        g[19] += i32::from(rank == 0) + i32::from(file == 0);
        if i != row {
            beyond[usize::from(i > row)] += rank;
        }
        if i != col {
            beyond[2 + usize::from(i > col)] += file;
        }
    }
    g[20] = beyond.into_iter().min().unwrap_or(0).min(8);
    g[21] = beyond.into_iter().map(|n| n.min(5)).sum();
    // Pressure on the king.
    let open = count(around(king) & !(c.attackers | THRONE));
    if king & EDGE == 0 {
        match open {
            0 | 1 => g[22] = 1,
            2 => g[23] = 1,
            3 => g[24] = 1,
            _ => {}
        }
    }
    g[25] = count(around(king) & c.defenders);
    if let Fort::Weak(gaps) = inspect(c.attackers, c.defenders, king) {
        g[26] = 5 - gaps.min(4) as i32;
    }
    g[27] = count(reach[0]);
    g[28] = count(reach[1]);
    // The king is ringed in, whatever the men outside do.
    g[29] = i32::from(region & EDGE == 0);

    // How far each corner is from being sealed, and the corners near the king again.
    let blocked = c.defenders | king | FRAGILE;
    for (i, corner) in bits(CORNERS).enumerate() {
        let gap = missing_men(c, blocked, i);
        f[GAPS + gap] += 1;
        let distance = row.abs_diff(corner / 11) + col.abs_diff(corner % 11);
        f[GAPS + GAP_STEPS + gap] += i32::from(distance < 10);
    }

    Scan {
        features: f,
        forced: forced(c, one, double, reach[0]),
        loose: shut < 4,
    }
}

/// No link of a chain: next to a corner a man can be taken against it.
const FRAGILE: u128 = RESTRICTED | around(CORNERS);

/// The fewest men the attackers must add to cut a corner off from the king with a
/// chain from one edge to the other, diagonal links included. Corners are counted
/// as [`CORNERS`] lists them; [`GAP_STEPS`]` - 1` stands for that many or more.
fn missing_men(c: &Core, blocked: u128, corner: usize) -> usize {
    let (east, north) = (corner & 1 == 1, corner & 2 == 2);
    let from = if north { ROW_11 } else { ROW_1 };
    let goal = if east { FILE_K } else { FILE_A };
    // A chain on the far side of the king would shut him in with the corner. It
    // would have to cross the lines from him away from the corner.
    let away = RAYS[usize::from(c.king)];
    let away = away[if north { 2 } else { 0 }] | away[if east { 3 } else { 1 }];
    let free = ALL & !(blocked | away);
    let men = c.attackers & free;
    let widen = |set: u128| {
        let rows = set | step(set, 0) | step(set, 2);
        rows | step(rows, 1) | step(rows, 3)
    };
    // Everything a chain with `gap` new men can hold.
    let mut held = from & men;
    let mut entry = from & free;
    for gap in 0..GAP_STEPS - 1 {
        loop {
            let next = held | (widen(held) & men);
            if next == held {
                break;
            }
            held = next;
        }
        if held & goal != 0 {
            return gap;
        }
        held |= (widen(held) & free) | entry;
        entry = 0;
    }
    GAP_STEPS - 1
}

/// Edge rows of `p`'s enemies with every front taken by `p`, each with the
/// number of brackets already in place.
fn shieldwalls(c: &Core, p: Player) -> i32 {
    let (mine, theirs) = (c.side_set(p), c.side_set(p.other()));
    let mut score = 0;
    for (edge, inward, along) in SIDES {
        let row = theirs & edge;
        let faced = row & step(mine, (inward + 2) % 4);
        let mut pairs = faced & step(faced, along);
        while pairs != 0 {
            let run = flood(pairs & pairs.wrapping_neg(), row);
            pairs &= !run;
            if run & !faced == 0 {
                let ends = (step(run, along) | step(run, (along + 2) % 4)) & !run;
                score += 1 + 2 * (ends & (mine | CORNERS)).count_ones() as i32;
            }
        }
    }
    score
}

/// Weighted sum for the king's side; the men left on the board blend the two ends.
fn weigh(f: &Features, side: Player, men: i32, weights: &Weights) -> i32 {
    let (mut full, mut bare) = (0, 0);
    for (value, [a, b]) in f.iter().zip(&weights[side.index()]) {
        full += value * a;
        bare += value * b;
    }
    ((full * men + bare * (36 - men)) / (36 * 16)).clamp(-CEILING, CEILING)
}

impl Tafl {
    /// For tuning: the features, and whether the position is still undecided.
    #[doc(hidden)]
    pub fn features(&self) -> (Features, bool) {
        let s = scan(&self.core);
        (s.features, s.forced.is_none())
    }

    /// [`Evaluate::evaluate`] with other weights, to compare them in matches.
    #[doc(hidden)]
    pub fn evaluate_with(&self, weights: &Weights) -> i32 {
        self.weighed(&[weights])
    }

    /// The mean of what several sets of weights say.
    fn weighed(&self, sets: &[&Weights]) -> i32 {
        let c = &self.core;
        let s = scan(c);
        let mut score = s.forced.unwrap_or_else(|| {
            let men = (c.attackers | c.defenders).count_ones() as i32;
            let sum: i32 = sets
                .iter()
                .map(|w| weigh(&s.features, c.side, men, w))
                .sum();
            sum / sets.len() as i32
        });
        // Close to the limit an open game drifts to the draw it will become.
        if s.loose && c.quiet > LATE {
            score = score * i32::from(QUIET_LIMIT - c.quiet) / i32::from(QUIET_LIMIT - LATE);
        }
        if c.side == Second { score } else { -score }
    }
}

impl Evaluate for Tafl {
    /// Takes neither side's part, which an analysis of both needs.
    fn evaluate(&self) -> i32 {
        self.weighed(&[&ATTACK, &DEFENCE])
    }

    /// The sides were tuned apart: what the attackers should fear is not simply
    /// what the king's side should hope for.
    fn evaluate_as(&self, thinker: Player) -> i32 {
        self.evaluate_with(match thinker {
            First => &ATTACK,
            Second => &DEFENCE,
        })
    }

    fn side_salt(thinker: Player) -> u64 {
        match thinker {
            First => 0,
            Second => 0x6b69_6e67,
        }
    }

    /// Men, and how freely the king moves.
    fn evaluate_simple(&self) -> i32 {
        let c = &self.core;
        let one = slides(c.king, c.occupied());
        let men = c.defenders.count_ones() as i32 * 190 - c.attackers.count_ones() as i32 * 100;
        let king = one.count_ones() as i32 * 6 + (one & EDGE).count_ones() as i32 * 25;
        let score = men + king;
        if c.side == Second { score } else { -score }
    }

    fn search_key(&self) -> u64 {
        let quiet = self.core.quiet;
        if quiet < LATE {
            self.core.key
        } else {
            self.core.key ^ mix(0x7175_6965_7400 + u64::from(quiet))
        }
    }

    fn move_hint(&self, mv: Move) -> i32 {
        let c = &self.core;
        let to = bit(mv.to);
        if self.is_noisy(mv) {
            return match () {
                () if mv.from == c.king && to & CORNERS != 0 => 1000,
                () if c.side == First && to & last_side(c) != 0 => 1000,
                () => 100,
            };
        }
        if c.side == First && c.king_set() & EDGE != 0 && roads(c).iter().any(|road| road & to != 0)
        {
            return 200;
        }
        0
    }

    /// With some hundred moves a side most of them can only be glanced at.
    fn reduction(depth: u8, index: usize) -> u8 {
        match (depth, index) {
            (0..=1, _) | (2, 0..=11) | (_, 0..=3) => 0,
            (2, _) | (_, 4..=11) => 1,
            (3 | 4, _) => 2,
            _ => 3,
        }
    }

    /// Captures of men, taking the king and reaching a corner. Each kind ends the
    /// game or takes a man away, so chains are finite. Shieldwalls are left out.
    fn is_noisy(&self, mv: Move) -> bool {
        let c = &self.core;
        let to = bit(mv.to);
        if to & CORNERS != 0 {
            return true;
        }
        if around(to) & c.side_set(c.side.other()) == 0 {
            return false;
        }
        to & strikes(c, c.side) != 0 || (c.side == First && to & last_side(c) != 0)
    }

    fn noisy_moves(&self, out: &mut Vec<Move>) {
        let c = &self.core;
        if c.outcome != game_core::Outcome::Ongoing {
            return;
        }
        let mut goals = strikes(c, c.side);
        if c.side == First {
            goals |= last_side(c);
        } else {
            let to = c.destinations(c.king) & (goals | CORNERS);
            out.extend(bits(to).map(|to| Move { from: c.king, to }));
        }
        goals &= !RESTRICTED;
        let men = if c.side == First {
            c.attackers
        } else {
            c.defenders
        };
        men_to(c, goals, men, out);
    }

    /// The king sees a corner, and the attackers are to move.
    fn in_check(&self) -> bool {
        self.core.side == First && roads(&self.core)[0] != 0
    }

    /// Only a man on the road helps: the king cannot be taken on the edge.
    fn answers(&self, out: &mut Vec<Move>) {
        let c = &self.core;
        let mut open = roads(c).into_iter().filter(|r| *r != 0);
        if let (Some(road), None) = (open.next(), open.next()) {
            men_to(c, road & !RESTRICTED, c.attackers, out);
        }
    }

    /// King moves to a square that sees a corner.
    fn checks(&self, out: &mut Vec<Move>) {
        let c = &self.core;
        if c.side != Second {
            return;
        }
        let open = c.occupied() & !c.king_set();
        let to = slides(c.king, c.occupied()) & EDGE & !strikes(c, Second) & !CORNERS;
        let sees = |s: &u8| slides(*s, open) & CORNERS != 0;
        out.extend(bits(to).filter(sees).map(|to| Move { from: c.king, to }));
    }

    fn repetition_score(&self) -> Option<i32> {
        Some(match self.current_player() {
            First => REPETITION,
            Second => -REPETITION,
        })
    }
}

/// Appends all moves of `men` to the empty squares in `goals`. Looks back from
/// each goal: only the first man on a line can get there.
fn men_to(c: &Core, goals: u128, men: u128, out: &mut Vec<Move>) {
    for to in bits(goals) {
        let from = first_men(to, c.occupied()) & men;
        out.extend(bits(from).map(|from| Move { from, to }));
    }
}

/// The nearest occupied square from `square` in each direction.
fn first_men(square: u8, occupied: u128) -> u128 {
    around(slides(square, occupied) | bit(square)) & occupied & crossing(square)
}
const fn crossing(square: u8) -> u128 {
    (ROW_1 << (11 * (square / 11))) | (FILE_A << (square % 11))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Men missing for a1, k1, a11, k11.
    fn gaps(attackers: &[u8], defenders: &[u8], king: u8) -> [usize; 4] {
        let g = Tafl::from_position(attackers, defenders, king, First).unwrap();
        let c = &g.core;
        let blocked = c.defenders | c.king_set() | FRAGILE;
        [0, 1, 2, 3].map(|i| missing_men(c, blocked, i))
    }
    fn at(name: &str) -> u8 {
        (name[1..].parse::<u8>().unwrap() - 1) * 11 + name.as_bytes()[0] - b'a'
    }

    #[test]
    fn missing_men_counts_the_gaps_in_a_chain() {
        let start = Tafl::new(());
        let men = |set| bits(set).collect::<Vec<u8>>();
        let (a, d) = (men(start.attackers()), men(start.defenders()));
        // d1 and a4 need b3 and c2, and so on around the board.
        assert_eq!(gaps(&a, &d, at("f6")), [2; 4]);
        let sealed = ["a3", "b2", "c1"].map(at);
        assert_eq!(gaps(&sealed, &[], at("f6")), [0, 3, 3, 3]);
        assert_eq!(gaps(&sealed[1..], &[], at("f6"))[0], 1);
        // A defender in the gap: the chain has to go around him.
        assert_eq!(gaps(&sealed[1..], &[at("a3")], at("f6"))[0], 2, "b3, a4");
        // The king between the chain and the corner is not cut off.
        let far = ["a5", "b4", "c3", "d2", "e1"].map(at);
        assert_eq!(gaps(&far, &[], at("f6"))[0], 0);
        assert!(gaps(&far, &[], at("b2"))[0] > 0);
    }
}
