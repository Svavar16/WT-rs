use axum::{Json, extract::State, http::StatusCode};
use axum_extra::extract::CookieJar;
use sqlx::SqlitePool;

use super::{
    model::CredentialsInput,
    service,
    session::{COOKIE_NAME, removal_cookie, session_cookie},
};
use crate::{error::AppError, users::model::User};

#[utoipa::path(
    post,
    path = "/auth/register",
    tag = "auth",
    request_body = CredentialsInput,
    responses(
        (status = 201, description = "Account created and signed in (sets the session cookie)", body = User),
        (status = 400, description = "Invalid email or too short password"),
        (status = 409, description = "Email already registered"),
    )
)]
pub async fn register(
    State(pool): State<SqlitePool>,
    jar: CookieJar,
    Json(input): Json<CredentialsInput>,
) -> Result<(StatusCode, CookieJar, Json<User>), AppError> {
    let (user, token) = service::register(&pool, input).await?;
    Ok((
        StatusCode::CREATED,
        jar.add(session_cookie(token)),
        Json(user),
    ))
}

#[utoipa::path(
    post,
    path = "/auth/login",
    tag = "auth",
    request_body = CredentialsInput,
    responses(
        (status = 200, description = "Signed in (sets the session cookie)", body = User),
        (status = 401, description = "Invalid email or password"),
    )
)]
pub async fn login(
    State(pool): State<SqlitePool>,
    jar: CookieJar,
    Json(input): Json<CredentialsInput>,
) -> Result<(CookieJar, Json<User>), AppError> {
    let (user, token) = service::login(&pool, input).await?;
    Ok((jar.add(session_cookie(token)), Json(user)))
}

#[utoipa::path(
    post,
    path = "/auth/logout",
    tag = "auth",
    responses((status = 204, description = "Signed out (removes the session cookie)"))
)]
pub async fn logout(
    State(pool): State<SqlitePool>,
    jar: CookieJar,
) -> Result<(StatusCode, CookieJar), AppError> {
    if let Some(cookie) = jar.get(COOKIE_NAME) {
        service::logout(&pool, cookie.value()).await?;
    }
    Ok((StatusCode::NO_CONTENT, jar.remove(removal_cookie())))
}
