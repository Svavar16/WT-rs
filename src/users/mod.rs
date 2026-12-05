use sqlx::SqlitePool;
use utoipa_axum::router::OpenApiRouter;

mod model;
mod repository;

pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
}
