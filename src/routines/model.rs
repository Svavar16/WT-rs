use serde::{Deserialize, Serialize};
use sqlx::prelude::FromRow;
use utoipa::ToSchema;

// ---- What the user asks for ------------------------------------------------------

#[derive(Clone, Copy, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum Goal {
    Strength,
    Muscle,
    FatLoss,
    Fitness,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum Experience {
    Beginner,
    Intermediate,
    Advanced,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum Equipment {
    Gym,
    Dumbbells,
    Bodyweight,
}

/// Body of `POST /routines`.
#[derive(Clone, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RoutineInput {
    pub goal: Goal,
    pub experience: Experience,
    /// 2 to 6
    pub days_per_week: u8,
    /// 20 to 120, including rest
    pub session_minutes: u16,
    pub equipment: Equipment,
    /// Injuries, likes, things to avoid. At most 500 characters; emails and phone
    /// numbers are removed before it leaves the server.
    pub notes: Option<String>,
    /// "en" or "is": the language the routine is written in.
    pub language: Option<String>,
}

/// Body of `PUT /routines/{id}/starting-weight`: sets one exercise's week 1 weight.
/// `week`, `day` and `exercise` are 0-based positions in the two-week template.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct StartingWeightInput {
    /// 0 or 1
    pub week: usize,
    pub day: usize,
    pub exercise: usize,
    /// Above 0, at most 500
    pub weight_kg: f64,
}

/// Body of `PUT /routines/{id}/completions`: marks one exercise finished, or not.
/// `week` is 1-based as shown in the app; `day` and `exercise` are 0-based.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CompletionInput {
    pub week: i64,
    pub day: i64,
    pub exercise: i64,
    pub done: bool,
}

/// A finished exercise, from `GET /routines/{id}/completions`.
#[derive(FromRow, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Completion {
    pub week: i64,
    pub day: i64,
    pub exercise: i64,
    /// ISO-8601, when it was first marked.
    pub completed_at: String,
}

// ---- What Gemini makes (validated, then stored and returned as is) ----------------

/// Which number grows each week, multiplied by `weeklyMultiplier`.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, ToSchema, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Progression {
    Weight,
    Reps,
    Seconds,
    None,
}

#[derive(Clone, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Exercise {
    pub name: String,
    pub sets: u32,
    pub reps: Option<u32>,
    /// For timed exercises (planks, cardio).
    pub seconds: Option<u32>,
    /// Suggested starting load; null for bodyweight.
    pub weight_kg: Option<f64>,
    pub rest_seconds: u32,
    pub progression: Progression,
    /// Week n's value is week 1's times this to the power n - 1 (1.0 to 1.05).
    pub weekly_multiplier: f64,
    pub notes: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PlanDay {
    pub name: String,
    pub exercises: Vec<Exercise>,
}

#[derive(Clone, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PlanWeek {
    pub days: Vec<PlanDay>,
}

/// A two-week template; the app repeats it for `Routine.weeks` weeks, growing
/// each exercise by its multiplier.
#[derive(Clone, Debug, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub title: String,
    pub summary: String,
    /// Exactly two.
    pub weeks: Vec<PlanWeek>,
}

// ---- API shapes ---------------------------------------------------------------------

#[derive(FromRow)]
pub struct RoutineRow {
    pub id: i64,
    pub created: String,
    pub input: String,
    pub plan: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Routine {
    pub id: i64,
    /// ISO-8601; week 1 starts on this day.
    pub created: String,
    /// How many weeks the routine runs.
    pub weeks: u32,
    pub input: RoutineInput,
    pub plan: Plan,
}

/// Body of `GET /routines/current`.
#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CurrentRoutine {
    pub routine: Option<Routine>,
    /// When a new routine can be generated; null means now.
    pub next_generation_at: Option<String>,
    /// False when the server has no Gemini API key.
    pub available: bool,
}
