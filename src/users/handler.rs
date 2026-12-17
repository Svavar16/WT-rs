use std::sync::Arc;

use axum::{Extension, Json, extract::State, http::StatusCode};
use axum_extra::extract::CookieJar;
use sqlx::SqlitePool;

use super::{
    model::{ChangePasswordInput, DeleteAccountInput, UpdateUserInput, User},
    service,
};
use crate::{
    auth::{
        limiter::LoginLimiter,
        session::{COOKIE_NAME, CurrentUser, removal_cookie, session_id},
    },
    error::AppError,
};

#[utoipa::path(
    get,
    path = "/users/me",
    tag = "users",
    responses(
        (status = 200, description = "The signed-in user", body = User),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn get_me(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
) -> Result<Json<User>, AppError> {
    let user = service::get_me(&pool, user.id).await?;
    Ok(Json(user))
}

#[utoipa::path(
    put,
    path = "/users/me",
    tag = "users",
    request_body = UpdateUserInput,
    responses(
        (status = 200, description = "The updated user; null or missing fields are cleared", body = User),
        (status = 400, description = "A field is out of range"),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn update_me(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Json(input): Json<UpdateUserInput>,
) -> Result<Json<User>, AppError> {
    let user = service::update_me(&pool, user.id, &input).await?;
    Ok(Json(user))
}

#[utoipa::path(
    put,
    path = "/users/me/password",
    tag = "users",
    request_body = ChangePasswordInput,
    responses(
        (status = 204, description = "Password changed; other devices are signed out"),
        (status = 400, description = "Current password is wrong, or the new one is too short"),
        (status = 401, description = "Not signed in"),
        (status = 429, description = "Too many wrong passwords; try again later"),
    )
)]
pub async fn change_password(
    State(pool): State<SqlitePool>,
    Extension(limiter): Extension<Arc<LoginLimiter>>,
    user: CurrentUser,
    jar: CookieJar,
    Json(input): Json<ChangePasswordInput>,
) -> Result<StatusCode, AppError> {
    // `CurrentUser` means the cookie is there; it names the session to keep.
    let current = jar
        .get(COOKIE_NAME)
        .map(|c| session_id(c.value()))
        .unwrap_or_default();
    service::change_password(&pool, &limiter, user.id, &current, input).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    delete,
    path = "/users/me",
    tag = "users",
    request_body = DeleteAccountInput,
    responses(
        (status = 204, description = "Account, weigh-ins and sessions deleted; signed out"),
        (status = 400, description = "Password is wrong"),
        (status = 401, description = "Not signed in"),
        (status = 429, description = "Too many wrong passwords; try again later"),
    )
)]
pub async fn delete_me(
    State(pool): State<SqlitePool>,
    Extension(limiter): Extension<Arc<LoginLimiter>>,
    user: CurrentUser,
    jar: CookieJar,
    Json(input): Json<DeleteAccountInput>,
) -> Result<(StatusCode, CookieJar), AppError> {
    service::delete_account(&pool, &limiter, user.id, input).await?;
    Ok((StatusCode::NO_CONTENT, jar.remove(removal_cookie())))
}
