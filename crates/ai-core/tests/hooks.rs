//! The search hooks of `Evaluate`, on toy games small enough to check by hand.

use ai_core::{Evaluate, Limits, Report, Settings, Table, search, search_with};
use game_core::{Game, GameError, Outcome, Player};

/// `First` makes one quiet move, then `Second` may open a turn of `LENGTH`
/// actions with two choices each. Played out it has far too many lines.
#[derive(Clone)]
struct LongTurn {
    side: Player,
    left: u32,
    moves: u32,
}
const LENGTH: u32 = 40;

impl Game for LongTurn {
    type Move = u8;
    type Config = ();
    type Undo = Self;
    const ID: &'static str = "long-turn";
    const RULESET_VERSION: &'static str = "1";

    fn new((): ()) -> Self {
        Self {
            side: Player::First,
            left: 0,
            moves: 0,
        }
    }
    fn current_player(&self) -> Player {
        self.side
    }
    fn legal_moves(&self, out: &mut Vec<u8>) {
        out.extend([0, 1]);
    }
    fn make(&mut self, mv: u8) -> Self {
        let before = self.clone();
        self.moves = self.moves.wrapping_mul(31).wrapping_add(u32::from(mv) + 1);
        self.left = match self.left {
            0 if self.side == Player::Second => LENGTH,
            0 => 0,
            n => n - 1,
        };
        if self.left == 0 {
            self.side = self.side.other();
        }
        before
    }
    fn unmake(&mut self, undo: Self) {
        *self = undo;
    }
    fn outcome(&self) -> Outcome {
        Outcome::Ongoing
    }
    fn position_key(&self) -> u64 {
        u64::from(self.moves) << 8 | u64::from(self.left)
    }
    fn is_repeated(&self) -> bool {
        false
    }
    fn encode_move(mv: u8) -> u32 {
        u32::from(mv)
    }
    fn decode_move(code: u32) -> Option<u8> {
        (code < 2).then_some(code as u8)
    }
    fn notation(mv: u8) -> String {
        mv.to_string()
    }
    fn serialize(&self) -> Vec<u8> {
        vec![]
    }
    fn deserialize(_: &[u8]) -> Result<Self, GameError> {
        Err(GameError::InvalidData)
    }
}

impl Evaluate for LongTurn {
    fn evaluate(&self) -> i32 {
        (self.moves % 7) as i32
    }
    fn mid_turn(&self) -> bool {
        self.left > 0
    }
    fn is_noisy(&self, _: u8) -> bool {
        self.side == Player::Second
    }
}

fn think<G: Evaluate>(g: &G, max_depth: u8) -> Report<G::Move> {
    let limits = Limits {
        max_depth,
        max_nodes: 100_000,
    };
    search(g, limits, &mut Table::new(10), &mut || false)
}

#[test]
fn a_long_turn_beyond_the_horizon_is_cut() {
    let r = think(&LongTurn::new(()), 1);
    assert_eq!(r.depth, 1, "gave up after {} nodes", r.nodes);
}

/// A token steps between two squares; every return repeats the position. Leaving
/// for good costs the player on move ten points.
#[derive(Clone)]
struct Pendulum<const WORTH: i32> {
    side: Player,
    path: Vec<u8>,
}

impl<const W: i32> Game for Pendulum<W> {
    type Move = u8;
    type Config = ();
    type Undo = Player;
    const ID: &'static str = "pendulum";
    const RULESET_VERSION: &'static str = "1";

    fn new((): ()) -> Self {
        Self {
            side: Player::First,
            path: vec![0],
        }
    }
    fn current_player(&self) -> Player {
        self.side
    }
    fn legal_moves(&self, out: &mut Vec<u8>) {
        match self.path[self.path.len() - 1] {
            0 => out.extend([1]),
            1 => out.extend([0, 2]),
            n => out.push(n + 1),
        }
    }
    fn make(&mut self, mv: u8) -> Player {
        self.path.push(mv);
        let before = self.side;
        self.side = before.other();
        before
    }
    fn unmake(&mut self, undo: Player) {
        self.path.pop();
        self.side = undo;
    }
    fn outcome(&self) -> Outcome {
        Outcome::Ongoing
    }
    fn position_key(&self) -> u64 {
        u64::from(self.path[self.path.len() - 1]) << 1 | self.side as u64
    }
    fn is_repeated(&self) -> bool {
        let n = self.path.len();
        self.path[..n - 1].contains(&self.path[n - 1])
    }
    fn encode_move(mv: u8) -> u32 {
        u32::from(mv)
    }
    fn decode_move(code: u32) -> Option<u8> {
        u8::try_from(code).ok()
    }
    fn notation(mv: u8) -> String {
        mv.to_string()
    }
    fn serialize(&self) -> Vec<u8> {
        vec![]
    }
    fn deserialize(_: &[u8]) -> Result<Self, GameError> {
        Err(GameError::InvalidData)
    }
}

