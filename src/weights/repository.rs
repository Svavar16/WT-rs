use sqlx::SqlitePool;

use super::model::{BodyStats, Weight, WeightInput};

// Every query is scoped to `user_id`, so nobody can read or change another
// user's weigh-ins by guessing an id: someone else's id is simply "not found".

pub async fn list(pool: &SqlitePool, user_id: i64) -> Result<Vec<Weight>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, weight, waist_in_cm, neck_in_cm, hip_in_cm, created, bmi, fat_percentage, fat_method
         FROM weights WHERE user_id = ?
         ORDER BY created DESC, id DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
}

pub async fn create(
    pool: &SqlitePool,
    user_id: i64,
    input: &WeightInput,
    stats: &BodyStats,
) -> Result<Weight, sqlx::Error> {
    sqlx::query_as(
        "INSERT INTO weights
             (user_id, weight, waist_in_cm, neck_in_cm, hip_in_cm, bmi, fat_percentage, fat_method)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, weight, waist_in_cm, neck_in_cm, hip_in_cm, created, bmi, fat_percentage, fat_method",
    )
    .bind(user_id)
    .bind(input.weight)
    .bind(input.waist_in_cm)
    .bind(input.neck_in_cm)
    .bind(input.hip_in_cm)
    .bind(stats.bmi)
    .bind(stats.fat_percentage)
    .bind(stats.fat_method)
    .fetch_one(pool)
    .await
}

pub async fn update(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
    input: &WeightInput,
    stats: &BodyStats,
) -> Result<Option<Weight>, sqlx::Error> {
    sqlx::query_as(
        "UPDATE weights SET weight = ?, waist_in_cm = ?, neck_in_cm = ?, hip_in_cm = ?,
             bmi = ?, fat_percentage = ?, fat_method = ?
         WHERE id = ? AND user_id = ?
         RETURNING id, weight, waist_in_cm, neck_in_cm, hip_in_cm, created, bmi, fat_percentage, fat_method",
    )
    .bind(input.weight)
    .bind(input.waist_in_cm)
    .bind(input.neck_in_cm)
    .bind(input.hip_in_cm)
    .bind(stats.bmi)
    .bind(stats.fat_percentage)
    .bind(stats.fat_method)
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/// True if a row was deleted.
pub async fn delete(pool: &SqlitePool, user_id: i64, id: i64) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("DELETE FROM weights WHERE id = ? AND user_id = ?")
        .bind(id)
        .bind(user_id)
        .execute(pool)
        .await?;
    Ok(result.rows_affected() > 0)
}
