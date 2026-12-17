use super::model::{UpdateUserInput, UserRow};
use sqlx::SqlitePool;

pub async fn find_by_id(pool: &SqlitePool, id: i64) -> Result<Option<UserRow>, sqlx::Error> {
    sqlx::query_as::<_, UserRow>(
        "SELECT id, email, user_name, phone_number, height, date_of_birth, male, goal_weight
        FROM users WHERE id = ?",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &UpdateUserInput,
) -> Result<Option<UserRow>, sqlx::Error> {
    // PUT replaces the whole profile: a field that is null (or left out) is cleared.
    sqlx::query_as(
        "UPDATE users SET
            user_name     = ?,
            phone_number  = ?,
            height        = ?,
            date_of_birth = ?,
            male          = ?,
            goal_weight   = ?
        WHERE id = ?
        RETURNING id, email, user_name, phone_number, height, date_of_birth, male, goal_weight",
    )
    .bind(&input.user_name)
    .bind(&input.phone_number)
    .bind(input.height)
    .bind(input.date_of_birth)
    .bind(input.male)
    .bind(input.goal_weight)
    .bind(id)
    .fetch_optional(pool)
    .await
}

pub async fn find_password_hash(pool: &SqlitePool, id: i64) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await
}

pub async fn set_password_hash(pool: &SqlitePool, id: i64, hash: &str) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE users SET password_hash = ? WHERE id = ?")
        .bind(hash)
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Signs the user out everywhere except the session `keep_id` (a hashed id).
pub async fn delete_other_sessions(
    pool: &SqlitePool,
    id: i64,
    keep_id: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM sessions WHERE user_id = ? AND id != ?")
        .bind(id)
        .bind(keep_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Deletes the user; `ON DELETE CASCADE` removes their weights and sessions.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM users WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}
