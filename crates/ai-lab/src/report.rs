//! JSON and Markdown output.

use crate::arena::{MatchResult, Stats};
use std::fmt::Write;

pub struct Entry {
    pub first: String,
    pub second: String,
    pub result: MatchResult,
}

fn rates(s: &Stats) -> [f64; 5] {
    let per = |a: f64, b: f64| if b > 0.0 { a / b } else { 0.0 };
    [
        per(s.depth as f64, s.moves as f64),
        per(s.nodes as f64, s.seconds),
        per(s.seconds * 1000.0, s.moves as f64),
        per(s.hits as f64 * 100.0, s.probes as f64),
        s.slowest * 1000.0,
    ]
}

/// Engine names come from the command line parser, so they need no escaping.
pub fn json(game: &str, mode: &str, opening_plies: usize, entries: &[Entry]) -> String {
    let mut out = format!(
        "{{\n  \"game\": \"{game}\",\n  \"mode\": \"{mode}\",\n  \"openingPlies\": {opening_plies},\n  \"matches\": ["
    );
    for (i, e) in entries.iter().enumerate() {
        let r = &e.result;
        let (score, error) = r.score();
        let _ = write!(
            out,
            "{}\n    {{\n      \"first\": \"{}\", \"second\": \"{}\",\n      \"games\": {}, \"wins\": {}, \"draws\": {}, \"losses\": {}, \"unfinished\": {},\n      \"score\": {score:.4}, \"error95\": {error:.4}, \"verdict\": \"{}\",\n      \"averageTurns\": {:.1},\n      \"engines\": [",
            if i > 0 { "," } else { "" },
            e.first,
            e.second,
            r.games(),
            r.wins,
            r.draws,
            r.losses,
            r.unfinished,
            r.verdict(),
            r.turns as f64 / f64::from(r.games().max(1)),
        );
        for (j, s) in r.stats.iter().enumerate() {
            let [depth, nps, ms, hits, slowest] = rates(s);
            let _ = write!(
                out,
                "{}\n        {{ \"moves\": {}, \"averageDepth\": {depth:.2}, \"nodes\": {}, \"nodesPerSecond\": {nps:.0}, \"averageMoveMs\": {ms:.3}, \"slowestMoveMs\": {slowest:.3}, \"tableHitPercent\": {hits:.1}, \"illegalMoves\": {}, \"timeouts\": {} }}",
                if j > 0 { "," } else { "" },
                s.moves,
                s.nodes,
                s.illegal,
                s.timeouts,
            );
        }
        out.push_str("\n      ]\n    }");
    }
    out.push_str("\n  ]\n}\n");
    out
}

pub fn markdown(game: &str, mode: &str, opening_plies: usize, entries: &[Entry]) -> String {
    let mut out = format!(
        "Game `{game}`, {mode}, openings of {opening_plies} placements, each played twice with sides swapped.\n\n\
         | First | Second | Games | W / D / L | Score of first (95%) | Verdict |\n\
         | --- | --- | --- | --- | --- | --- |\n"
    );
    for e in entries {
        let r = &e.result;
        let (score, error) = r.score();
        let _ = writeln!(
            out,
            "| {} | {} | {} | {} / {} / {} | {:.1}% ± {:.1} | {} |",
            e.first,
            e.second,
            r.games(),
            r.wins,
            r.draws,
            r.losses,
            score * 100.0,
            error * 100.0,
            r.verdict()
        );
    }
    out.push_str(
        "\n| Engine | Against | Average depth | Nodes/s | Average move | Slowest move | Table hits | Illegal | Timeouts |\n\
         | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n",
    );
    for e in entries {
        for (name, other, s) in [
            (&e.first, &e.second, &e.result.stats[0]),
            (&e.second, &e.first, &e.result.stats[1]),
        ] {
            let [depth, nps, ms, hits, slowest] = rates(s);
            let _ = writeln!(
                out,
                "| {name} | {other} | {depth:.1} | {nps:.0} | {ms:.2} ms | {slowest:.1} ms | {hits:.0}% | {} | {} |",
                s.illegal, s.timeouts
            );
        }
    }
    out
}
