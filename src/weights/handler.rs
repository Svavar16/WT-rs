use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use sqlx::SqlitePool;

use super::{
    model::{Weight, WeightInput},
    service,
};
use crate::{auth::session::CurrentUser, error::AppError};

#[utoipa::path(
    get,
    path = "/weights",
    tag = "weights",
    responses(
        (status = 200, description = "The user's weigh-ins, newest first", body = Vec<Weight>),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn list(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
) -> Result<Json<Vec<Weight>>, AppError> {
    Ok(Json(service::list(&pool, user.id).await?))
}

#[utoipa::path(
    post,
    path = "/weights",
    tag = "weights",
    request_body = WeightInput,
    responses(
        (status = 201, description = "The new weigh-in", body = Weight),
        (status = 400, description = "Weight or a measurement out of range, or the waist not larger than the neck"),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn create(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Json(input): Json<WeightInput>,
) -> Result<(StatusCode, Json<Weight>), AppError> {
    let weight = service::create(&pool, user.id, &input).await?;
    Ok((StatusCode::CREATED, Json(weight)))
}

#[utoipa::path(
    put,
    path = "/weights/{id}",
    tag = "weights",
    params(("id" = i64, Path, description = "Weigh-in id")),
    request_body = WeightInput,
    responses(
        (status = 200, description = "The updated weigh-in", body = Weight),
        (status = 400, description = "Weight or a measurement out of range, or the waist not larger than the neck"),
        (status = 401, description = "Not signed in"),
        (status = 404, description = "No such weigh-in for this user"),
    )
)]
pub async fn update(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Path(id): Path<i64>,
    Json(input): Json<WeightInput>,
) -> Result<Json<Weight>, AppError> {
    Ok(Json(service::update(&pool, user.id, id, &input).await?))
}

#[utoipa::path(
    delete,
    path = "/weights/{id}",
    tag = "weights",
    params(("id" = i64, Path, description = "Weigh-in id")),
    responses(
        (status = 204, description = "Deleted"),
        (status = 401, description = "Not signed in"),
        (status = 404, description = "No such weigh-in for this user"),
    )
)]
pub async fn delete(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Path(id): Path<i64>,
) -> Result<StatusCode, AppError> {
    service::delete(&pool, user.id, id).await?;
    Ok(StatusCode::NO_CONTENT)
}
