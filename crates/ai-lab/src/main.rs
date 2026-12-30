//! Tournaments and benchmarks for the ZeroLuck AI.

mod arena;
mod calibrate;
mod engine;
mod ladder;
mod report;

use ai_core::Level;
use arena::{openings, parallel, play, play_match};
use engine::{Engine, Mode};
use game_core::{Game, Outcome};
use morris::{MorrisGame, Nine, Twelve, Variant};
use std::process::ExitCode;

const USAGE: &str = "\
Usage: ai-lab match FIRST SECOND [options]   paired games between two engines
       ai-lab levels [options]               every level against the next one
       ai-lab bench [ENGINE...] [options]    search fixed positions, default depth 8
       ai-lab dump ENGINE [options]          self-play positions as CSV, to fit weights
       ai-lab GAME match FIRST SECOND [options]   any game, each side counted
       ai-lab GAME levels [options]               every level against the next one
       ai-lab GAME calibrate [LEVEL] [options]    fit the scale of the analysis

The last three are for the games on the website. They count the sides separately,
take --pairs, --plies, --skip, --threads and --variant, and run without a clock
unless --time-scale is given. The others are for the Morris games, see --game.

  --game ID         morris (default) or twelve-mens-morris
  --variant NAME    only this rule variant (default: all in turn)
  --pairs N         openings, each played twice (default 50)
  --plies N         placements per opening (default 4)
  --skip N          leave out the first N openings (default 0)
  --threads N       default 4
  --nodes N         same node limit for both (default 20000)
  --node-scale F    each engine's own node limit times F
  --time MS         same time limit for both
  --time-scale F    each engine's own time budget times F
  --json FILE       also write the result as JSON
  --md FILE         also write the result as Markdown";

struct Args {
    game: String,
    variant: Option<String>,
    names: Vec<String>,
    pairs: usize,
    plies: usize,
    skip: usize,
    threads: usize,
    mode: Option<Mode>,
    json: Option<String>,
    md: Option<String>,
}

fn parse(args: impl Iterator<Item = String>) -> Result<Args, String> {
    let mut a = Args {
        game: Nine::ID.to_owned(),
        variant: None,
        names: vec![],
        pairs: 50,
        plies: 4,
        skip: 0,
        threads: 4,
        mode: None,
        json: None,
        md: None,
    };
    let mut args = args;
    while let Some(arg) = args.next() {
        if !arg.starts_with("--") {
            a.names.push(arg);
            continue;
        }
        let value = args.next().ok_or(format!("{arg} needs a value"))?;
        let bad = || format!("bad value for {arg}: {value}");
        let whole = || value.parse::<usize>().map_err(|_| bad());
        let positive = || match value.parse::<f64>() {
            Ok(v) if v > 0.0 && v.is_finite() => Ok(v),
            _ => Err(bad()),
        };
        match arg.as_str() {
            "--game" => a.game = value,
            "--variant" => a.variant = Some(value),
            "--pairs" => a.pairs = whole()?.max(1),
            "--plies" => a.plies = whole()?.min(8),
            "--skip" => a.skip = whole()?,
            "--threads" => a.threads = whole()?.max(1),
            "--nodes" => a.mode = Some(Mode::Nodes(whole()?.max(1) as u64)),
            "--node-scale" => a.mode = Some(Mode::NodeScale(positive()?)),
            "--time" => a.mode = Some(Mode::Time(positive()?)),
            "--time-scale" => a.mode = Some(Mode::TimeScale(positive()?)),
            "--json" => a.json = Some(value),
            "--md" => a.md = Some(value),
            _ => return Err(format!("unknown option {arg}")),
        }
    }
    Ok(a)
}

fn describe(mode: Mode) -> String {
    match mode {
        Mode::Nodes(n) => format!("{n} nodes per move"),
        Mode::NodeScale(f) => format!("own node limits x {f}"),
        Mode::Time(ms) => format!("{ms} ms per move"),
        Mode::TimeScale(f) => format!("own time budgets x {f}"),
    }
}

