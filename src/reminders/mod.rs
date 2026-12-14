//! Weekly push reminder when no weight has been added (see service.rs).

use sqlx::SqlitePool;
use utoipa_axum::{router::OpenApiRouter, routes};

mod handler;
mod model;
mod repository;
pub mod service;

pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
        .routes(routes!(handler::public_key))
        .routes(routes!(handler::subscribe, handler::unsubscribe))
}
