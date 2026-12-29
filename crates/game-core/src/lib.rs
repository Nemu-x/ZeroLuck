//! The contract every ZeroLuck rules engine implements.
//!
//! Engines are pure: no clock, no randomness, no I/O. The UI, the AI, replays
//! and multiplayer all go through the same [`Game`] implementation.

use std::fmt::Debug;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum Player {
    First = 0,
    Second = 1,
}

impl Player {
    pub const fn other(self) -> Self {
        match self {
            Self::First => Self::Second,
            Self::Second => Self::First,
        }
    }
    pub const fn index(self) -> usize {
        self as usize
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Ongoing,
    Win(Player, &'static str),
    Draw(&'static str),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GameError {
    IllegalMove,
    GameOver,
    InvalidData,
}

/// A deterministic, perfect-information, two-player game.
///
/// A `Move` is one atomic action, not necessarily a whole turn: after an action
/// the same player may still be on move (for example, to finish a capture).
/// Callers must read [`Game::current_player`] instead of assuming alternation.
pub trait Game: Clone {
    type Move: Copy + Eq + Debug;
    type Config: Clone + Default;
    type Undo;

    const ID: &'static str;
    const RULESET_VERSION: &'static str;

    fn new(config: Self::Config) -> Self;
    fn current_player(&self) -> Player;
    /// Appends legal actions in a fixed order. Appends nothing once the game is over.
    fn legal_moves(&self, out: &mut Vec<Self::Move>);
    /// Applies an action already known to be legal.
    fn make(&mut self, mv: Self::Move) -> Self::Undo;
    fn unmake(&mut self, undo: Self::Undo);
    fn outcome(&self) -> Outcome;
    /// Identifies a position for repetition and search, ignoring history.
    fn position_key(&self) -> u64;
    /// True if the current position already occurred since the last irreversible action.
    fn is_repeated(&self) -> bool;

    fn encode_move(mv: Self::Move) -> u32;
    fn decode_move(code: u32) -> Option<Self::Move>;
    fn notation(mv: Self::Move) -> String;

    /// Canonical bytes: equal states always give equal bytes.
    fn serialize(&self) -> Vec<u8>;
    /// Must reject malformed input without panicking.
    fn deserialize(data: &[u8]) -> Result<Self, GameError>;

    /// Validates and applies an action. Use this for anything untrusted.
    fn apply(&mut self, mv: Self::Move) -> Result<(), GameError> {
        if self.outcome() != Outcome::Ongoing {
            return Err(GameError::GameOver);
        }
        let mut moves = Vec::new();
        self.legal_moves(&mut moves);
        if !moves.contains(&mv) {
            return Err(GameError::IllegalMove);
        }
        self.make(mv);
        Ok(())
    }

    /// Hash of the full state, history included. Detects desync, not tampering.
    fn state_hash(&self) -> u64 {
        fnv1a(&self.serialize())
    }
}

pub fn fnv1a(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(*b)).wrapping_mul(0x0000_0100_0000_01b3)
    })
}

/// Fixed bit mixer used to derive reproducible Zobrist keys.
pub const fn mix(seed: u64) -> u64 {
    let mut z = seed.wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}
