use axum::{extract::State, http::StatusCode};
use sqlx::SqlitePool;

use super::service;

#[utoipa::path(
    get,
    path = "/health",
    tag = "health",
    responses(
        (status = 200, description = "API and database are up", body = String),
        (status = 503, description = "Database unavailable", body = String),
    )
)]
pub async fn health(State(pool): State<SqlitePool>) -> (StatusCode, &'static str) {
    match service::health(&pool).await {
        Ok(()) => (StatusCode::OK, "ok"),
        Err(_) => (StatusCode::SERVICE_UNAVAILABLE, "database unavailable"),
    }
}
