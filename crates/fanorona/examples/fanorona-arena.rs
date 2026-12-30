//! Paired matches between evaluation variants. Reproducible: no clock is used
//! for decisions, only to report the cost of each side.
//!
//! `cargo run --release -p fanorona --example fanorona-arena -- <a> <b> <nodes a> <nodes b> <pairs> [depth] [endgame]`

use ai_core::{Evaluate, Limits, Table, search};
use fanorona::{Fanorona, Move, Undo, Weights, evaluate_with};
use game_core::{Game, GameError, Outcome, Player, mix};
use std::time::{Duration, Instant};

const D: Weights = Weights::DEFAULT;
const VARIANTS: [(&str, Weights); 16] = [
    ("default", D),
    ("material", Weights::MATERIAL),
    (
        "play-out-0",
        Weights {
            capture_turns: 0,
            ..D
        },
    ),
    (
        "play-out-1",
        Weights {
            capture_turns: 1,
            ..D
        },
    ),
    (
        "play-out-3",
        Weights {
            capture_turns: 3,
            ..D
        },
    ),
    ("no-mobility", Weights { mobility: 0, ..D }),
    ("mobility-6", Weights { mobility: 6, ..D }),
    ("no-strong", Weights { strong: 0, ..D }),
    ("no-exposed", Weights { exposed: 0, ..D }),
    ("exposed-40", Weights { exposed: 40, ..D }),
    ("no-simplify", Weights { simplify: 0, ..D }),
    (
        "no-tempo",
        Weights {
            tempo: 0,
            squeezed: 0,
            ..D
        },
    ),
    ("no-pending", Weights { pending: 0, ..D }),
    ("pending-30", Weights { pending: 30, ..D }),
    ("pending-90", Weights { pending: 90, ..D }),
    (
        "budget-20",
        Weights {
            capture_nodes: 20,
            ..D
        },
    ),
];

/// The same game with another evaluation.
#[derive(Clone)]
struct With<const N: usize>(Fanorona);

impl<const N: usize> Game for With<N> {
    type Move = Move;
    type Config = ();
    type Undo = Undo;
    const ID: &'static str = Fanorona::ID;
    const RULESET_VERSION: &'static str = Fanorona::RULESET_VERSION;
    fn new((): ()) -> Self {
        Self(Fanorona::new(()))
    }
    fn current_player(&self) -> Player {
        self.0.current_player()
    }
    fn legal_moves(&self, out: &mut Vec<Move>) {
        self.0.legal_moves(out);
    }
    fn make(&mut self, mv: Move) -> Undo {
        self.0.make(mv)
    }
    fn unmake(&mut self, undo: Undo) {
        self.0.unmake(undo);
    }
    fn outcome(&self) -> Outcome {
        self.0.outcome()
    }
    fn position_key(&self) -> u64 {
        self.0.position_key()
    }
    fn is_repeated(&self) -> bool {
        self.0.is_repeated()
    }
    fn encode_move(mv: Move) -> u32 {
        Fanorona::encode_move(mv)
    }
    fn decode_move(code: u32) -> Option<Move> {
        Fanorona::decode_move(code)
    }
    fn notation(mv: Move) -> String {
        Fanorona::notation(mv)
    }
    fn serialize(&self) -> Vec<u8> {
        self.0.serialize()
    }
    fn deserialize(data: &[u8]) -> Result<Self, GameError> {
        Fanorona::deserialize(data).map(Self)
    }
}

impl<const N: usize> Evaluate for With<N> {
    fn evaluate(&self) -> i32 {
        evaluate_with(&self.0, &VARIANTS[N].1)
    }
}

type Think = fn(&Fanorona, Limits, &mut Table) -> (Move, u64, u8);
fn think<const N: usize>(g: &Fanorona, limits: Limits, table: &mut Table) -> (Move, u64, u8) {
    let r = search(&With::<N>(g.clone()), limits, table, &mut || false);
    (r.best.expect("the game is not over"), r.nodes, r.depth)
}
const THINK: [Think; VARIANTS.len()] = [
    think::<0>,
    think::<1>,
    think::<2>,
    think::<3>,
    think::<4>,
    think::<5>,
    think::<6>,
    think::<7>,
    think::<8>,
    think::<9>,
    think::<10>,
    think::<11>,
    think::<12>,
    think::<13>,
    think::<14>,
    think::<15>,
];

