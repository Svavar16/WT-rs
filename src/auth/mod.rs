use sqlx::SqlitePool;
use utoipa_axum::{router::OpenApiRouter, routes};

mod handler;
pub mod limiter;
mod model;
pub mod password;
mod repository;
mod service;
pub mod session;

pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
        .routes(routes!(handler::register))
        .routes(routes!(handler::login))
        .routes(routes!(handler::logout))
}
