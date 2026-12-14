//! The weekly reminder: on Sunday evening, a push notification to every device
//! whose user hasn't added a weigh-in since Monday.
//!
//! Web Push in short: the browser subscribes with our public (VAPID) key and gets
//! an endpoint URL at its push service (Google, Apple, Mozilla). To notify it we
//! POST an encrypted message to that URL, signed with our private key.

use base64ct::{Base64UrlUnpadded, Encoding};
use chrono::{DateTime, Datelike, Duration, Timelike, Utc, Weekday};
use sqlx::SqlitePool;
use web_push_native::{
    Auth, WebPushBuilder,
    jwt_simple::algorithms::{ECDSAP256PublicKeyLike, ES256KeyPair},
    p256::PublicKey,
};

use super::{
    model::{DueSubscription, SubscriptionInput},
    repository,
};
use crate::error::AppError;

/// Reminders go out from this hour (UTC, which is Iceland's time) on Sunday.
pub const REMINDER_HOUR_UTC: u32 = 18;
const VAPID_KEY_NAME: &str = "vapid_private_key";

/// Sends the pushes. `subject` identifies us to the push services (RFC 8292):
/// a `mailto:` or `https:` URL they can contact about abuse.
pub struct Pusher {
    pub client: reqwest::Client,
    pub subject: String,
}

/// The base64url public key the browser subscribes with.
pub async fn public_key(pool: &SqlitePool) -> Result<String, AppError> {
    let key_pair = vapid_key_pair(pool).await?;
    let public = key_pair.public_key().public_key().to_bytes_uncompressed();
    Ok(Base64UrlUnpadded::encode_string(&public))
}

pub async fn subscribe(
    pool: &SqlitePool,
    user_id: i64,
    input: &SubscriptionInput,
) -> Result<(), AppError> {
    // We POST to this URL later, so only accept a real https push endpoint.
    let valid_endpoint =
        input.endpoint.starts_with("https://") && input.endpoint.parse::<axum::http::Uri>().is_ok();
    if !valid_endpoint {
        return Err(AppError::BadRequest("endpoint must be an https URL".into()));
    }
    if decode_keys(&input.keys.p256dh, &input.keys.auth).is_none() {
        return Err(AppError::BadRequest("Invalid subscription keys".into()));
    }
    let language = match input.language.as_deref() {
        Some("is") => "is",
        _ => "en",
    };
    repository::save(pool, user_id, input, language).await?;
    Ok(())
}

pub async fn unsubscribe(pool: &SqlitePool, user_id: i64, endpoint: &str) -> Result<(), AppError> {
    repository::delete(pool, user_id, endpoint).await?;
    Ok(())
}

/// Runs forever: checks every 10 minutes whether reminders are due. Started from `main`.
pub async fn run(pool: SqlitePool, pusher: Pusher) {
    let mut interval = tokio::time::interval(std::time::Duration::from_secs(10 * 60));
    loop {
        interval.tick().await;
        match send_due(&pool, &pusher, Utc::now()).await {
            Ok(0) => {}
            Ok(sent) => tracing::info!("sent {sent} weekly reminder(s)"),
            Err(_) => {} // AppError::Internal already logged it
        }
    }
}

/// Sends every reminder due at `now`; returns how many were delivered.
/// Each subscription gets at most one per week, so calling this often is fine.
pub async fn send_due(
    pool: &SqlitePool,
    pusher: &Pusher,
    now: DateTime<Utc>,
) -> Result<usize, AppError> {
    if now.weekday() != Weekday::Sun || now.hour() < REMINDER_HOUR_UTC {
        return Ok(0);
    }
    let due = repository::due(pool, &iso(week_start(now))).await?;
    if due.is_empty() {
        return Ok(0);
    }
    let key_pair = vapid_key_pair(pool).await?;
    let mut sent = 0;
    for subscription in due {
        match push(pusher, &key_pair, &subscription).await {
            Ok(status) if status.is_success() => {
                repository::mark_sent(pool, subscription.id, &iso(now)).await?;
                sent += 1;
            }
            // The browser unsubscribed or the user revoked permission: forget it.
            Ok(status) if status.as_u16() == 404 || status.as_u16() == 410 => {
                repository::delete_by_id(pool, subscription.id).await?;
            }
            // Anything else may be temporary; the next check tries again.
            Ok(status) => tracing::warn!("push service answered {status}"),
            Err(err) => tracing::warn!("push failed: {err}"),
        }
    }
    Ok(sent)
}

