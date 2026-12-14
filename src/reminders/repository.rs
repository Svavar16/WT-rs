use sqlx::SqlitePool;

use super::model::{DueSubscription, SubscriptionInput};

/// Insert, or take over an endpoint already stored (the same browser signed in
/// as someone else, or subscribing again with new keys).
pub async fn save(
    pool: &SqlitePool,
    user_id: i64,
    input: &SubscriptionInput,
    language: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, language)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (endpoint) DO UPDATE SET
            user_id = excluded.user_id,
            p256dh = excluded.p256dh,
            auth = excluded.auth,
            language = excluded.language",
    )
    .bind(user_id)
    .bind(&input.endpoint)
    .bind(&input.keys.p256dh)
    .bind(&input.keys.auth)
    .bind(language)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn delete(pool: &SqlitePool, user_id: i64, endpoint: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?")
        .bind(user_id)
        .bind(endpoint)
        .execute(pool)
        .await?;
    Ok(())
}

/// For subscriptions the push service says are gone (the user revoked permission
/// or uninstalled the app).
pub async fn delete_by_id(pool: &SqlitePool, id: i64) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM push_subscriptions WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Subscriptions whose user has no weigh-in since `week_start` and that haven't
/// been sent a reminder since then. `week_start` is ISO-8601, like `created`.
pub async fn due(pool: &SqlitePool, week_start: &str) -> Result<Vec<DueSubscription>, sqlx::Error> {
    sqlx::query_as(
        "SELECT s.id, s.endpoint, s.p256dh, s.auth, s.language
         FROM push_subscriptions s
         WHERE (s.last_sent_at IS NULL OR s.last_sent_at < ?)
           AND NOT EXISTS (
               SELECT 1 FROM weights w WHERE w.user_id = s.user_id AND w.created >= ?
           )",
    )
    .bind(week_start)
    .bind(week_start)
    .fetch_all(pool)
    .await
}

pub async fn mark_sent(pool: &SqlitePool, id: i64, now: &str) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE push_subscriptions SET last_sent_at = ? WHERE id = ?")
        .bind(now)
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn find_secret(pool: &SqlitePool, name: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT value FROM app_secrets WHERE name = ?")
        .bind(name)
        .fetch_optional(pool)
        .await
}

/// Stores `value` unless another request stored one first; returns the one stored.
pub async fn insert_secret(
    pool: &SqlitePool,
    name: &str,
    value: &str,
) -> Result<String, sqlx::Error> {
    sqlx::query(
        "INSERT INTO app_secrets (name, value) VALUES (?, ?) ON CONFLICT (name) DO NOTHING",
    )
    .bind(name)
    .bind(value)
    .execute(pool)
    .await?;
    sqlx::query_scalar("SELECT value FROM app_secrets WHERE name = ?")
        .bind(name)
        .fetch_one(pool)
        .await
}
