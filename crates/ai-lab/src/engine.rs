//! Engines under test, described by a short text such as `full,-pvs,depth=6`.

use ai_core::{Budget, Checkpoint, Evaluate, Features, Level, Limits, Report, Settings, Slip};
use ai_core::{Table, search_with};
use morris::{MorrisGame, Move, Nine, Variant};
use std::time::{Duration, Instant};

pub const HELP: &str = "\
Engines: beginner casual advanced expert master   the published levels
         full      every search technique, standard evaluation
         draft     plain alpha-beta with the first-draft evaluation
         shallow   two turns deep, simple evaluation
         greedy    one turn deep, simple evaluation
Options: ,depth=N  ,eval=standard|v1|simple|nine  ,slip=PERCENT
         ,-hints ,-pvs ,-aspiration ,-quiescence ,-reductions ,-partial";

/// What limits a move, besides the depth of the engine itself.
#[derive(Clone, Copy, Debug)]
pub enum Mode {
    /// The same number of nodes for both sides. Reproducible.
    Nodes(u64),
    /// Each engine's own node cap, scaled. Reproducible.
    NodeScale(f64),
    /// The same hard limit in milliseconds for both sides.
    Time(f64),
    /// Each engine's own time budget, scaled.
    TimeScale(f64),
}

pub struct Engine<V> {
    pub name: String,
    settings: Settings<MorrisGame<V>>,
    budget: Option<Budget>,
    table_bits: u32,
}

pub struct Reply {
    pub report: Report<Move>,
    pub time: Duration,
    /// The move took clearly longer than its hard limit.
    pub late: bool,
}

/// The weights of Nine Men's Morris, whatever the game.
fn evaluate_nine<V: Variant>(g: &MorrisGame<V>) -> i32 {
    g.evaluate_with(Nine::WEIGHTS)
}

impl<V: Variant> Engine<V> {
    pub fn parse(spec: &str, mode: Mode) -> Result<Self, String> {
        let mut parts = spec.split(',');
        let base = parts.next().unwrap_or_default();
        let open = Limits {
            max_depth: 40,
            max_nodes: 5_000_000,
        };
        let mut settings: Settings<MorrisGame<V>> = Settings::new(open);
        let mut budget = Budget {
            soft: 1000.0,
            hard: 1000.0,
        };
        let mut table_bits = 18;
        match base {
            "full" => {}
            "draft" => {
                settings.features = Features::NONE;
                settings.evaluate = |g, _| g.evaluate_v1();
            }
            "greedy" | "shallow" => {
                settings.limits.max_depth = if base == "greedy" { 1 } else { 2 };
                settings.features = Features::NONE;
                settings.evaluate = |g, _| g.evaluate_simple();
            }
            _ => {
                let level = Level::from_name(base).ok_or(format!("unknown engine {base}"))?;
                let profile = level.profile();
                settings = profile.settings();
                budget = profile.budget;
                table_bits = profile.table_bits;
            }
        }
        for option in parts {
            let f = &mut settings.features;
            match option.split_once('=') {
                Some(("depth", d)) => {
                    settings.limits.max_depth = d.parse().map_err(|_| "bad depth")?;
                }
                Some(("slip", p)) => {
                    let percent = p.parse().map_err(|_| "bad slip")?;
                    settings.slip = Some(Slip {
                        percent,
                        margin: 150,
                    });
                }
                Some(("eval", "standard")) => settings.evaluate = |g, _| g.evaluate(),
                Some(("eval", "v1")) => settings.evaluate = |g, _| g.evaluate_v1(),
                Some(("eval", "simple")) => settings.evaluate = |g, _| g.evaluate_simple(),
                Some(("eval", "nine")) => settings.evaluate = |g, _| evaluate_nine(g),
                _ => match option {
                    "-hints" => f.hints = false,
                    "-pvs" => f.pvs = false,
                    "-aspiration" => f.aspiration = false,
                    "-quiescence" => f.quiescence = false,
                    "-reductions" => f.reductions = false,
                    "-partial" => f.partial = false,
                    _ => return Err(format!("unknown option {option}")),
                },
            }
        }
        let nodes = &mut settings.limits.max_nodes;
        let budget = match mode {
            Mode::Nodes(n) => {
                *nodes = n;
                None
            }
            Mode::NodeScale(f) => {
                *nodes = ((*nodes as f64 * f) as u64).max(1);
                None
            }
            Mode::Time(ms) => Some(Budget { soft: ms, hard: ms }),
            Mode::TimeScale(f) => Some(budget.scaled(f)),
        };
        Ok(Self {
            name: spec.to_owned(),
            settings,
            budget,
            table_bits,
        })
    }

    pub fn table(&self) -> Table {
        Table::new(self.table_bits)
    }

    pub fn think(&self, game: &MorrisGame<V>, table: &mut Table) -> Reply {
        let start = Instant::now();
        let elapsed = || start.elapsed().as_secs_f64() * 1000.0;
        let mut stop = |at: Checkpoint| self.budget.is_some_and(|b| b.expired(at, elapsed()));
        let report = search_with(game, &self.settings, table, &mut stop);
        let ms = elapsed();
        Reply {
            report,
            time: start.elapsed(),
            late: self.budget.is_some_and(|b| ms > b.hard * 1.1 + 10.0),
        }
    }
}
