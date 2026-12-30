//! What the contract in `game-core` promises, checked for every game with random
//! games and random bytes. A failure is shrunk to the shortest game that shows it.

use catalog::{GAMES, Playable};
use game_core::{GameError, Outcome};
use proptest::prelude::*;
use proptest::sample::Index;

const PLIES: usize = 120;

fn legal<G: Playable>(game: &G) -> Vec<G::Move> {
    let mut moves = Vec::new();
    game.legal_moves(&mut moves);
    moves
}

fn start<G: Playable>(variant: Index) -> G {
    G::new(variant.get(G::VARIANTS).1.clone())
}

/// Plays until the choices or the game end.
fn play<G: Playable>(game: &mut G, choices: &[Index]) {
    for choice in choices {
        let moves = legal(game);
        if moves.is_empty() {
            return;
        }
        game.make(*choice.get(&moves));
    }
}

/// Everything about a position that a player or another device could notice.
fn seen<G: Playable>(game: &G) -> impl PartialEq + std::fmt::Debug + use<G> {
    (
        game.serialize(),
        game.position_key(),
        game.is_repeated(),
        game.current_player(),
        game.outcome(),
        game.view(),
        legal(game)
            .into_iter()
            .map(G::encode_move)
            .collect::<Vec<_>>(),
    )
}

fn whole_game<G: Playable>(
    variant: Index,
    choices: &[Index],
    foreign: u32,
) -> Result<(), TestCaseError> {
    let mut game: G = start(variant);
    let mut undos = Vec::new();
    for choice in choices {
        let before = seen(&game);
        let moves = legal(&game);
        prop_assert_eq!(moves.is_empty(), game.outcome() != Outcome::Ongoing);

        let mut codes: Vec<_> = moves.iter().map(|m| G::encode_move(*m)).collect();
        for (mv, code) in moves.iter().zip(&codes) {
            prop_assert_eq!(G::decode_move(*code), Some(*mv));
            prop_assert!(!G::notation(*mv).is_empty());
        }

        // Anything else is refused and changes nothing.
        if let Some(mv) = G::decode_move(foreign).filter(|mv| !moves.contains(mv)) {
            let refused = if moves.is_empty() {
                GameError::GameOver
            } else {
                GameError::IllegalMove
            };
            prop_assert_eq!(game.apply(mv), Err(refused));
            prop_assert_eq!(&seen(&game), &before);
        }

        // Another device that gets the bytes sees the same position.
        let copy = G::deserialize(&game.serialize());
        prop_assert!(copy.is_ok());
        prop_assert_eq!(&seen(&copy.unwrap()), &before);

        codes.sort_unstable();
        codes.dedup();
        prop_assert_eq!(codes.len(), moves.len());

        if moves.is_empty() {
            break;
        }
        let mv = *choice.get(&moves);
        undos.push((game.make(mv), before));
    }
    while let Some((undo, before)) = undos.pop() {
        game.unmake(undo);
        prop_assert_eq!(seen(&game), before);
    }
    Ok(())
}

/// Bytes are refused, or they are a position that can be played on from.
fn any_bytes<G: Playable>(bytes: &[u8], choices: &[Index]) -> Result<(), TestCaseError> {
    if let Ok(mut game) = G::deserialize(bytes) {
        prop_assert_eq!(game.serialize(), bytes, "two spellings of one position");
        let _ = seen(&game);
        play(&mut game, choices);
        let _ = seen(&game);
    }
    Ok(())
}

fn damaged<G: Playable>(
    variant: Index,
    choices: &[Index],
    damage: &[(Index, u8)],
    cut: Option<Index>,
) -> Result<(), TestCaseError> {
    let mut game: G = start(variant);
    play(&mut game, choices);
    let mut bytes = game.serialize();
    for (at, value) in damage {
        let at = at.index(bytes.len());
        bytes[at] = *value;
    }
    if let Some(cut) = cut {
        bytes.truncate(cut.index(bytes.len() + 1));
    }
    any_bytes::<G>(&bytes, choices)
}

fn choices(most: usize) -> impl Strategy<Value = Vec<Index>> {
    prop::collection::vec(any::<Index>(), 0..most)
}

/// Mostly small, as real codes are, but also anything.
fn code() -> impl Strategy<Value = u32> {
    prop_oneof![0..2_000u32, any::<u32>()]
}

macro_rules! games {
    ($($name:ident: $game:ty,)*) => {
        $(mod $name {
            use super::*;
            proptest! {
                #![proptest_config(ProptestConfig {
                    cases: 1000,
                    failure_persistence: None,
                    ..ProptestConfig::default()
                })]

                #[test]
                fn games_keep_the_contract(v: Index, c in choices(PLIES), foreign in code()) {
                    whole_game::<$game>(v, &c, foreign)?;
                }

                #[test]
                fn random_bytes_are_harmless(bytes: Vec<u8>, c in choices(20)) {
                    any_bytes::<$game>(&bytes, &c)?;
                }

                #[test]
                fn damaged_positions_are_harmless(
                    v: Index,
                    c in choices(PLIES),
                    damage in prop::collection::vec(any::<(Index, u8)>(), 0..4),
                    cut: Option<Index>,
                ) {
                    damaged::<$game>(v, &c, &damage, cut)?;
                }
            }
        })*

        #[test]
        fn no_game_is_left_out() {
            use game_core::Game;
            let tested = [$(<$game>::ID),*];
            assert_eq!(GAMES.iter().map(|g| g.id()).collect::<Vec<_>>(), tested);
        }
    };
}

games! {
    morris: ::morris::Morris,
    twelve_mens_morris: ::morris::TwelveMorris,
    bagh_chal: ::bagh_chal::BaghChal,
    gomoku: ::gomoku::Gomoku,
    hex: ::hex::Hex,
    fanorona: ::fanorona::Fanorona,
    hnefatafl: ::tafl::Tafl,
    raumschach: ::raumschach::Raumschach,
}
