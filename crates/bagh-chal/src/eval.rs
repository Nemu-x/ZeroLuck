use crate::{ADJACENT, BaghChal, CORNERS, between, bits, neighbours};
use ai_core::Evaluate;
use game_core::{Game, Player};

/// Points on the rim. A goat there can be jumped only along the rim, or never in a corner.
const EDGES: u32 = 0b11111_10001_10001_10001_11111;

/// Value of the n-th captured goat rises, because the fifth one ends the game.
const CAPTURED: [i32; 6] = [0, 100, 220, 370, 560, 1000];
/// One shut-in tiger is an inconvenience, three are nearly a loss.
const TRAPPED: [i32; 5] = [0, 45, 120, 260, 1000];

/// Hand-chosen weights. The two sides want different things, so each has its own score.
impl Evaluate for BaghChal {
    fn evaluate(&self) -> i32 {
        let score = goat_score(self) - tiger_score(self);
        match self.current_player() {
            Player::First => score,
            Player::Second => -score,
        }
    }
}

/// Captured goats, capture threats and freedom of movement.
fn tiger_score(g: &BaghChal) -> i32 {
    let empty = g.empty();
    let (mut targets, mut steps) = (0u32, 0);
    for t in bits(g.tigers()) {
        steps += (ADJACENT[usize::from(t)] & empty).count_ones() as i32;
        for to in g.jumps(t) {
            targets |= 1 << between(t, to);
        }
    }
    let targets = targets.count_ones() as i32;
    let threat = match g.current_player() {
        // The capture is there for the taking.
        Player::Second if targets > 0 => 70 + targets * 10,
        // Goats can usually answer one threat, but not two.
        Player::First if targets > 1 => 25 + targets * 15,
        _ => targets * 10,
    };
    CAPTURED[usize::from(g.captured())] + threat + steps * 4
}

/// Shut-in tigers, a safe rim and holes only goats can use.
fn goat_score(g: &BaghChal) -> i32 {
    let empty = g.empty();
    let trapped = g.trapped_tigers().count_ones() as usize;

    let mut reach = neighbours(g.tigers()) & empty;
    loop {
        let wider = reach | neighbours(reach) & empty;
        if wider == reach {
            break;
        }
        reach = wider;
    }
    // A hole tigers cannot walk into is a spare move for the goats later on.
    let holes = (empty & !reach).count_ones() as i32;

    let goats = g.goats();
    let rim = (goats & EDGES).count_ones() as i32;
    let corners = (goats & CORNERS).count_ones() as i32;
    TRAPPED[trapped] + holes * 18 + rim * 6 + corners * 4
}