async fn push(
    pusher: &Pusher,
    key_pair: &ES256KeyPair,
    subscription: &DueSubscription,
) -> Result<reqwest::StatusCode, Box<dyn std::error::Error + Send + Sync>> {
    let (public, auth) =
        decode_keys(&subscription.p256dh, &subscription.auth).ok_or("stored keys are invalid")?;
    let request = WebPushBuilder::new(subscription.endpoint.parse()?, public, auth)
        .with_vapid(key_pair, &pusher.subject)
        .build(payload(&subscription.language))?;
    let response = pusher
        .client
        .execute(reqwest::Request::try_from(request)?)
        .await?;
    Ok(response.status())
}

/// The message in the shape Angular's service worker shows as a notification;
/// tapping it opens the app.
fn payload(language: &str) -> String {
    let (title, body) = match language {
        "is" => (
            "Tími til að vigta sig",
            "Þú hefur ekki skráð þyngd í þessari viku.",
        ),
        _ => ("Time to weigh in", "You haven't added a weight this week."),
    };
    serde_json::json!({
        "notification": {
            "title": title,
            "body": body,
            "icon": "/icons/icon-192x192.png",
            "tag": "weekly-reminder",
            "data": {
                "onActionClick": {
                    "default": { "operation": "navigateLastFocusedOrOpen", "url": "/" }
                }
            }
        }
    })
    .to_string()
}

/// Our VAPID key pair, created and stored on first use. It must never change:
/// every existing subscription is tied to it.
async fn vapid_key_pair(pool: &SqlitePool) -> Result<ES256KeyPair, AppError> {
    let stored = match repository::find_secret(pool, VAPID_KEY_NAME).await? {
        Some(value) => value,
        None => {
            let new = Base64UrlUnpadded::encode_string(&ES256KeyPair::generate().to_bytes());
            repository::insert_secret(pool, VAPID_KEY_NAME, &new).await?
        }
    };
    Base64UrlUnpadded::decode_vec(&stored)
        .ok()
        .and_then(|bytes| ES256KeyPair::from_bytes(&bytes).ok())
        .ok_or_else(|| AppError::Internal("stored VAPID key is invalid".into()))
}

fn decode_keys(p256dh: &str, auth: &str) -> Option<(PublicKey, Auth)> {
    let public = PublicKey::from_sec1_bytes(&Base64UrlUnpadded::decode_vec(p256dh).ok()?).ok()?;
    let auth = Auth::try_from(Base64UrlUnpadded::decode_vec(auth).ok()?.as_slice()).ok()?;
    Some((public, auth))
}

/// Monday 00:00 UTC of `now`'s week.
fn week_start(now: DateTime<Utc>) -> DateTime<Utc> {
    let days_since_monday = i64::from(now.weekday().num_days_from_monday());
    let monday = now.date_naive() - Duration::days(days_since_monday);
    monday.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc()
}

/// The same format as the database's `created` columns, so strings compare in time order.
fn iso(time: DateTime<Utc>) -> String {
    time.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(s: &str) -> DateTime<Utc> {
        s.parse().unwrap()
    }

    #[test]
    fn the_week_starts_on_monday_at_midnight() {
        // 2026-12-13 is a Sunday.
        assert_eq!(
            iso(week_start(at("2026-12-13T19:30:00Z"))),
            "2026-12-07T00:00:00.000Z"
        );
        assert_eq!(
            iso(week_start(at("2026-12-07T00:00:00Z"))),
            "2026-12-07T00:00:00.000Z"
        );
    }

    #[test]
    fn the_payload_is_in_the_subscription_language() {
        assert!(payload("is").contains("vigta"));
        assert!(payload("en").contains("weigh in"));
        assert!(payload("de").contains("weigh in"));
    }
}
