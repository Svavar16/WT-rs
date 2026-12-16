use sqlx::SqlitePool;

use super::model::RoutineRow;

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
