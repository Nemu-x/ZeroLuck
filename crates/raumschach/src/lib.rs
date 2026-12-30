//! Raumschach, Ferdinand Maack's chess in a cube of 5x5x5 cells, ZeroLuck ruleset 1.0.
//!
//! The rules, their sources and the readings chosen where those differ or say
//! nothing are in `docs/games/raumschach.md`.
//!
//! White is [`Player::First`] and moves first.

pub mod board;
pub mod eval;
pub mod weights;

use board::{
    CELLS, KING, KNIGHT, PAWN_STEPS, PAWN_TAKES, PROMOTION, Sliders, between, bit, bits,
    through_both,
};
use game_core::{Game, GameError, Outcome, Player, mix};

/// Actions in a row without a capture or a pawn move after which a game is drawn.
pub const QUIET_LIMIT: u8 = 100;
/// Occurrences of one position that make a draw.
pub const REPETITIONS: u8 = 3;

const VERSION: u8 = 1;
/// In the bytes of a cell, added to the kind of a black piece.
pub const BLACK: u8 = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum Kind {
    Pawn = 1,
    Knight = 2,
    Bishop = 3,
    Unicorn = 4,
    Rook = 5,
    Queen = 6,
    King = 7,
}

impl Kind {
    pub const ALL: [Self; 7] = [
        Self::Pawn,
        Self::Knight,
        Self::Bishop,
        Self::Unicorn,
        Self::Rook,
        Self::Queen,
        Self::King,
    ];
    /// What a pawn can turn into, the usual choice first.
    pub const PROMOTIONS: [Self; 5] = [
        Self::Queen,
        Self::Rook,
        Self::Knight,
        Self::Bishop,
        Self::Unicorn,
    ];