/// Returns false if an engine broke the rules.
fn tournament<V: Variant>(args: &Args, matches: &[(String, String)]) -> Result<bool, String> {
    let mode = args.mode.unwrap_or(Mode::Nodes(20_000));
    let mut list = openings::<V>(args.skip + args.pairs, args.plies);
    if list.len() < args.skip + args.pairs {
        return Err(format!("only {} different openings exist", list.len()));
    }
    list.drain(..args.skip);
    let mut entries = Vec::new();
    for (first, second) in matches {
        let (a, b) = (
            Engine::<V>::parse(first, mode)?,
            Engine::<V>::parse(second, mode)?,
        );
        entries.push(report::Entry {
            first: a.name.clone(),
            second: b.name.clone(),
            result: play_match(&a, &b, &list, args.threads),
        });
    }
    let text = report::markdown(V::ID, &describe(mode), args.plies, &entries);
    println!("{text}");
    let write = |path: &Option<String>, text: &str| match path {
        Some(p) => std::fs::write(p, text).map_err(|e| format!("{p}: {e}")),
        None => Ok(()),
    };
    write(&args.md, &text)?;
    write(
        &args.json,
        &report::json(V::ID, &describe(mode), args.plies, &entries),
    )?;
    Ok(entries
        .iter()
        .all(|e| e.result.stats.iter().all(|s| s.illegal == 0) && e.result.unfinished == 0))
}

/// Positions from placing to the endgame, taken from one fixed game per opening.
fn bench_positions<V: Variant>(count: usize) -> Vec<MorrisGame<V>> {
    let guide = Engine::parse("full", Mode::Nodes(2_000)).expect("a known engine");
    let mut out = Vec::new();
    for (i, opening) in openings::<V>(count, 4).iter().enumerate() {
        let mut seen = Vec::new();
        let mut watch = |g: &MorrisGame<V>| {
            if !g.capturing() {
                seen.push(g.clone());
            }
        };
        let (mut a, mut b) = Default::default();
        play([&guide, &guide], opening, [&mut a, &mut b], &mut watch);
        out.push(seen.swap_remove((i * 7) % seen.len().min(50)));
    }
    out
}

fn bench<V: Variant>(args: &Args) -> Result<(), String> {
    let mode = args.mode.unwrap_or(Mode::Nodes(u64::MAX));
    let names = if args.names.is_empty() {
        [
            "",
            ",-hints",
            ",-pvs",
            ",-aspiration",
            ",-reductions",
            ",-quiescence",
        ]
        .map(|o| format!("full,depth=8{o}"))
        .to_vec()
    } else {
        args.names.clone()
    };
    let positions = bench_positions::<V>(args.pairs);
    println!(
        "{} positions\n\n| Engine | Nodes | Seconds | Nodes/s | Average depth | Table hits |\n| --- | --- | --- | --- | --- | --- |",
        positions.len()
    );
    for name in names {
        let engine = Engine::parse(&name, mode)?;
        let replies = parallel(positions.len(), args.threads, |i| {
            engine.think(&positions[i], &mut engine.table())
        });
        let sum = |f: &dyn Fn(&engine::Reply) -> f64| replies.iter().map(f).sum::<f64>();
        let (nodes, seconds) = (
            sum(&|r| r.report.nodes as f64),
            sum(&|r| r.time.as_secs_f64()),
        );
        println!(
            "| {name} | {nodes} | {seconds:.2} | {:.0} | {:.2} | {:.0}% |",
            nodes / seconds,
            sum(&|r| f64::from(r.report.depth)) / replies.len() as f64,
            sum(&|r| r.report.tt_hits as f64) * 100.0 / sum(&|r| r.report.tt_probes as f64),
        );
    }
    Ok(())
}

