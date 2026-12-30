//! Exit forts: can the attackers ever break the shelter of a king on the edge?

use crate::board::{CORNERS, EDGE, THRONE, around, flood, step};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fort {
    /// The king is off the edge, cannot move, or has an attacker in his chamber.
    None,
    /// The chamber is closed, but this many of its wall pieces can be captured.
    Weak(u32),
    /// Nothing the attackers do can open the chamber.
    Solid,
}

/// The attackers are assumed to have unlimited pieces and time, while the king
/// shuffles inside. Walls are proven by a greatest fixpoint: start by trusting
/// every defender, then strike out those that can be captured even though all
/// still trusted ones stand, until nothing changes.
///
/// Shieldwalls need no check. A wall piece on the edge has the chamber next to
/// it or in front of it, so its row can never be closed; and a man supported
/// from the edge stands in front of his supporter, so that row is safe as well.
pub fn inspect(attackers: u128, defenders: u128, king: u128) -> Fort {
    let open = !(attackers | defenders | CORNERS);
    if king & EDGE == 0 || around(king) & (open | CORNERS) == 0 {
        return Fort::None;
    }
    let chamber = flood(king, open);
    let walls = around(chamber);
    if walls & attackers != 0 {
        return Fort::None;
    }
    let walls = walls & defenders;
    let mut firm = defenders;
    loop {
        // Where a capturing piece, or a hostile square standing in for it, can be.
        let hostile = flood(attackers, !(firm | CORNERS)) | CORNERS | THRONE;
        let sandwiched =
            (step(hostile, 0) & step(hostile, 2)) | (step(hostile, 1) & step(hostile, 3));
        let lost = firm & sandwiched;
        if lost == 0 {
            break;
        }
        firm &= !lost;
    }
    match (walls & !firm).count_ones() {
        0 => Fort::Solid,
        weak => Fort::Weak(weak),
    }
}
