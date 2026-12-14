use sqlx::SqlitePool;
use utoipa_axum::{router::OpenApiRouter, routes};

mod handler;
pub mod model;
mod repository;
pub mod service;

pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
        .routes(routes!(
            handler::get_me,
            handler::update_me,
            handler::delete_me
        ))
        .routes(routes!(handler::change_password))
}
