use sqlx::SqlitePool;
use utoipa_axum::{router::OpenApiRouter, routes};

mod handler;
mod model;
mod repository;
mod service;

pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
        .routes(routes!(handler::list, handler::create))
        .routes(routes!(handler::update, handler::delete))
}