/// A position after a few random turns, the same for both games of a pair.
fn opening(seed: u64) -> Fanorona {
    let mut g = Fanorona::new(());
    let (mut turns, mut step) = (0, 0);
    while turns < 4 {
        let mut moves = Vec::new();
        g.legal_moves(&mut moves);
        let side = g.current_player();
        g.make(moves[mix(seed << 16 | step) as usize % moves.len()]);
        step += 1;
        turns += u8::from(g.current_player() != side);
    }
    g
}

/// Four pieces each on random points, with nothing to capture at first.
fn endgame(seed: u64) -> Fanorona {
    for attempt in 0u64.. {
        let mut sets = [0u64; 2];
        let mut step = seed << 32 | attempt << 8;
        while sets[0].count_ones() + sets[1].count_ones() < 8 {
            let bit = 1 << (mix(step) % 45);
            step += 1;
            if (sets[0] | sets[1]) & bit == 0 {
                sets[usize::from(sets[0].count_ones() == 4)] |= bit;
            }
        }
        let quiet = |side| {
            Fanorona::from_position(sets, side).is_ok_and(|g| {
                let mut moves = Vec::new();
                g.legal_moves(&mut moves);
                matches!(moves.first(), Some(Move::Paika(..)))
            })
        };
        if quiet(Player::First) && quiet(Player::Second) {
            return Fanorona::from_position(sets, Player::First).expect("checked above");
        }
    }
    unreachable!("quiet positions are common")
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let id = |i: usize| {
        VARIANTS
            .iter()
            .position(|v| Some(v.0) == args.get(i).map(String::as_str))
            .unwrap_or_else(|| panic!("variants: {:?}", VARIANTS.map(|v| v.0)))
    };
    let number = |i: usize, default: u64| args.get(i).map_or(default, |a| a.parse().unwrap());
    let ids = [id(0), id(1)];
    let nodes = [number(2, 5_000), number(3, 5_000)];
    let pairs = number(4, 20);
    let max_depth = number(5, 40) as u8;
    let start_from = if args.get(6).is_some_and(|a| a == "endgame") {
        endgame
    } else {
        opening
    };

    let mut result = [0u32; 3];
    let mut spent = [(Duration::ZERO, 0u64, 0u64, 0u64); 2];
    for game in 0..pairs * 2 {
        let a_side = [Player::First, Player::Second][(game % 2) as usize];
        let mut g = start_from(game / 2);
        let mut tables = [Table::new(16), Table::new(16)];
        while g.outcome() == Outcome::Ongoing {
            let who = usize::from(g.current_player() != a_side);
            let limits = Limits {
                max_depth,
                max_nodes: nodes[who],
            };
            let start = Instant::now();
            let (mv, n, depth) = THINK[ids[who]](&g, limits, &mut tables[who]);
            let s = &mut spent[who];
            *s = (
                s.0 + start.elapsed(),
                s.1 + n,
                s.2 + u64::from(depth),
                s.3 + 1,
            );
            g.apply(mv).unwrap();
        }
        match g.outcome() {
            Outcome::Win(p, _) => result[usize::from(p != a_side) * 2] += 1,
            _ => result[1] += 1,
        }
    }
    println!(
        "{} vs {}: +{} ={} -{} in {} games",
        args[0],
        args[1],
        result[0],
        result[1],
        result[2],
        pairs * 2
    );
    for (name, (time, n, depth, moves)) in args.iter().zip(spent) {
        println!(
            "  {name}: {:.1}s, {:.0} knodes/s, mean depth {:.2}",
            time.as_secs_f64(),
            n as f64 / time.as_secs_f64() / 1000.0,
            depth as f64 / moves as f64
        );
    }
}
