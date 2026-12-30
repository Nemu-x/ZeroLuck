//! Difficulty levels, defined once for every game and every front end.

use crate::{Checkpoint, Evaluate, Limits, MAX_DEPTH, Settings, Slip};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Level {
    Beginner,
    Casual,
    Advanced,
    Expert,
    Master,
}

/// Thinking time in milliseconds. No new iteration starts after `soft`, and the
/// search is cut at `hard`. Both are ceilings: an easy move takes less.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Budget {
    pub soft: f64,
    pub hard: f64,
}

impl Budget {
    /// Shortens (or lengthens) the budget, for example to save battery.
    pub fn scaled(self, factor: f64) -> Self {
        let f = if factor.is_finite() {
            factor.clamp(0.01, 4.0)
        } else {
            1.0
        };
        Self {
            soft: self.soft * f,
            hard: self.hard * f,
        }
    }
    pub fn expired(self, at: Checkpoint, elapsed: f64) -> bool {
        elapsed
            >= match at {
                Checkpoint::Node => self.hard,
                Checkpoint::Iteration => self.soft,
            }
    }
}

/// Everything that makes a level play the way it does.
#[derive(Clone, Copy, Debug)]
pub struct Profile {
    pub limits: Limits,
    pub budget: Budget,
    /// Use the cruder evaluation.
    pub simple: bool,
    /// Play out forcing moves at the horizon.
    pub quiescence: bool,
    pub slip: Option<Slip>,
    /// Recommended transposition table size, see [`crate::Table::new`].
    pub table_bits: u32,
}

impl Level {
    pub const ALL: [Self; 5] = [
        Self::Beginner,
        Self::Casual,
        Self::Advanced,
        Self::Expert,
        Self::Master,
    ];

    pub const fn name(self) -> &'static str {
        match self {
            Self::Beginner => "beginner",
            Self::Casual => "casual",
            Self::Advanced => "advanced",
            Self::Expert => "expert",
            Self::Master => "master",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|l| l.name() == name)
    }

    pub fn profile(self) -> Profile {
        let slip = |percent, margin| Some(Slip { percent, margin });
        let (depth, nodes, soft, hard, slip, table_bits) = match self {
            Self::Beginner => (1, 5_000, 30.0, 100.0, slip(50, 40), 14),
            Self::Casual => (2, 30_000, 150.0, 400.0, slip(30, 40), 16),
            Self::Advanced => (4, 200_000, 500.0, 1_200.0, None, 18),
            Self::Expert => (10, 3_000_000, 1_500.0, 3_000.0, None, 20),
            Self::Master => (MAX_DEPTH, 20_000_000, 3_000.0, 8_000.0, None, 21),
        };
        Profile {
            limits: Limits {
                max_depth: depth,
                max_nodes: nodes,
            },
            budget: Budget { soft, hard },
            simple: self == Self::Beginner,
            quiescence: !matches!(self, Self::Beginner | Self::Casual),
            slip,
            table_bits,
        }
    }
}

impl Profile {
    pub fn settings<G: Evaluate>(&self) -> Settings<G> {
        let mut s = Settings::new(self.limits);
        if self.simple {
            s.evaluate = |game: &G, _| game.evaluate_simple();
            s.salt = 0x51_4d50_4c45;
        }
        s.features.quiescence = self.quiescence;
        s.slip = self.slip;
        s.skip_forced = true;
        s
    }
}