/// Lines of `result,phase,features...`, seen from the player on move. The result
/// is 1 for a win, 0.5 for a draw and 0 for a loss.
fn dump<V: Variant>(args: &Args) -> Result<(), String> {
    let mode = args.mode.unwrap_or(Mode::Nodes(2_000));
    let name = args.names.first().map_or("full", String::as_str);
    let engine = Engine::parse(name, mode)?;
    let list = openings::<V>(args.skip + args.pairs, args.plies);
    let games = parallel(list.len().saturating_sub(args.skip), args.threads, |i| {
        let mut seen = Vec::new();
        let mut watch = |g: &MorrisGame<V>| {
            // Long shuffling would fill the data with near copies.
            let bytes = g.serialize();
            let quiet = u16::from_le_bytes([bytes[14], bytes[15]]);
            if !g.capturing() && quiet < 8 {
                seen.push((g.current_player(), g.features()));
            }
        };
        let (mut a, mut b) = Default::default();
        let line = &list[args.skip + i];
        let (outcome, _) = play([&engine, &engine], line, [&mut a, &mut b], &mut watch);
        let mut text = String::new();
        for (player, (phase, features)) in seen {
            let result = match outcome {
                Outcome::Win(p, _) if p == player => "1",
                Outcome::Win(..) => "0",
                _ => "0.5",
            };
            let values = features.map(|f| f.to_string()).join(",");
            text += &format!("{result},{phase},{values}\n");
        }
        text
    });
    print!("{}", games.concat());
    Ok(())
}

/// Matches of any game, by the levels the website offers.
fn ladder(game: &'static dyn catalog::Entry, args: &Args) -> Result<bool, String> {
    let scale = match args.mode {
        None => None,
        Some(Mode::TimeScale(f)) => Some(f),
        Some(_) => return Err("only --time-scale applies here".into()),
    };
    let names = args.names.iter().map(String::as_str).collect::<Vec<_>>();
    let mut variants = game.variants();
    if let Some(only) = &args.variant {
        variants.retain(|v| v == only);
        if variants.is_empty() {
            return Err(format!("no variant {only}"));
        }
    }
    if let ["calibrate", level @ ..] = names.as_slice() {
        let level = level.first().unwrap_or(&"advanced");
        let player = ladder::Contestant::parse(level)?;
        println!("{}", calibrate::run(game, &variants, player, args));
        return Ok(true);
    }
    let matches: Vec<[&str; 2]> = match names.as_slice() {
        ["levels"] => Level::ALL
            .windows(2)
            .map(|w| [w[1].name(), w[0].name()])
            .collect(),
        ["match", a, b] => vec![[a, b]],
        _ => return Err(format!("{USAGE}\n\n{}", ladder::HELP)),
    };
    println!("{}", ladder::heading());
    for names in matches {
        let players = [
            ladder::Contestant::parse(names[0])?,
            ladder::Contestant::parse(names[1])?,
        ];
        let result = ladder::play(
            game,
            &variants,
            players,
            args.pairs,
            args.plies,
            args.skip,
            scale,
            args.threads,
        );
        println!("{}", ladder::row(names, &result));
    }
    Ok(true)
}

fn run() -> Result<bool, String> {
    let mut argv = std::env::args().skip(1);
    let command = argv.next().unwrap_or_default();
    let args = parse(argv)?;
    if let Some(game) = catalog::find(&command) {
        return ladder(game, &args);
    }
    match args.game.as_str() {
        Nine::ID => run_game::<Nine>(&command, &args),
        Twelve::ID => run_game::<Twelve>(&command, &args),
        other => Err(format!("unknown game {other}")),
    }
}

fn run_game<V: Variant>(command: &str, args: &Args) -> Result<bool, String> {
    match (command, args.names.as_slice()) {
        ("match", [a, b]) => tournament::<V>(args, &[(a.clone(), b.clone())]),
        ("levels", []) => {
            let ladder: Vec<_> = Level::ALL
                .windows(2)
                .map(|w| (w[1].name().to_owned(), w[0].name().to_owned()))
                .collect();
            tournament::<V>(args, &ladder)
        }
        ("bench", _) => bench::<V>(args).map(|()| true),
        ("dump", _) => dump::<V>(args).map(|()| true),
        _ => Err(format!("{USAGE}\n\n{}", engine::HELP)),
    }
}

fn main() -> ExitCode {
    match run() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => {
            eprintln!("an engine made an illegal move or a game did not finish");
            ExitCode::FAILURE
        }
        Err(message) => {
            eprintln!("{message}");
            ExitCode::from(2)
        }
    }
}
