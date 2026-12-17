use sqlx::SqlitePool;

use super::model::{Completion, RoutineRow};

pub async fn latest(pool: &SqlitePool, user_id: i64) -> Result<Option<RoutineRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, created, input, plan FROM routines
         WHERE user_id = ? ORDER BY created DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn find(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
) -> Result<Option<RoutineRow>, sqlx::Error> {
    sqlx::query_as("SELECT id, created, input, plan FROM routines WHERE id = ? AND user_id = ?")
        .bind(id)
        .bind(user_id)
        .fetch_optional(pool)
        .await
}

pub async fn update_plan(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
    plan: &str,
) -> Result<Option<RoutineRow>, sqlx::Error> {
    sqlx::query_as(
        "UPDATE routines SET plan = ? WHERE id = ? AND user_id = ?
         RETURNING id, created, input, plan",
    )
    .bind(plan)
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn insert(
    pool: &SqlitePool,
    user_id: i64,
    input: &str,
    plan: &str,
    model: &str,
) -> Result<RoutineRow, sqlx::Error> {
    sqlx::query_as(
        "INSERT INTO routines (user_id, input, plan, model) VALUES (?, ?, ?, ?)
         RETURNING id, created, input, plan",
    )
    .bind(user_id)
    .bind(input)
    .bind(plan)
    .bind(model)
    .fetch_one(pool)
    .await
}

pub async fn latest_weight(pool: &SqlitePool, user_id: i64) -> Result<Option<f64>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT weight FROM weights WHERE user_id = ? ORDER BY created DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

pub async fn completions(
    pool: &SqlitePool,
    routine_id: i64,
) -> Result<Vec<Completion>, sqlx::Error> {
    sqlx::query_as(
        "SELECT week, day, exercise, completed_at FROM routine_completions
         WHERE routine_id = ? ORDER BY week, day, exercise",
    )
    .bind(routine_id)
    .fetch_all(pool)
    .await
}

/// Marks an exercise done. Marking it again keeps the first time.
pub async fn mark_completed(
    pool: &SqlitePool,
    routine_id: i64,
    position: (i64, i64, i64),
) -> Result<(), sqlx::Error> {
    let (week, day, exercise) = position;
    sqlx::query(
        "INSERT INTO routine_completions (routine_id, week, day, exercise) VALUES (?, ?, ?, ?)
         ON CONFLICT (routine_id, week, day, exercise) DO NOTHING",
    )
    .bind(routine_id)
    .bind(week)
    .bind(day)
    .bind(exercise)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn unmark_completed(
    pool: &SqlitePool,
    routine_id: i64,
    position: (i64, i64, i64),
) -> Result<(), sqlx::Error> {
    let (week, day, exercise) = position;
    sqlx::query(
        "DELETE FROM routine_completions
         WHERE routine_id = ? AND week = ? AND day = ? AND exercise = ?",
    )
    .bind(routine_id)
    .bind(week)
    .bind(day)
    .bind(exercise)
    .execute(pool)
    .await?;
    Ok(())
}
