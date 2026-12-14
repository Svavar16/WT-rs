use axum::{Json, extract::State, http::StatusCode};
use sqlx::SqlitePool;

use super::{
    model::{PublicKey, SubscriptionInput, UnsubscribeInput},
    service,
};
use crate::{auth::session::CurrentUser, error::AppError};

#[utoipa::path(
    get,
    path = "/reminders/public-key",
    tag = "reminders",
    responses(
        (status = 200, description = "The key to pass to pushManager.subscribe", body = PublicKey),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn public_key(
    State(pool): State<SqlitePool>,
    _user: CurrentUser,
) -> Result<Json<PublicKey>, AppError> {
    Ok(Json(PublicKey {
        public_key: service::public_key(&pool).await?,
    }))
}

#[utoipa::path(
    post,
    path = "/reminders/subscriptions",
    tag = "reminders",
    request_body = SubscriptionInput,
    responses(
        (status = 204, description = "This device gets the weekly reminder"),
        (status = 400, description = "Not a valid push subscription"),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn subscribe(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Json(input): Json<SubscriptionInput>,
) -> Result<StatusCode, AppError> {
    service::subscribe(&pool, user.id, &input).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    delete,
    path = "/reminders/subscriptions",
    tag = "reminders",
    request_body = UnsubscribeInput,
    responses(
        (status = 204, description = "This device no longer gets the reminder"),
        (status = 401, description = "Not signed in"),
    )
)]
pub async fn unsubscribe(
    State(pool): State<SqlitePool>,
    user: CurrentUser,
    Json(input): Json<UnsubscribeInput>,
) -> Result<StatusCode, AppError> {
    service::unsubscribe(&pool, user.id, &input.endpoint).await?;
    Ok(StatusCode::NO_CONTENT)
}
