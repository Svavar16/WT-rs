use sqlx::SqlitePool;
use utoipa_axum::{router::OpenApiRouter, routes};

pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
}
