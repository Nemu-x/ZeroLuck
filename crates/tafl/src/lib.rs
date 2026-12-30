//! Copenhagen Hnefatafl 11x11, ZeroLuck ruleset 1.0.
//!
//! Follows <https://aagenielsen.dk/copenhagen_rules.php>; the readings chosen
//! where that page is silent are listed in `docs/games/hnefatafl.md`.
//!
//! The attackers are [`Player::First`] and move first; the king's side is
//! [`Player::Second`].

pub mod board;
pub mod eval;
pub mod fort;
mod weights;

use board::{
    ALL, CORNERS, EDGE, NEIGHBOUR, OFF, RESTRICTED, SIZE, SQUARES, THRONE, THRONE_SQUARE, around,
    bit, bits, reaches, slides, step,
};
use fort::Fort;
use game_core::{Game, GameError, Outcome, Player, mix};

pub const ATTACKERS: u32 = 24;
pub const DEFENDERS: u32 = 12;
/// Actions in a row without a capture after which a game is stopped.
pub const QUIET_LIMIT: u16 = 200;
/// Occurrences of one position that make a repetition perpetual.
pub const REPETITIONS: u8 = 3;

const NO_KING: u8 = OFF;
const VERSION: u8 = 1;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Move {
    pub from: u8,
    pub to: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Piece {
    Attacker = 1,
    Defender = 2,
    King = 3,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Core {
    attackers: u128,
    /// Without the king.
    defenders: u128,
    /// [`NO_KING`] once captured.
    king: u8,
    side: Player,
    quiet: u16,
    /// Index in `history` of the first position after the last capture.
    since: u32,
    /// How often the current position has occurred, itself included.
    seen: u8,
    key: u64,
    outcome: Outcome,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tafl {
    core: Core,
    history: Vec<u64>,
}

pub struct Undo(Core);

const ZOBRIST: [[u64; SQUARES]; 3] = {
    let mut table = [[0; SQUARES]; 3];
    let mut i = 0;
    while i < 3 * SQUARES {
        table[i / SQUARES][i % SQUARES] = mix(0x7461_666c_0000 + i as u64);
        i += 1;
    }
    table
};
const SIDE_KEY: u64 = mix(0x7461_666c_ffff);

fn zobrist(piece: Piece, square: u8) -> u64 {
    ZOBRIST[piece as usize - 1][usize::from(square)]
}

impl Core {
    fn king_set(&self) -> u128 {
        if self.king == NO_KING {
            0
        } else {
            bit(self.king)
        }
    }
    fn occupied(&self) -> u128 {
        self.attackers | self.defenders | self.king_set()
    }
    /// Pieces of a side, the king included.
    fn side_set(&self, p: Player) -> u128 {
        match p {
            Player::First => self.attackers,
            Player::Second => self.defenders | self.king_set(),
        }
    }

    fn full_key(&self) -> u64 {
        let sum = |piece, set| bits(set).fold(0, |k, s| k ^ zobrist(piece, s));
        let side = [0, SIDE_KEY][self.side.index()];
        side ^ sum(Piece::Attacker, self.attackers)
            ^ sum(Piece::Defender, self.defenders)
            ^ sum(Piece::King, self.king_set())
    }

    /// Squares that act as an enemy when a piece of `victim` is sandwiched,
    /// real enemies included.
    fn hostile_to(&self, victim: Player) -> u128 {
        let throne = match victim {
            Player::First => THRONE,
            Player::Second => THRONE & !self.king_set(),
        };
        self.side_set(victim.other()) | CORNERS | throne
    }

    /// Pieces of the side not on move taken by the arrival on `to`, king excluded.
    fn captured_by(&self, to: u8) -> u128 {
        let me = self.side;
        let mine = self.side_set(me);
        let theirs = self.side_set(me.other());
        let hostile = self.hostile_to(me.other());
        let mut taken = 0;
        for (d, victim) in NEIGHBOUR[usize::from(to)].into_iter().enumerate() {
            if victim == OFF || theirs & bit(victim) == 0 {
                continue;
            }
            let beyond = NEIGHBOUR[usize::from(victim)][d];
            if beyond != OFF && hostile & bit(beyond) != 0 {
                taken |= bit(victim);
            }
            if bit(to) & EDGE != 0 {
                taken |= self.shieldwall(to, d, mine, theirs);
            }
        }
        taken & !self.king_set()
    }

    /// The row next to `to` in direction `d`, if `to` brackets it completely.
    fn shieldwall(&self, to: u8, d: usize, mine: u128, theirs: u128) -> u128 {
        // Along an edge exactly one sideways direction leads off the board.
        let table = &NEIGHBOUR[usize::from(to)];
        let inward = match (table[(d + 1) % 4], table[(d + 3) % 4]) {
            (OFF, _) => (d + 3) % 4,
            (_, OFF) => (d + 1) % 4,
            _ => return 0,
        };
        let (mut row, mut at) = (0u128, table[d]);
        while at != OFF && theirs & bit(at) != 0 {
            if mine & bit(NEIGHBOUR[usize::from(at)][inward]) == 0 {
                return 0;
            }
            row |= bit(at);
            at = NEIGHBOUR[usize::from(at)][d];
        }
        let closed = at != OFF && (mine | CORNERS) & bit(at) != 0;
        if closed && row.count_ones() > 1 {
            row
        } else {
            0
        }
    }

    /// Whether the attacker that arrived on `to` closed the last side of the king.
    fn king_taken_by(&self, to: u8) -> bool {
        let around_king = &NEIGHBOUR[usize::from(self.king)];
        around_king.contains(&to)
            && around_king
                .iter()
                .all(|&s| s != OFF && (self.attackers | THRONE) & bit(s) != 0)
    }

    fn destinations(&self, from: u8) -> u128 {
        let to = slides(from, self.occupied());
        if from == self.king {
            to
        } else {
            to & !RESTRICTED
        }
    }

    fn can_move(&self, p: Player) -> bool {
        let pieces = self.side_set(p);
        around(pieces) & !self.occupied() & ALL & !RESTRICTED != 0
            || bits(pieces).any(|s| self.destinations(s) != 0)
    }

    /// Everything the position alone decides. `None` means play goes on.
    fn position_result(&self) -> Option<Outcome> {
        use Player::{First, Second};
        let king = self.king_set();
        if king == 0 {
            return Some(Outcome::Win(First, "captured"));
        }
        if king & CORNERS != 0 {
            return Some(Outcome::Win(Second, "corner"));
        }
        if fort::inspect(self.attackers, self.defenders, king) == Fort::Solid {
            return Some(Outcome::Win(Second, "fort"));
        }
        if !reaches(self.defenders | king, ALL & !self.attackers, EDGE) {
            return Some(Outcome::Win(First, "encircled"));
        }
        if !self.can_move(self.side) {
            return Some(Outcome::Win(self.side.other(), "blocked"));
        }
        None
    }

    fn result(&self) -> Outcome {
        if let Some(outcome) = self.position_result() {
            outcome
        } else if self.seen >= REPETITIONS {
            Outcome::Win(Player::First, "repetition")
        } else if self.quiet < QUIET_LIMIT {
            Outcome::Ongoing
        } else if reaches(self.king_set(), ALL & !self.attackers, CORNERS) {
            Outcome::Draw("quiet")
        } else {
            // A king shut in for this long is only putting off a repetition.
            Outcome::Win(Player::First, "perpetual")
        }
    }
}

impl Tafl {
    pub fn attackers(&self) -> u128 {
        self.core.attackers
    }
    /// The defenders without their king.
    pub fn defenders(&self) -> u128 {
        self.core.defenders
    }
    /// `None` once the king is captured.
    pub fn king(&self) -> Option<u8> {
        (self.core.king != NO_KING).then_some(self.core.king)
    }
    /// Actions since the last capture.
    pub fn quiet(&self) -> u16 {
        self.core.quiet
    }
    pub fn piece_at(&self, square: u8) -> Option<Piece> {
        if usize::from(square) >= SQUARES {
            None
        } else if self.core.attackers & bit(square) != 0 {
            Some(Piece::Attacker)
        } else if self.core.defenders & bit(square) != 0 {
            Some(Piece::Defender)
        } else {
            (self.core.king == square).then_some(Piece::King)
        }
    }

    /// Builds a position for puzzles, tutorials and tests.
    pub fn from_position(
        attackers: &[u8],
        defenders: &[u8],
        king: u8,
        side: Player,
    ) -> Result<Self, GameError> {
        let set = |squares: &[u8]| {
            squares.iter().try_fold(0u128, |set, &s| {
                let fresh = usize::from(s) < SQUARES && set & bit(s) == 0;
                fresh.then(|| set | bit(s)).ok_or(GameError::InvalidData)
            })
        };
        if usize::from(king) >= SQUARES {
            return Err(GameError::InvalidData);
        }
        Self::assemble(set(attackers)?, set(defenders)?, king, side, 0, None)
    }

    fn assemble(
        attackers: u128,
        defenders: u128,
        king: u8,
        side: Player,
        quiet: u16,
        history: Option<Vec<u64>>,
    ) -> Result<Self, GameError> {
        let bad = Err(GameError::InvalidData);
        // A captured king leaves the board right after an attacker's move.
        let king_ok = usize::from(king) < SQUARES || (king == NO_KING && side == Player::Second);
        if !king_ok {
            return bad;
        }
        let mut core = Core {
            attackers,
            defenders,
            king,
            side,
            quiet,
            since: 0,
            seen: 1,
            key: 0,
            outcome: Outcome::Ongoing,
        };
        let men = attackers | defenders;
        if attackers.count_ones() > ATTACKERS
            || defenders.count_ones() > DEFENDERS
            || attackers & defenders != 0
            || men & (!ALL | RESTRICTED | core.king_set()) != 0
            || quiet > QUIET_LIMIT
        {
            return bad;
        }
        core.key = core.full_key();
        let history = history.unwrap_or_else(|| vec![core.key]);
        if history.len() != usize::from(quiet) + 1 || history.last() != Some(&core.key) {
            return bad;
        }
        let mut game = Self { core, history };
        game.core.seen = game.occurrences();
        game.core.outcome = game.core.result();
        Ok(game)
    }

    fn occurrences(&self) -> u8 {
        let tail = &self.history[self.core.since as usize..];
        // The same side is on move only at every second entry.
        let n = tail
            .iter()
            .rev()
            .step_by(2)
            .filter(|k| **k == self.core.key);
        n.take(usize::from(REPETITIONS)).count() as u8
    }
}

impl Game for Tafl {
    type Move = Move;
    type Config = ();
    type Undo = Undo;

    const ID: &'static str = "hnefatafl";
    const RULESET_VERSION: &'static str = "1.0";

    fn new((): ()) -> Self {
        // One quarter of the attackers, then of the defenders, as (row, column).
        const CAMP: [(usize, usize); 6] = [(0, 3), (0, 4), (0, 5), (0, 6), (0, 7), (1, 5)];
        const GUARD: [(usize, usize); 3] = [(3, 5), (4, 5), (4, 4)];
        let turned = |quarter: &[(usize, usize)]| {
            let mut all = vec![];
            for &(mut row, mut col) in quarter {
                for _ in 0..4 {
                    all.push((row * SIZE + col) as u8);
                    (row, col) = (col, SIZE - 1 - row);
                }
            }
            all
        };
        Self::from_position(
            &turned(&CAMP),
            &turned(&GUARD),
            THRONE_SQUARE,
            Player::First,
        )
        .expect("the initial position is valid")
    }

    fn current_player(&self) -> Player {
        self.core.side
    }

    /// The king first, then captures, then the rest, so that a search which
    /// keeps this order for unknown moves starts with the forcing ones.
    fn legal_moves(&self, out: &mut Vec<Move>) {
        let c = &self.core;
        if c.outcome != Outcome::Ongoing {
            return;
        }
        let mut push = |from, set| out.extend(bits(set).map(|to| Move { from, to }));
        let men = match c.side {
            Player::First => c.attackers,
            Player::Second => {
                let to = c.destinations(c.king);
                push(c.king, to & CORNERS);
                push(c.king, to & !CORNERS);
                c.defenders
            }
        };
        let strikes = strikes(c, c.side);
        let mut reach = [0u128; ATTACKERS as usize];
        for (from, reach) in bits(men).zip(&mut reach) {
            *reach = c.destinations(from);
            push(from, *reach & strikes);
        }
        for (from, reach) in bits(men).zip(reach) {
            push(from, reach & !strikes);
        }
    }

    fn make(&mut self, Move { from, to }: Move) -> Undo {
        let undo = Undo(self.core);
        let c = &mut self.core;
        let piece = if from == c.king {
            c.king = to;
            Piece::King
        } else if c.side == Player::First {
            c.attackers ^= bit(from) | bit(to);
            Piece::Attacker
        } else {
            c.defenders ^= bit(from) | bit(to);
            Piece::Defender
        };
        c.key ^= zobrist(piece, from) ^ zobrist(piece, to) ^ SIDE_KEY;
        let taken = c.captured_by(to);
        let victim = match c.side {
            Player::First => {
                c.defenders &= !taken;
                Piece::Defender
            }
            Player::Second => {
                c.attackers &= !taken;
                Piece::Attacker
            }
        };
        for s in bits(taken) {
            c.key ^= zobrist(victim, s);
        }
        let king_taken = c.side == Player::First && c.king_taken_by(to);
        if king_taken {
            c.key ^= zobrist(Piece::King, c.king);
            c.king = NO_KING;
        }
        if taken != 0 || king_taken {
            c.quiet = 0;
            c.since = self.history.len() as u32;
        } else {
            c.quiet += 1;
        }
        c.side = c.side.other();
        self.history.push(c.key);
        self.core.seen = self.occurrences();
        self.core.outcome = self.core.result();
        undo
    }

    fn unmake(&mut self, undo: Undo) {
        self.core = undo.0;
        self.history.pop();
    }

    fn outcome(&self) -> Outcome {
        self.core.outcome
    }

    fn position_key(&self) -> u64 {
        self.core.key
    }

    fn is_repeated(&self) -> bool {
        self.core.seen > 1
    }

    /// `from * 20 + k`, where `k` counts the ten other squares of the row and
    /// then those of the column. All codes are below 2420 and distinct.
    fn encode_move(Move { from, to }: Move) -> u32 {
        let (row, col) = (from / 11, from % 11);
        let (to_row, to_col) = (to / 11, to % 11);
        let k = if row == to_row {
            to_col - u8::from(to_col > col)
        } else {
            10 + to_row - u8::from(to_row > row)
        };
        u32::from(from) * 20 + u32::from(k)
    }

    fn decode_move(code: u32) -> Option<Move> {
        if code >= SQUARES as u32 * 20 {
            return None;
        }
        let (from, k) = ((code / 20) as u8, (code % 20) as u8);
        let (row, col) = (from / 11, from % 11);
        let to = if k < 10 {
            row * 11 + k + u8::from(k >= col)
        } else {
            (k - 10 + u8::from(k - 10 >= row)) * 11 + col
        };
        Some(Move { from, to })
    }

    fn notation(mv: Move) -> String {
        format!("{}-{}", square_name(mv.from), square_name(mv.to))
    }

    fn serialize(&self) -> Vec<u8> {
        let c = &self.core;
        let mut out = vec![VERSION, c.side.index() as u8, c.king];
        out.extend(c.attackers.to_le_bytes());
        out.extend(c.defenders.to_le_bytes());
        out.extend(c.quiet.to_le_bytes());
        // Positions before the last capture can never come back.
        for key in &self.history[c.since as usize..] {
            out.extend(key.to_le_bytes());
        }
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        const HEAD: usize = 37;
        let bad = GameError::InvalidData;
        let (head, tail) = data.split_at_checked(HEAD).ok_or(bad)?;
        if head[0] != VERSION || !tail.len().is_multiple_of(8) {
            return Err(bad);
        }
        let side = match head[1] {
            0 => Player::First,
            1 => Player::Second,
            _ => return Err(bad),
        };
        let set =
            |at: usize| u128::from_le_bytes(head[at..at + 16].try_into().expect("sixteen bytes"));
        let quiet = u16::from_le_bytes([head[35], head[36]]);
        let history = tail
            .chunks_exact(8)
            .map(|c| u64::from_le_bytes(c.try_into().expect("chunks of eight")))
            .collect();
        Self::assemble(set(3), set(19), head[2], side, quiet, Some(history))
    }
}

/// Squares where the arrival of a piece of `p` sandwiches an enemy man.
fn strikes(c: &Core, p: Player) -> u128 {
    let victims = c.side_set(p.other()) & !c.king_set();
    let anvils = c.hostile_to(p.other());
    (0..4).fold(0, |set, d| set | step(step(anvils, d) & victims, d)) & !c.occupied()
}

/// Files a-k, ranks 1-11, attackers' and defenders' camps alike.
pub fn square_name(square: u8) -> String {
    format!("{}{}", char::from(b'a' + square % 11), square / 11 + 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use board::flood;

    #[test]
    fn slides_agree_with_the_set_version() {
        for seed in 0..500u64 {
            let noise = |k| u128::from(mix(seed * 8 + k)) << 64 | u128::from(mix(seed * 8 + k + 1));
            let occupied = noise(0) & noise(2) & ALL;
            for s in 0..SQUARES as u8 {
                let empty = ALL & !occupied & !bit(s);
                assert_eq!(slides(s, occupied), board::slide_all(bit(s), empty));
            }
            let from = noise(4) & noise(6) & occupied;
            let union = bits(from).fold(0, |set, s| set | slides(s, occupied));
            assert_eq!(board::slide_all(from, ALL & !occupied), union);
            assert_eq!(
                reaches(from, ALL & !occupied, CORNERS),
                flood(from, ALL & !occupied) & CORNERS != 0
            );
        }
    }
}
