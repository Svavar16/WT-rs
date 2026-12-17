use axum::{
    Extension, Json,
    extract::{Path, State},
    http::StatusCode,
};
use sqlx::SqlitePool;

use super::{
    gemini::Gemini,
    model::{
        Completion, CompletionInput, CurrentRoutine, Routine, RoutineInput, StartingWeightInput,
    },
    service,
};
use crate::{auth::session::CurrentUser, error::AppError};

#[utoipa::path(
    get,
    path = "/routines/current",
    tag = "routines",
    responses(
        (status = 200, description = "The latest routine (or null) and when a new one can be made", body = CurrentRoutine),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn current(
    State(pool): State<SqlitePool>,
    Extension(gemini): Extension<Gemini>,
    user: CurrentUser,
) -> Result<Json<CurrentRoutine>, AppError> {
    Ok(Json(service::current(&pool, &gemini, user.id).await?))
}

#[utoipa::path(
    post,
    path = "/routines",
    tag = "routines",
    request_body = RoutineInput,
    responses(
        (status = 201, description = "The new routine", body = Routine),
        (status = 400, description = "Invalid preferences or incomplete profile"),
        (status = 401, description = "Not signed in"),
        (status = 429, description = "A routine was made less than 90 days ago"),
        (status = 502, description = "Gemini failed; nothing was used up"),
        (status = 503, description = "No Gemini API key on the server"),
    )
)]
pub async fn generate(
    State(pool): State<SqlitePool>,
    Extension(gemini): Extension<Gemini>,
    user: CurrentUser,
    Json(input): Json<RoutineInput>,
) -> Result<(StatusCode, Json<Routine>), AppError> {
    let routine = service::generate(&pool, &gemini, user.id, &input).await?;
    Ok((StatusCode::CREATED, Json(routine)))
}

#[utoipa::path(
    put,
    path = "/routines/{id}/starting-weight",
    tag = "routines",
    params(("id" = i64, Path, description = "Routine id")),
    request_body = StartingWeightInput,
    responses(
        (status = 200, description = "The routine with the new starting weight", body = Routine),
        (status = 400, description = "Weight out of range or no such exercise"),
        (status = 401, description = "Not signed in"),
        (status = 404, description = "No such routine for this user"),
    )
)]
pub async fn set_starting_weight(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Path(id): Path<i64>,
    Json(input): Json<StartingWeightInput>,
) -> Result<Json<Routine>, AppError> {
    Ok(Json(
        service::set_starting_weight(&pool, user.id, id, &input).await?,
    ))
}

#[utoipa::path(
    get,
    path = "/routines/{id}/completions",
    tag = "routines",
    params(("id" = i64, Path, description = "Routine id")),
    responses(
        (status = 200, description = "The finished exercises, in week, day, exercise order", body = [Completion]),
        (status = 401, description = "Not signed in"),
        (status = 404, description = "No such routine for this user"),
    )
)]
pub async fn completions(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Path(id): Path<i64>,
) -> Result<Json<Vec<Completion>>, AppError> {
    Ok(Json(service::completions(&pool, user.id, id).await?))
}

#[utoipa::path(
    put,
    path = "/routines/{id}/completions",
    tag = "routines",
    params(("id" = i64, Path, description = "Routine id")),
    request_body = CompletionInput,
    responses(
        (status = 204, description = "Saved"),
        (status = 400, description = "No such exercise in this routine"),
        (status = 401, description = "Not signed in"),
        (status = 404, description = "No such routine for this user"),
    )
)]
pub async fn set_completion(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Path(id): Path<i64>,
    Json(input): Json<CompletionInput>,
) -> Result<StatusCode, AppError> {
    service::set_completion(&pool, user.id, id, &input).await?;
    Ok(StatusCode::NO_CONTENT)
}