impl<const W: i32> Evaluate for Pendulum<W> {
    /// `Second` is ten points down once the token has left.
    fn evaluate(&self) -> i32 {
        let gone = self.path[self.path.len() - 1] >= 2;
        match self.side {
            Player::First => i32::from(gone) * 10,
            Player::Second => i32::from(gone) * -10,
        }
    }
    fn repetition_score(&self) -> Option<i32> {
        // Positive `W` is what a repetition costs `Second`.
        Some(match self.side {
            Player::First => W,
            Player::Second => -W,
        })
    }
}

#[test]
fn the_game_decides_what_a_repetition_is_worth() {
    // `Second` stands on 1: back to 0 repeats, on to 2 loses ten points.
    fn best<const W: i32>() -> Option<u8> {
        let mut g = Pendulum::<W>::new(());
        g.make(1);
        think(&g, 3).best
    }
    assert_eq!(best::<0>(), Some(0), "worth a draw");
    assert_eq!(best::<50>(), Some(2), "worse than leaving");
}

/// A heap of counters: take one or two, whoever takes the last one loses. Having to
/// move is a burden here, which makes it easy to see whether the search passes.
#[derive(Clone)]
struct Heap<const PASS: bool> {
    left: u8,
    side: Player,
    passed: u32,
}

impl<const P: bool> Game for Heap<P> {
    type Move = u8;
    type Config = ();
    type Undo = Self;
    const ID: &'static str = "heap";
    const RULESET_VERSION: &'static str = "1";

    fn new((): ()) -> Self {
        Self {
            left: 12,
            side: Player::First,
            passed: 0,
        }
    }
    fn current_player(&self) -> Player {
        self.side
    }
    fn legal_moves(&self, out: &mut Vec<u8>) {
        out.extend((1..=2).filter(|n| *n <= self.left));
    }
    fn make(&mut self, mv: u8) -> Self {
        let before = self.clone();
        self.left -= mv;
        self.side = self.side.other();
        self.passed = 0;
        before
    }
    fn unmake(&mut self, undo: Self) {
        *self = undo;
    }
    fn outcome(&self) -> Outcome {
        match self.left {
            0 => Outcome::Win(self.side, "last"),
            _ => Outcome::Ongoing,
        }
    }
    fn position_key(&self) -> u64 {
        u64::from(self.left) << 1 | self.side as u64
    }
    fn is_repeated(&self) -> bool {
        false
    }
    fn encode_move(mv: u8) -> u32 {
        u32::from(mv)
    }
    fn decode_move(code: u32) -> Option<u8> {
        u8::try_from(code).ok()
    }
    fn notation(mv: u8) -> String {
        mv.to_string()
    }
    fn serialize(&self) -> Vec<u8> {
        vec![]
    }
    fn deserialize(_: &[u8]) -> Result<Self, GameError> {
        Err(GameError::InvalidData)
    }
}

impl<const P: bool> Evaluate for Heap<P> {
    const PASSES: bool = P;

    fn evaluate(&self) -> i32 {
        assert!(self.passed < 2, "two passes in a row");
        i32::from(self.left % 5) - 2
    }
    fn pass(&mut self) -> Option<Self> {
        let before = self.clone();
        self.side = self.side.other();
        self.passed += 1;
        Some(before)
    }
}

#[test]
fn passes_are_tried_only_when_asked_for_and_never_twice_running() {
    let with = think(&Heap::<true>::new(()), 6);
    let without = think(&Heap::<false>::new(()), 6);
    assert_ne!(with.nodes, without.nodes);
    // With the switch off, a game that allows passes is searched like any other.
    let mut settings = Settings::new(Limits {
        max_depth: 6,
        max_nodes: 100_000,
    });
    settings.features.passes = false;
    let g = Heap::<true>::new(());
    let off = search_with(&g, &settings, &mut Table::new(10), &mut |_| false);
    assert_eq!(
        (off.nodes, off.score, off.best),
        (without.nodes, without.score, without.best)
    );
}
