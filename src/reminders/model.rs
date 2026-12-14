use serde::{Deserialize, Serialize};
use sqlx::prelude::FromRow;
use utoipa::ToSchema;

/// Body of `GET /reminders/public-key`: what the browser needs to subscribe.
#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PublicKey {
    /// The server's VAPID public key, base64url (`applicationServerKey`).
    pub public_key: String,
}

/// Body of `POST /reminders/subscriptions`: the browser's `PushSubscription.toJSON()`
/// plus the language the reminder should be written in.
#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionInput {
    pub endpoint: String,
    pub keys: SubscriptionKeys,
    /// "en" or "is"; anything else falls back to English.
    pub language: Option<String>,
}

#[derive(Deserialize, ToSchema)]
pub struct SubscriptionKeys {
    pub p256dh: String,
    pub auth: String,
}

/// Body of `DELETE /reminders/subscriptions`.
#[derive(Deserialize, ToSchema)]
pub struct UnsubscribeInput {
    pub endpoint: String,
}

/// A subscription that is due a reminder.
#[derive(FromRow)]
pub struct DueSubscription {
    pub id: i64,
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
    pub language: String,
}
