pub mod assets;
pub mod auth;
pub mod db;
pub mod error;
pub mod health;
pub mod reminders;
pub mod routines;
pub mod users;
pub mod weights;

use std::sync::Arc;

use axum::{Extension, Json, Router, middleware, routing::get};
use sqlx::SqlitePool;
use tower_http::trace::TraceLayer;
use utoipa::OpenApi;
use utoipa_axum::router::OpenApiRouter;
use utoipa_scalar::{Scalar, Servable};

use crate::assets::static_file;

// A plain function that builds our routes. Keeping it separate from `main`
// lets us test the router without opening a real network port (see the tests).
//
// `pool` is passed *by value*: the router takes ownership of it.
// pub fn build_router(pool: SqlitePool) -> Router {
//     // Nested router for everything under /api/v1. Add new endpoints here, e.g.
//     // `.route("/weight", get(list_weights).post(create_weight))`.
//     // `.with_state(pool)` makes the pool available to every handler: a handler
//     // asks for it with a `State(pool): State<SqlitePool>` parameter, which is
//     // axum's version of constructor dependency injection in C#.
//     let api = Router::new().merge(health::router());
//     Router::new()
//         .nest("/api/v1", api).with_state(pool)
//         .fallback(static_file) // anything not matched above -> the frontend
//         .layer(TraceLayer::new_for_http()) // log every request (middleware)
// }

#[derive(OpenApi)]
#[openapi(info(title = "Weight track api"))]
struct ApiDoc;

/// The app, with Gemini configured from the environment (see routines/gemini.rs).
pub fn build_router(pool: SqlitePool) -> Router {
    build_router_with(pool, routines::gemini::Gemini::from_env())
}

/// `build_router` with a given Gemini client (tests point it at a fake server).
pub fn build_router_with(pool: SqlitePool, gemini: routines::gemini::Gemini) -> Router {
    let (router, openapi) = OpenApiRouter::with_openapi(ApiDoc::openapi())
        .nest(
            "/api/v1",
            OpenApiRouter::new()
                .merge(health::router())
                .merge(auth::router())
                .merge(users::router())
                .merge(weights::router())
                .merge(reminders::router())
                .merge(routines::router())
                // Reads the session cookie on every API request (see auth/session.rs).
                .layer(middleware::from_fn_with_state(
                    pool.clone(),
                    auth::session::session_middleware,
                )),
        )
        .split_for_parts();
    let spec = openapi.clone();

    router
        .route("/api/openapi.json", get(move || async move { Json(spec) }))
        .merge(Scalar::with_url("/api/docs", openapi))
        .with_state(pool)
        .layer(Extension(gemini))
        // Failed password attempts, shared by every request (see auth/limiter.rs).
        .layer(Extension(Arc::new(auth::limiter::LoginLimiter::default())))
        .fallback(static_file)
        .layer(TraceLayer::new_for_http())
}
