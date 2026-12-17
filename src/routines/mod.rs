//! AI workout routines from Gemini (see service.rs).

use sqlx::SqlitePool;
use utoipa_axum::{router::OpenApiRouter, routes};

pub mod gemini;
mod handler;
mod model;
mod repository;
mod service;

/// Needs an `Extension<gemini::Gemini>` layer (added in `build_router_with`).
pub fn router() -> OpenApiRouter<SqlitePool> {
    OpenApiRouter::new()
        .routes(routes!(handler::current))
        .routes(routes!(handler::generate))
        .routes(routes!(handler::set_starting_weight))
        .routes(routes!(handler::completions, handler::set_completion))
}
