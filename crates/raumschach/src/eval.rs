//! What a position is worth, and hints for the search.

use crate::board::{
    self, CELLS, KING, PAWN_STEPS, PAWN_TAKES, PROMOTION, bit, bits, pawns_hitting,
};
use crate::weights::WEIGHTS;
use crate::{Kind, Move, QUIET_LIMIT, Raumschach};
use ai_core::{Evaluate, MAX_DEPTH};
use game_core::{Outcome, Player, mix};

/// Cells that are the same place for a piece: files count from the nearer edge, and
/// ranks and levels are interchangeable, because pawns go along both alike.
const PLACES: usize = 45;

// Where each group of weights starts.
const MOBILITY: usize = 7 * PLACES;
const STUCK: usize = MOBILITY + 5;
const NEAR_KING: usize = STUCK + 5;
const CHECKS: usize = NEAR_KING + 5;
const OPEN_KING: usize = CHECKS + 5;
const SHIELD: usize = OPEN_KING + 1;
const WEAK_KING: usize = SHIELD + 1;
const PAWN_THREAT: usize = WEAK_KING + 1;
const THREAT: usize = PAWN_THREAT + 3;
const LOOSE: usize = THREAT + 2;
const PASSED: usize = LOOSE + 3;
const CHAINED: usize = PASSED + 8;
const BLOCKED: usize = CHAINED + 1;
const PAIR: usize = BLOCKED + 1;
const HUNT: usize = PAIR + 1;
const TEMPO: usize = HUNT + 1;
pub const FEATURES: usize = TEMPO + 1;

/// How much each kind counts for the stage of the game, and what both sides have
/// at the start.
const STAGE: [i32; 7] = [0, 1, 1, 1, 2, 4, 0];
pub const FULL_STAGE: i32 = 28;

/// Plain values for exchanges and for the weakest level.
const VALUE: [i32; 7] = [100, 300, 400, 250, 450, 1100, 20_000];

/// Actions without progress from which on the score of an open game fades.
const FADE_FROM: u8 = QUIET_LIMIT - MAX_DEPTH;

static PLACE: [[u8; CELLS]; 2] = {
    let mut table = [[0; CELLS]; 2];
    let mut c = 0;
    while c < CELLS {
        let (x, y, z) = (c % 5, c / 5 % 5, c / 25);
        let file = if x > 2 { 4 - x } else { x };
        let (low, high) = if y < z { (y, z) } else { (z, y) };
        let place = file * 15 + high * (high + 1) / 2 + low;
        table[0][c] = place as u8;
        table[1][CELLS - 1 - c] = place as u8;
        c += 1;
    }
    table
};

/// Cells a pawn of each side could still see an enemy pawn take it from, or meet
/// one on: everything ahead on its own and the two files beside it.
static AHEAD: [[u128; CELLS]; 2] = {
    let mut table = [[0; CELLS]; 2];
    let mut c = 0;
    while c < CELLS {
        let mut o = 0;
        while o < CELLS {
            let near = (o % 5).abs_diff(c % 5) <= 1;
            if near && o != c && o / 5 % 5 >= c / 5 % 5 && o / 25 >= c / 25 {
                table[0][c] |= 1 << o;
            }
            if near && o != c && o / 5 % 5 <= c / 5 % 5 && o / 25 <= c / 25 {
                table[1][c] |= 1 << o;
            }
            o += 1;
        }
        c += 1;
    }
    table
};

fn all_pawn_takes(side: Player, pawns: u128) -> u128 {
    bits(pawns).fold(0, |set, c| set | PAWN_TAKES[side.index()][usize::from(c)])
}

fn steps_to_go(side: Player, cell: u8) -> usize {
    let on = usize::from(cell / 5 % 5 + cell / 25);
    if side == Player::First { 8 - on } else { on }
}

fn distance(a: u8, b: u8) -> i32 {
    let part = |c: u8| [c % 5, c / 5 % 5, c / 25];
    let pairs = part(a).into_iter().zip(part(b));
    pairs
        .map(|(a, b)| i32::from(a.abs_diff(b)))
        .max()
        .unwrap_or(0)
}

impl Raumschach {
    /// How far the game is from its end, from [`FULL_STAGE`] down to 0.
    pub fn stage(&self) -> i32 {
        let sum: i32 = (0..7)
            .map(|k| self.kinds[k].count_ones() as i32 * STAGE[k])
            .sum();
        sum.min(FULL_STAGE)
    }

