use axum::{Json, extract::State};
use sqlx::SqlitePool;

use super::{
    model::{UpdateUserInput, User},
    service,
};
use crate::error::AppError;

// Until auth exists, every request is user 1. The CurrentUser extractor replaces this.
const DEV_USER_ID: i64 = 1;

#[utoipa::path(
    get,
    path = "/users/me",
    tag = "users",
    responses(
        (status = 200, description = "The signed-in user", body = User),
        (status = 404, description = "The user was not found"),
    )
)]
pub async fn get_me(State(pool): State<SqlitePool>) -> Result<Json<User>, AppError> {
    let user = service::get_me(&pool, DEV_USER_ID).await?;
    Ok(Json(user))
}

#[utoipa::path(
    put,
    path = "/users/me",
    tag = "users",
    request_body = UpdateUserInput,
    responses(
        (status = 200, description = "The updated user", body = User),
        (status = 400, description = "A field is out of range"),
        (status = 404, description = "The user was not found"),
    )
)]
pub async fn update_me(
    State(pool): State<SqlitePool>,
    Json(input): Json<UpdateUserInput>,
) -> Result<Json<User>, AppError> {
    let user = service::update_me(&pool, DEV_USER_ID, &input).await?;
    Ok(Json(user))
}
