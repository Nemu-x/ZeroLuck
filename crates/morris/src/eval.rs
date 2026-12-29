use crate::{ADJACENT, MILLS, Morris, bits, milled};
use ai_core::Evaluate;
use game_core::{Game, Player};

/// First-draft weights, chosen by hand. To be tuned by tournaments.
impl Evaluate for Morris {
    fn evaluate(&self) -> i32 {
        let me = self.current_player();
        side_score(self, me) - side_score(self, me.other())
    }
}

fn side_score(g: &Morris, p: Player) -> i32 {
    let (mine, theirs) = (g.pieces(p), g.pieces(p.other()));
    let empty = g.empty();
    let material = mine.count_ones() as i32 + i32::from(g.reserve(p));
    let mut score = material * 100;

    // Points where one more piece closes a mill.
    let mut closing = 0u32;
    for m in MILLS {
        if (mine & m).count_ones() == 2 && theirs & m == 0 {
            closing |= m & empty;
        }
    }
    let in_mill = milled(mine);
    score += MILLS.iter().filter(|m| mine & **m == **m).count() as i32 * 12;

    if g.reserve(p) > 0 || g.flying(p) {
        let threats = closing.count_ones() as i32;
        score += threats * 14 + if threats > 1 { 45 } else { 0 };
    } else {
        // A threat is real only if a piece outside that line can step in.
        let mut ready = 0;
        for spot in bits(closing) {
            for from in bits(ADJACENT[usize::from(spot)] & mine) {
                let after = mine & !(1 << from) | 1 << spot;
                if milled(after) & (1 << spot) != 0 {
                    // Leaving one mill to close another captures every turn.
                    ready += if in_mill & (1 << from) != 0 { 60 } else { 24 };
                    break;
                }
            }
        }
        score += ready;
        for q in bits(mine) {
            let free = (ADJACENT[usize::from(q)] & empty).count_ones() as i32;
            score += if free == 0 { -10 } else { free * 4 };
        }
    }
    score
        + bits(mine)
            .map(|q| ADJACENT[usize::from(q)].count_ones() as i32 * 2)
            .sum::<i32>()
}