    /// Calls `add` with the number of a weight and how often it applies, counted
    /// positive for White. The evaluation is the sum, and fitting reads the same.
    pub fn features(&self, mut add: impl FnMut(usize, i32)) {
        let occupied = self.occupied();
        let mut pawn_hits = [0; 2];
        let mut hits = [0; 2];
        let mut minor_hits = [0; 2];
        // First everything each side attacks, then what follows from it.
        let mut reach = [[(0u8, 0u8, 0u128); 24]; 2];
        let mut count = [0usize; 2];
        for side in [Player::First, Player::Second] {
            let me = side.index();
            pawn_hits[me] = all_pawn_takes(side, self.pieces(side, Kind::Pawn));
            hits[me] = pawn_hits[me] | KING[usize::from(self.king(side))];
            for kind in &Kind::ALL[1..6] {
                for from in bits(self.pieces(side, *kind)) {
                    let set = Self::reach(*kind, side, from, occupied);
                    hits[me] |= set;
                    if kind.index() < 4 {
                        minor_hits[me] |= set;
                    }
                    reach[me][count[me]] = (kind.index() as u8, from, set);
                    count[me] += 1;
                }
            }
        }
        for side in [Player::First, Player::Second] {
            let (me, foe) = (side.index(), side.other().index());
            let sign = [1, -1][me];
            let own = self.sides[me];
            let their_king = self.king(side.other());
            let zone = KING[usize::from(their_king)];
            for kind in Kind::ALL {
                for cell in bits(self.pieces(side, kind)) {
                    let place = usize::from(PLACE[me][usize::from(cell)]);
                    add(kind.index() * PLACES + place, sign);
                }
            }
            // From where each kind would give check, on cells it could survive on.
            let lines = [
                board::rook(their_king, occupied),
                board::bishop(their_king, occupied),
                board::unicorn(their_king, occupied),
            ];
            let queen_lines = lines[0] | lines[1] | lines[2];
            let sees = [
                board::KNIGHT[usize::from(their_king)],
                lines[1],
                lines[2],
                lines[0],
                queen_lines,
            ];
            for &(kind, _, set) in &reach[me][..count[me]] {
                let k = usize::from(kind) - 1;
                let free = (set & !own & !pawn_hits[foe]).count_ones() as i32;
                add(MOBILITY + k, sign * free);
                if free <= 2 {
                    add(STUCK + k, sign);
                }
                let near = (set & zone).count_ones() as i32;
                if near != 0 {
                    add(NEAR_KING + k, sign * near);
                }
                let checks = (set & sees[k] & !own & !hits[foe]).count_ones() as i32;
                if checks != 0 {
                    add(CHECKS + k, sign * checks);
                }
            }
            if self.pieces(side, Kind::Queen) != 0 {
                add(OPEN_KING, sign * queen_lines.count_ones() as i32);
            }
            let shield = KING[usize::from(self.king(side))] & own;
            add(SHIELD, sign * shield.count_ones() as i32);
            let covered = reach[foe][..count[foe]]
                .iter()
                .fold(pawn_hits[foe], |set, r| set | r.2);
            let weak = zone & hits[me] & !covered & !self.sides[foe];
            add(WEAK_KING, sign * weak.count_ones() as i32);

            let theirs = |kind: Kind| self.pieces(side.other(), kind);
            let minors = theirs(Kind::Knight) | theirs(Kind::Bishop) | theirs(Kind::Unicorn);
            for (i, set) in [minors, theirs(Kind::Rook), theirs(Kind::Queen)]
                .into_iter()
                .enumerate()
            {
                add(
                    PAWN_THREAT + i,
                    sign * (set & pawn_hits[me]).count_ones() as i32,
                );
            }
            for (i, kind) in [Kind::Rook, Kind::Queen].into_iter().enumerate() {
                add(
                    THREAT + i,
                    sign * (theirs(kind) & minor_hits[me]).count_ones() as i32,
                );
            }
            let loose = self.sides[foe] & hits[me] & !hits[foe];
            let pawns = loose & theirs(Kind::Pawn);
            let pieces = loose & !theirs(Kind::Pawn) & !theirs(Kind::King);
            add(LOOSE, sign * pawns.count_ones() as i32);
            let turn = usize::from(self.side == side);
            add(LOOSE + 1 + turn, sign * pieces.count_ones() as i32);

            let my_pawns = self.pieces(side, Kind::Pawn);
            for pawn in bits(my_pawns) {
                let at = usize::from(pawn);
                if AHEAD[me][at] & theirs(Kind::Pawn) == 0 {
                    add(PASSED + steps_to_go(side, pawn), sign);
                }
                if pawns_hitting(side, pawn) & my_pawns != 0 {
                    add(CHAINED, sign);
                }
                if PAWN_STEPS[me][at] & !occupied == 0 {
                    add(BLOCKED, sign);
                }
            }
            if self.pieces(side, Kind::Bishop).count_ones() > 1 {
                add(PAIR, sign);
            }
            // Against a king with next to nothing left, ours has to come closer.
            if self.sides[foe].count_ones() <= 2 && own.count_ones() > 2 {
                add(HUNT, sign * (4 - distance(self.king(side), their_king)));
            }
        }
        add(TEMPO, [1, -1][self.side.index()]);
    }

    fn score(&self) -> i32 {
        let (mut early, mut late) = (0, 0);
        self.features(|i, n| {
            early += i32::from(WEIGHTS[i][0]) * n;
            late += i32::from(WEIGHTS[i][1]) * n;
        });
        let stage = self.stage();
        let white = (early * stage + late * (FULL_STAGE - stage)) / FULL_STAGE;
        [white, -white][self.side.index()]
    }