    const fn from_index(i: u8) -> Option<Self> {
        if i == 0 || i > 7 {
            None
        } else {
            Some(Self::ALL[i as usize - 1])
        }
    }
    const fn index(self) -> usize {
        self as usize - 1
    }
    pub const fn letter(self) -> char {
        ['P', 'N', 'B', 'U', 'R', 'Q', 'K'][self.index()]
    }
    /// How many of them each side starts with.
    const fn at_start(self) -> u32 {
        [10, 2, 2, 2, 2, 1, 1][self.index()]
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Move {
    pub from: u8,
    pub to: u8,
    /// Set exactly when a pawn reaches its last rank.
    pub promotion: Option<Kind>,
}

/// What is known about a position besides the pieces.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct State {
    key: u64,
    /// Actions since the last capture or pawn move.
    quiet: u8,
    /// How often the position has occurred, itself included.
    seen: u8,
    /// Pieces giving check to the player on move.
    checkers: u128,
    /// His pieces that must stay on a line with his king.
    pinned: u128,
    outcome: Outcome,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Raumschach {
    /// 0 for an empty cell, else the kind, plus [`BLACK`] for Black.
    cells: [u8; CELLS],
    sides: [u128; 2],
    kinds: [u128; 7],
    side: Player,
    state: State,
    /// Keys of all positions since the start, the present one last.
    history: Vec<u64>,
}

pub struct Undo {
    /// `None` for a turn handed over by [`Raumschach::hand_over`].
    mv: Option<Move>,
    /// The byte that stood on `from` and the one on `to`.
    moved: u8,
    taken: u8,
    state: State,
}

const ZOBRIST: [[u64; CELLS]; 16] = {
    let mut table = [[0; CELLS]; 16];
    let mut i = 0;
    while i < 16 * CELLS {
        table[i / CELLS][i % CELLS] = mix(0x7261_756d_0000 + i as u64);
        i += 1;
    }
    table
};
const SIDE_KEY: u64 = mix(0x7261_756d_ffff);

const START: [(&str, &str, u8); 4] = [
    ("A", "RNKNR", 1),
    ("B", "BUQBU", 1),
    ("D", "UBQUB", 5),
    ("E", "RNKNR", 5),
];

impl Raumschach {
    pub fn piece_at(&self, cell: u8) -> Option<(Player, Kind)> {
        let byte = *self.cells.get(usize::from(cell))?;
        let side = [Player::First, Player::Second][usize::from(byte / BLACK)];
        Kind::from_index(byte % BLACK).map(|kind| (side, kind))
    }
    /// The byte of every cell: 0 if empty, the kind of a white piece, or the kind
    /// plus [`BLACK`].
    pub fn cells(&self) -> &[u8; CELLS] {
        &self.cells
    }
    pub fn pieces(&self, side: Player, kind: Kind) -> u128 {
        self.sides[side.index()] & self.kinds[kind.index()]
    }
    pub fn side(&self, side: Player) -> u128 {
        self.sides[side.index()]
    }
    pub fn occupied(&self) -> u128 {
        self.sides[0] | self.sides[1]
    }
    pub fn king(&self, side: Player) -> u8 {
        self.pieces(side, Kind::King).trailing_zeros() as u8
    }
    /// Actions since the last capture or pawn move.
    pub fn quiet(&self) -> u8 {
        self.state.quiet
    }
    /// The pieces that give check to the player on move.
    pub fn checkers(&self) -> u128 {
        self.state.checkers
    }

    fn sliders(&self, side: Player) -> Sliders {
        let queens = self.pieces(side, Kind::Queen);
        Sliders {
            rooks: self.pieces(side, Kind::Rook) | queens,
            bishops: self.pieces(side, Kind::Bishop) | queens,
            unicorns: self.pieces(side, Kind::Unicorn) | queens,
        }
    }

    /// Pieces of `side` that attack `cell` when `occupied` cells block the lines.
    pub fn attackers(&self, side: Player, cell: u8, occupied: u128) -> u128 {
        let at = usize::from(cell);
        KNIGHT[at] & self.pieces(side, Kind::Knight)
            | KING[at] & self.pieces(side, Kind::King)
            | board::pawns_hitting(side, cell) & self.pieces(side, Kind::Pawn)
            | self.sliders(side).hitting(cell, occupied)
    }

    /// Cells attacked by a piece, whoever stands on them.
    fn reach(kind: Kind, side: Player, from: u8, occupied: u128) -> u128 {
        match kind {
            Kind::Pawn => PAWN_TAKES[side.index()][usize::from(from)],
            Kind::Knight => KNIGHT[usize::from(from)],
            Kind::Bishop => board::bishop(from, occupied),
            Kind::Unicorn => board::unicorn(from, occupied),
            Kind::Rook => board::rook(from, occupied),
            Kind::Queen => board::queen(from, occupied),
            Kind::King => KING[usize::from(from)],
        }
    }

    /// Legal destinations of a piece other than the king. `answer` holds the cells
    /// that end a check, or all of them.
    fn destinations(&self, kind: Kind, from: u8, answer: u128) -> u128 {
        let (me, occupied) = (self.side, self.occupied());
        let mut to = Self::reach(kind, me, from, occupied) & !self.side(me);
        if kind == Kind::Pawn {
            to &= self.side(me.other());
            to |= PAWN_STEPS[me.index()][usize::from(from)] & !occupied;
        }
        to &= answer;
        if to != 0 && self.state.pinned & bit(from) != 0 {
            to &= through_both(self.king(me), from);
        }
        to
    }

    /// Whether the king of the player on move may step to `to`.
    fn king_may(&self, to: u8) -> bool {
        let me = self.side;
        // He no longer shields the cells behind him.
        let occupied = self.occupied() & !self.pieces(me, Kind::King);
        self.attackers(me.other(), to, occupied) == 0
    }

    /// Cells where a piece other than the king ends the present check.
    fn answer_cells(&self) -> u128 {
        let checkers = self.state.checkers;
        match checkers.count_ones() {
            0 => board::ALL,
            1 => checkers | between(self.king(self.side), checkers.trailing_zeros() as u8),
            _ => 0,
        }
    }

    /// Calls `found` with the cell of every piece that can move and its legal
    /// destinations among `wanted`, until `found` returns true.
    fn search_moves(&self, wanted: u128, mut found: impl FnMut(Kind, u8, u128) -> bool) -> bool {
        let answer = self.answer_cells() & wanted;
        if answer != 0 {
            for kind in &Kind::ALL[..6] {
                for from in bits(self.pieces(self.side, *kind)) {
                    let to = self.destinations(*kind, from, answer);
                    if to != 0 && found(*kind, from, to) {
                        return true;
                    }
                }
            }
        }
        let king = self.king(self.side);
        let to = KING[usize::from(king)] & !self.side(self.side) & wanted;
        bits(to).any(|to| self.king_may(to) && found(Kind::King, king, bit(to)))
    }

    fn push_moves(&self, wanted: u128, choices: &[Kind], out: &mut Vec<Move>) {
        let last = PROMOTION[self.side.index()];
        self.search_moves(wanted, |kind, from, set| {
            for to in bits(set) {
                let mv = |promotion| Move {
                    from,
                    to,
                    promotion,
                };
                if kind == Kind::Pawn && last & bit(to) != 0 {
                    out.extend(choices.iter().map(|k| mv(Some(*k))));
                } else {
                    out.push(mv(None));
                }
            }
            false
        });
    }

    fn put(&mut self, cell: u8, byte: u8) {
        let at = usize::from(cell);
        let old = std::mem::replace(&mut self.cells[at], byte);
        for b in [old, byte] {
            if b != 0 {
                self.sides[usize::from(b / BLACK)] ^= bit(cell);
                self.kinds[usize::from(b % BLACK) - 1] ^= bit(cell);
            }
        }
    }

    /// No series of legal moves can end in mate. `tests/dead.rs` proves it by looking
    /// at every position with this material: there is no mate among them.
    fn dead(&self) -> bool {
        let of = |kind: Kind| self.kinds[kind.index()];
        if of(Kind::Pawn) | of(Kind::Queen) != 0 {
            return false;
        }
        match self.sides.map(u128::count_ones) {
            [1 | 2, 1 | 2] => true,
            [3, 1] | [1, 3] => of(Kind::Unicorn) != 0,
            _ => false,
        }
    }

    /// Fills in everything that follows from the pieces and the history.
    fn assess(&mut self) {
        let (me, occupied) = (self.side, self.occupied());
        let king = self.king(me);
        self.state.checkers = self.attackers(me.other(), king, occupied);
        self.state.pinned = self
            .sliders(me.other())
            .pinned(king, occupied, self.side(me));
        self.state.seen = self.occurrences();
        self.state.outcome = if !self.search_moves(board::ALL, |_, _, _| true) {
            if self.state.checkers != 0 {
                Outcome::Win(me.other(), "checkmate")
            } else {
                Outcome::Draw("stalemate")
            }
        } else if self.dead() {
            Outcome::Draw("material")
        } else if self.state.seen >= REPETITIONS {
            Outcome::Draw("repetition")
        } else if self.state.quiet >= QUIET_LIMIT {
            Outcome::Draw("quiet")
        } else {
            Outcome::Ongoing
        };
    }

    /// Lets the other side move twice in a row, which only a search may do.
    fn hand_over(&mut self) -> Undo {
        let undo = Undo {
            mv: None,
            moved: 0,
            taken: 0,
            state: self.state,
        };
        self.state.key ^= SIDE_KEY;
        self.state.quiet += 1;
        self.side = self.side.other();
        self.history.push(self.state.key);
        self.assess();
        undo
    }

    fn occurrences(&self) -> u8 {
        let reversible = usize::from(self.state.quiet) + 1;
        // The same side is on move only at every second entry.
        let same = self.history.iter().rev().take(reversible).step_by(2);
        same.filter(|k| **k == self.state.key)
            .take(usize::from(REPETITIONS))
            .count() as u8
    }

    fn full_key(&self) -> u64 {
        let side = [0, SIDE_KEY][self.side.index()];
        (0..CELLS)
            .filter(|c| self.cells[*c] != 0)
            .fold(side, |k, c| k ^ ZOBRIST[usize::from(self.cells[c])][c])
    }

    /// Builds a position for puzzles, tutorials and tests.
    pub fn from_position(pieces: &[(u8, Player, Kind)], side: Player) -> Result<Self, GameError> {
        let mut cells = [0; CELLS];
        for &(cell, owner, kind) in pieces {
            let place = cells
                .get_mut(usize::from(cell))
                .filter(|c| **c == 0)
                .ok_or(GameError::InvalidData)?;
            *place = kind as u8 + [0, BLACK][owner.index()];
        }
        Self::assemble(&cells, side, 0, None)
    }

    fn assemble(
        cells: &[u8; CELLS],
        side: Player,
        quiet: u8,
        history: Option<Vec<u64>>,
    ) -> Result<Self, GameError> {
        let bad = Err(GameError::InvalidData);
        let known = |b: &u8| *b == 0 || (*b < 16 && Kind::from_index(b % BLACK).is_some());
        if quiet > QUIET_LIMIT || !cells.iter().all(known) {
            return bad;
        }
        let mut game = Self {
            cells: [0; CELLS],
            sides: [0; 2],
            kinds: [0; 7],
            side,
            state: State {
                key: 0,
                quiet,
                seen: 1,
                checkers: 0,
                pinned: 0,
                outcome: Outcome::Ongoing,
            },
            history: vec![],
        };
        for (cell, byte) in cells.iter().enumerate() {
            if *byte != 0 {
                game.put(cell as u8, *byte);
            }
        }
        if !game.possible_men(Player::First) || !game.possible_men(Player::Second) {
            return bad;
        }
        // Whoever has just moved cannot have left his king in check.
        let waiting = game.king(side.other());
        if game.attackers(side, waiting, game.occupied()) != 0 {
            return bad;
        }
        game.state.key = game.full_key();
        game.history = history.unwrap_or_else(|| vec![game.state.key; usize::from(quiet) + 1]);
        if game.history.len() != usize::from(quiet) + 1
            || game.history.last() != Some(&game.state.key)
        {
            return bad;
        }
        game.assess();
        Ok(game)
    }

    /// One king, no more men than ten pawns can turn into, and pawns only where
    /// pawns can get to.
    fn possible_men(&self, side: Player) -> bool {
        let count = |kind| self.pieces(side, kind).count_ones();
        let promoted: u32 = Kind::PROMOTIONS
            .iter()
            .map(|k| count(*k).saturating_sub(k.at_start()))
            .sum();
        let steps_back = PAWN_STEPS[side.other().index()];
        let start_rank = |c: u8| c / 5 % 5 == [0, 4][side.index()];
        count(Kind::King) == 1
            && count(Kind::Pawn) + promoted <= Kind::Pawn.at_start()
            && bits(self.pieces(side, Kind::Pawn)).all(|c| {
                steps_back[usize::from(c)] != 0
                    && !start_rank(c)
                    && PROMOTION[side.index()] & bit(c) == 0
            })
    }
}

impl Game for Raumschach {
    type Move = Move;
    type Config = ();
    type Undo = Undo;

    const ID: &'static str = "raumschach";
    const RULESET_VERSION: &'static str = "1.0";

    fn new((): ()) -> Self {
        let mut men = Vec::with_capacity(40);
        for (level, row, rank) in START {
            let (side, pawns) = if rank == 1 {
                (Player::First, 2)
            } else {
                (Player::Second, 4)
            };
            for (file, letter) in ('a'..='e').zip(row.chars()) {
                let at = |rank| board::cell_at(&format!("{level}{file}{rank}"));
                let kind = Kind::ALL.into_iter().find(|k| k.letter() == letter);
                men.extend(at(rank).zip(kind).map(|(c, k)| (c, side, k)));
                men.extend(at(pawns).map(|c| (c, side, Kind::Pawn)));
            }
        }
        Self::from_position(&men, Player::First).expect("the initial position is valid")
    }

    fn current_player(&self) -> Player {
        self.side
    }

    /// By kind from pawn to king, then by cell. A promotion counts as five moves.
    fn legal_moves(&self, out: &mut Vec<Move>) {
        if self.state.outcome == Outcome::Ongoing {
            self.push_moves(board::ALL, &Kind::PROMOTIONS, out);
        }
    }

    fn make(&mut self, mv: Move) -> Undo {
        let (from, to) = (usize::from(mv.from), usize::from(mv.to));
        let undo = Undo {
            mv: Some(mv),
            moved: self.cells[from],
            taken: self.cells[to],
            state: self.state,
        };
        let placed = mv
            .promotion
            .map_or(undo.moved, |k| k as u8 + undo.moved / BLACK * BLACK);
        self.put(mv.from, 0);
        self.put(mv.to, placed);
        let key = &mut self.state.key;
        *key ^= ZOBRIST[usize::from(undo.moved)][from] ^ SIDE_KEY;
        *key ^= ZOBRIST[usize::from(placed)][to];
        if undo.taken != 0 {
            *key ^= ZOBRIST[usize::from(undo.taken)][to];
        }
        if undo.taken != 0 || undo.moved % BLACK == Kind::Pawn as u8 {
            self.state.quiet = 0;
        } else {
            self.state.quiet += 1;
        }
        self.side = self.side.other();
        self.history.push(self.state.key);
        self.assess();
        undo
    }

    fn unmake(&mut self, undo: Undo) {
        if let Some(mv) = undo.mv {
            self.put(mv.from, undo.moved);
            self.put(mv.to, undo.taken);
        }
        self.side = self.side.other();
        self.state = undo.state;
        self.history.pop();
    }

    fn outcome(&self) -> Outcome {
        self.state.outcome
    }

    fn position_key(&self) -> u64 {
        self.state.key
    }

    fn is_repeated(&self) -> bool {
        self.state.seen > 1
    }

    /// `from | to << 7 | promotion << 14`, where `promotion` is 0 or the kind of
    /// the new piece, 2 (knight) to 6 (queen).
    fn encode_move(mv: Move) -> u32 {
        let promotion = mv.promotion.map_or(0, |k| k as u32);
        u32::from(mv.from) | u32::from(mv.to) << 7 | promotion << 14
    }

    fn decode_move(code: u32) -> Option<Move> {
        let (from, to) = ((code & 127) as u8, (code >> 7 & 127) as u8);
        let promotion = match code >> 14 {
            0 => None,
            k @ 2..=6 => Kind::from_index(k as u8),
            _ => return None,
        };
        let inside = usize::from(from) < CELLS && usize::from(to) < CELLS && from != to;
        inside.then_some(Move {
            from,
            to,
            promotion,
        })
    }

    /// `Bd2-Cd2`, and `Ea4-Ea5=Q` for a promotion.
    fn notation(mv: Move) -> String {
        let mut text = format!("{}-{}", board::cell_name(mv.from), board::cell_name(mv.to));
        if let Some(kind) = mv.promotion {
            text.extend(['=', kind.letter()]);
        }
        text
    }

    fn serialize(&self) -> Vec<u8> {
        let mut out = vec![VERSION, self.side.index() as u8, self.state.quiet];
        out.extend(self.cells);
        // Positions before the last capture or pawn move can never come back.
        let since = self.history.len() - 1 - usize::from(self.state.quiet);
        for key in &self.history[since..] {
            out.extend(key.to_le_bytes());
        }
        out
    }

    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        let bad = GameError::InvalidData;
        let (head, tail) = data.split_at_checked(3 + CELLS).ok_or(bad)?;
        let side = match head[..2] {
            [VERSION, 0] => Player::First,
            [VERSION, 1] => Player::Second,
            _ => return Err(bad),
        };
        let cells = head[3..].try_into().map_err(|_| bad)?;
        let (keys, rest) = tail.as_chunks::<8>();
        if !rest.is_empty() {
            return Err(bad);
        }
        let history = keys.iter().map(|k| u64::from_le_bytes(*k)).collect();
        Self::assemble(&cells, side, head[2], Some(history))
    }
}
