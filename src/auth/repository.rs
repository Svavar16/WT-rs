use sqlx::SqlitePool;

use crate::users::model::UserRow;

// SQLite has no date type: timestamps are ISO-8601 TEXT, which compares correctly
// as plain strings, so `expires_at > strftime(..., 'now')` means "not expired yet".

pub async fn create_user(
    pool: &SqlitePool,
    email: &str,
    password_hash: &str,
) -> Result<UserRow, sqlx::Error> {
    sqlx::query_as(
        "INSERT INTO users (email, password_hash) VALUES (?, ?)
         RETURNING id, email, user_name, phone_number, height, date_of_birth, male, goal_weight",
    )
    .bind(email)
    .bind(password_hash)
    .fetch_one(pool)
    .await
}

/// The id and password hash for an email, for login.
pub async fn find_credentials(
    pool: &SqlitePool,
    email: &str,
) -> Result<Option<(i64, String)>, sqlx::Error> {
    sqlx::query_as("SELECT id, password_hash FROM users WHERE email = ?")
        .bind(email)
        .fetch_optional(pool)
        .await
}

/// `id` is the token's hash (`session::session_id`), never the token itself.
pub async fn create_session(pool: &SqlitePool, id: &str, user_id: i64) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO sessions (id, user_id, expires_at)
         VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days'))",
    )
    .bind(id)
    .bind(user_id)
    .execute(pool)
    .await?;
    Ok(())
}

/// The user of a live session, and whether it is due for renewal: renewed sessions
/// expire in 30 days, so one expiring within 29 was last renewed over a day ago.
pub async fn find_session(pool: &SqlitePool, id: &str) -> Result<Option<(i64, bool)>, sqlx::Error> {
    sqlx::query_as(
        "SELECT user_id, expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+29 days')
         FROM sessions
         WHERE id = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Pushes the session's expiry out to 30 days from now (the rolling part).
pub async fn renew_session(pool: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE sessions SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days')
         WHERE id = ?",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn delete_session(pool: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM sessions WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Housekeeping, run on each login: expired sessions are never used again.
pub async fn delete_expired_sessions(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
        .execute(pool)
        .await?;
    Ok(())
}