    fn faded(&self, score: i32) -> i32 {
        let left = i32::from(QUIET_LIMIT.saturating_sub(self.state.quiet));
        score * left.min(i32::from(MAX_DEPTH)) / i32::from(MAX_DEPTH)
    }

    fn value_at(&self, cell: u8) -> i32 {
        self.piece_at(cell).map_or(0, |(_, k)| VALUE[k.index()])
    }

    /// Whether a capture loses nothing once all takings on the cell are played out,
    /// the cheapest piece first. Either side may stop when going on would cost it.
    fn pays(&self, mv: Move) -> bool {
        let mut on_cell = self.value_at(mv.from);
        let mut gains = [self.value_at(mv.to); 41];
        if gains[0] >= on_cell {
            return true;
        }
        let mut occupied = self.occupied() & !bit(mv.from) | bit(mv.to);
        let mut side = self.side.other();
        let mut last = 0;
        loop {
            let hitting = self.attackers(side, mv.to, occupied) & occupied;
            let cheapest = Kind::ALL
                .into_iter()
                .find(|k| self.kinds[k.index()] & hitting != 0);
            let Some(kind) = cheapest else { break };
            let from = (self.kinds[kind.index()] & hitting).trailing_zeros() as u8;
            occupied &= !bit(from);
            side = side.other();
            if kind == Kind::King && self.attackers(side, mv.to, occupied) & occupied != 0 {
                break;
            }
            last += 1;
            gains[last] = on_cell - gains[last - 1];
            on_cell = VALUE[kind.index()];
        }
        while last > 0 {
            gains[last - 1] = gains[last - 1].min(-gains[last]);
            last -= 1;
        }
        gains[0] >= 0
    }
}

impl Evaluate for Raumschach {
    const HISTORY_BITS: u32 = 14;
    const PASSES: bool = true;

    /// Not with a bare king and pawns, where every move can be a bad one.
    fn pass(&mut self) -> Option<crate::Undo> {
        let men = self.sides[self.side.index()] & !self.pieces(self.side, Kind::Pawn);
        (self.state.checkers == 0 && men.count_ones() > 2).then(|| self.hand_over())
    }

    fn evaluate(&self) -> i32 {
        self.faded(self.score())
    }

    /// Counts pieces and nothing else.
    fn evaluate_simple(&self) -> i32 {
        let of = |side: Player| -> i32 {
            Kind::ALL[..6]
                .iter()
                .map(|k| VALUE[k.index()] * self.pieces(side, *k).count_ones() as i32)
                .sum()
        };
        of(self.side) - of(self.side.other())
    }

    fn search_key(&self) -> u64 {
        if self.state.quiet < FADE_FROM {
            self.state.key
        } else {
            self.state.key ^ mix(0x7175_6965_7400 + u64::from(self.state.quiet))
        }
    }

    /// The most valuable victim by the cheapest piece; quiet moves by how much
    /// better the new cell is.
    fn move_hint(&self, mv: Move) -> i32 {
        let Some((side, kind)) = self.piece_at(mv.from) else {
            return 0;
        };
        let victim = self.value_at(mv.to);
        let promoted = mv.promotion.map_or(0, |k| VALUE[k.index()] - 100);
        if victim + promoted != 0 {
            let gain = victim + promoted;
            let cheap = VALUE[kind.index()].min(2_000);
            return if victim == 0 || self.pays(mv) {
                gain * 8 - cheap
            } else {
                -200
            };
        }
        let worth = |cell: u8| {
            let place = usize::from(PLACE[side.index()][usize::from(cell)]);
            i32::from(WEIGHTS[kind.index() * PLACES + place][0])
        };
        worth(mv.to) - worth(mv.from)
    }

    fn reduction(depth: u8, index: usize) -> u8 {
        match (depth, index) {
            (0..=1, _) | (2, 0..=11) | (_, 0..=3) => 0,
            (2, _) | (_, 4..=11) => 1,
            (3 | 4, _) => 2,
            _ => 3,
        }
    }

    /// Captures that do not lose material, and new queens.
    fn is_noisy(&self, mv: Move) -> bool {
        match mv.promotion {
            Some(kind) => kind == Kind::Queen,
            None => self.cells[usize::from(mv.to)] != 0 && self.pays(mv),
        }
    }

    fn noisy_moves(&self, out: &mut Vec<Move>) {
        if self.state.outcome != Outcome::Ongoing {
            return;
        }
        let from = out.len();
        let mut wanted = self.sides[self.side.other().index()];
        if self.pieces(self.side, Kind::Pawn) != 0 {
            wanted |= PROMOTION[self.side.index()];
        }
        self.push_moves(wanted, &[Kind::Queen], out);
        let mut at = 0;
        out.retain(|mv| {
            at += 1;
            at <= from || self.is_noisy(*mv)
        });
    }

    fn in_check(&self) -> bool {
        self.state.checkers != 0
    }
}
