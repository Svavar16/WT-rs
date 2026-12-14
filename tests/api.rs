//! End-to-end API tests: each sends real HTTP requests through the whole router
//! (middleware, extractors, handlers, SQLite in memory). Run with `cargo test`.

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode, header},
};
use serde_json::{Value, json};
use sqlx::{SqlitePool, sqlite::SqlitePoolOptions};
use tower::ServiceExt;
use weight_tracker::build_router;

/// A tiny browser: remembers the session cookie between requests, like the real one.
struct Client {
    app: Router,
    pool: SqlitePool,
    cookie: Option<String>,
}

struct Reply {
    status: StatusCode,
    body: Value,
    set_cookie: Option<String>,
}

impl Client {
    async fn new() -> Self {
        let pool = SqlitePoolOptions::new()
            .max_connections(1) // each in-memory connection is its own database
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!().run(&pool).await.unwrap();
        Client {
            app: build_router(pool.clone()),
            pool,
            cookie: None,
        }
    }

    /// A second client on the same database, signed out (another user's browser).
    fn other_browser(&self) -> Self {
        Client {
            app: self.app.clone(),
            pool: self.pool.clone(),
            cookie: None,
        }
    }

    async fn send(&mut self, method: &str, path: &str, body: Option<Value>) -> Reply {
        let mut request = Request::builder().method(method).uri(path);
        if let Some(cookie) = &self.cookie {
            request = request.header(header::COOKIE, cookie);
        }
        let request = match body {
            Some(json) => request
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(json.to_string())),
            None => request.body(Body::empty()),
        }
        .unwrap();

        let response = self.app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let set_cookie = response
            .headers()
            .get(header::SET_COOKIE)
            .map(|v| v.to_str().unwrap().to_string());
        if let Some(header) = &set_cookie {
            // "session=abc; HttpOnly; ..." -> keep "session=abc"; an empty value means removed.
            let pair = header.split(';').next().unwrap().to_string();
            self.cookie = if pair.ends_with('=') {
                None
            } else {
                Some(pair)
            };
        }
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        Reply {
            status,
            body,
            set_cookie,
        }
    }

    async fn register(&mut self, email: &str) -> Reply {
        self.send(
            "POST",
            "/api/v1/auth/register",
            Some(json!({ "email": email, "password": "longenough" })),
        )
        .await
    }

    /// Registers and fills in the profile, so BMI and fat % can be computed.
    async fn signed_up_with_profile(email: &str) -> Self {
        let mut client = Client::new().await;
        client.register(email).await;
        let profile = json!({
            "userName": null, "phoneNumber": null, "height": 1.8,
            "dateOfBirth": "1990-01-01", "male": true, "goalWeight": 80.0
        });
        client.send("PUT", "/api/v1/users/me", Some(profile)).await;
        client
    }
}

// ---- Register, login, logout ---------------------------------------------------

#[tokio::test]
async fn register_creates_the_account_and_signs_in() {
    let mut client = Client::new().await;

    let reply = client.register("  New@Example.COM ").await;

    assert_eq!(reply.status, StatusCode::CREATED);
    assert_eq!(
        reply.body["email"], "new@example.com",
        "email is normalized"
    );
    let cookie = reply.set_cookie.unwrap();
    assert!(cookie.contains("HttpOnly"));
    assert!(cookie.contains("Max-Age=2592000"), "30 days: {cookie}");

    let me = client.send("GET", "/api/v1/users/me", None).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.body["email"], "new@example.com");
}

#[tokio::test]
async fn register_rejects_a_taken_email_whatever_its_case() {
    let mut client = Client::new().await;
    client.register("taken@b.is").await;

    let reply = client.other_browser().register("TAKEN@b.is").await;

    assert_eq!(reply.status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn register_validates_email_and_password() {
    let mut client = Client::new().await;
    let send = |email: &str, password: &str| json!({ "email": email, "password": password });

    let no_at = client
        .send(
            "POST",
            "/api/v1/auth/register",
            Some(send("nope", "longenough")),
        )
        .await;
    let short = client
        .send(
            "POST",
            "/api/v1/auth/register",
            Some(send("a@b.is", "short")),
        )
        .await;

    assert_eq!(no_at.status, StatusCode::BAD_REQUEST);
    assert_eq!(short.status, StatusCode::BAD_REQUEST);
    assert_eq!(
        short.body["error"],
        "Password must be at least 8 characters"
    );
}

#[tokio::test]
async fn login_needs_the_right_password() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;
    let mut browser = client.other_browser();
    let login = |email: &str, password: &str| json!({ "email": email, "password": password });

    let wrong = browser
        .send(
            "POST",
            "/api/v1/auth/login",
            Some(login("a@b.is", "wrongpassword")),
        )
        .await;
    let unknown = browser
        .send(
            "POST",
            "/api/v1/auth/login",
            Some(login("who@b.is", "longenough")),
        )
        .await;
    let right = browser
        .send(
            "POST",
            "/api/v1/auth/login",
            Some(login("A@b.is", "longenough")),
        )
        .await;

    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    assert_eq!(unknown.status, StatusCode::UNAUTHORIZED);
    assert_eq!(right.status, StatusCode::OK);
    assert_eq!(right.body["email"], "a@b.is");
    let me = browser.send("GET", "/api/v1/users/me", None).await;
    assert_eq!(me.status, StatusCode::OK);
}

#[tokio::test]
async fn signed_out_or_bad_cookie_is_401() {
    let mut client = Client::new().await;
    assert_eq!(
        client.send("GET", "/api/v1/users/me", None).await.status,
        StatusCode::UNAUTHORIZED
    );

    client.cookie = Some("session=made-up".into());
    assert_eq!(
        client.send("GET", "/api/v1/weights", None).await.status,
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn logout_ends_the_session_on_the_server_too() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;
    let old_cookie = client.cookie.clone();

    let reply = client.send("POST", "/api/v1/auth/logout", None).await;

    assert_eq!(reply.status, StatusCode::NO_CONTENT);
    assert!(client.cookie.is_none(), "the cookie is removed");
    // Even a stolen copy of the cookie no longer works.
    client.cookie = old_cookie;
    assert_eq!(
        client.send("GET", "/api/v1/users/me", None).await.status,
        StatusCode::UNAUTHORIZED
    );
}

// ---- Rolling sessions -------------------------------------------------------------

async fn set_session_expiry(client: &Client, sqlite_modifier: &str) {
    sqlx::query("UPDATE sessions SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)")
        .bind(sqlite_modifier)
        .execute(&client.pool)
        .await
        .unwrap();
}

async fn days_left(client: &Client) -> f64 {
    sqlx::query_scalar("SELECT julianday(expires_at) - julianday('now') FROM sessions")
        .fetch_one(&client.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn a_fresh_session_is_not_renewed_on_every_request() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;

    let reply = client.send("GET", "/api/v1/users/me", None).await;

    assert_eq!(reply.status, StatusCode::OK);
    assert!(reply.set_cookie.is_none(), "renewed at most once a day");
}

#[tokio::test]
async fn using_the_app_renews_the_session_to_30_days() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;
    set_session_expiry(&client, "+10 days").await; // last used 20 days ago

    let reply = client.send("GET", "/api/v1/weights", None).await;

    assert_eq!(reply.status, StatusCode::OK);
    assert!(reply.set_cookie.unwrap().contains("Max-Age=2592000"));
    assert!(days_left(&client).await > 29.9);
}

#[tokio::test]
async fn an_expired_session_signs_you_out() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;
    set_session_expiry(&client, "-1 minutes").await;

    let reply = client.send("GET", "/api/v1/users/me", None).await;

    assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
}

// ---- Profile ------------------------------------------------------------------------

#[tokio::test]
async fn update_me_saves_the_profile_and_clears_null_fields() {
    let mut client = Client::signed_up_with_profile("a@b.is").await;

    let me = client.send("GET", "/api/v1/users/me", None).await.body;
    assert_eq!(me["height"], 1.8);
    assert_eq!(me["goalWeight"], 80.0);
    assert!(me["age"].as_i64().unwrap() >= 36);

    let cleared = client
        .send(
            "PUT",
            "/api/v1/users/me",
            Some(json!({ "height": 1.8, "goalWeight": null })),
        )
        .await;
    assert_eq!(cleared.body["goalWeight"], Value::Null);
    assert_eq!(cleared.body["dateOfBirth"], Value::Null);
}

#[tokio::test]
async fn update_me_rejects_out_of_range_values() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;

    for body in [json!({ "height": 187 }), json!({ "goalWeight": 5 })] {
        let reply = client.send("PUT", "/api/v1/users/me", Some(body)).await;
        assert_eq!(reply.status, StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn change_password_checks_the_current_one() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;
    let change =
        |current: &str, new: &str| json!({ "currentPassword": current, "newPassword": new });

    let wrong = client
        .send(
            "PUT",
            "/api/v1/users/me/password",
            Some(change("nope", "newpassword")),
        )
        .await;
    let ok = client
        .send(
            "PUT",
            "/api/v1/users/me/password",
            Some(change("longenough", "newpassword")),
        )
        .await;

    // 400, not 401: a 401 would make the client think the session expired.
    assert_eq!(wrong.status, StatusCode::BAD_REQUEST);
    assert_eq!(ok.status, StatusCode::NO_CONTENT);
    let login = client
        .other_browser()
        .send(
            "POST",
            "/api/v1/auth/login",
            Some(json!({ "email": "a@b.is", "password": "newpassword" })),
        )
        .await;
    assert_eq!(login.status, StatusCode::OK);
}

#[tokio::test]
async fn delete_account_removes_everything() {
    let mut client = Client::signed_up_with_profile("a@b.is").await;
    client
        .send(
            "POST",
            "/api/v1/weights",
            Some(json!({ "weight": 85, "waistInCm": null })),
        )
        .await;

    let wrong = client
        .send(
            "DELETE",
            "/api/v1/users/me",
            Some(json!({ "password": "nope" })),
        )
        .await;
    let ok = client
        .send(
            "DELETE",
            "/api/v1/users/me",
            Some(json!({ "password": "longenough" })),
        )
        .await;

    assert_eq!(wrong.status, StatusCode::BAD_REQUEST);
    assert_eq!(ok.status, StatusCode::NO_CONTENT);
    assert!(client.cookie.is_none());
    let (users, weights, sessions): (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM users), (SELECT COUNT(*) FROM weights), (SELECT COUNT(*) FROM sessions)",
    )
    .fetch_one(&client.pool)
    .await
    .unwrap();
    assert_eq!((users, weights, sessions), (0, 0, 0));
}

// ---- Weights --------------------------------------------------------------------------

#[tokio::test]
async fn weights_crud_with_computed_stats() {
    let mut client = Client::signed_up_with_profile("a@b.is").await;

    let created = client
        .send(
            "POST",
            "/api/v1/weights",
            Some(json!({ "weight": 81, "waistInCm": 90 })),
        )
        .await;
    assert_eq!(created.status, StatusCode::CREATED);
    assert_eq!(created.body["bmi"], 25.0);
    assert!(created.body["fatPercentage"].is_number());
    assert!(created.body["created"].as_str().unwrap().ends_with('Z'));
    let id = created.body["id"].as_i64().unwrap();

    let updated = client
        .send(
            "PUT",
            &format!("/api/v1/weights/{id}"),
            Some(json!({ "weight": 80, "waistInCm": null })),
        )
        .await;
    assert_eq!(updated.status, StatusCode::OK);
    assert_eq!(updated.body["weight"], 80.0);
    assert_eq!(updated.body["waistInCm"], Value::Null);

    let list = client.send("GET", "/api/v1/weights", None).await;
    assert_eq!(list.body.as_array().unwrap().len(), 1);

    let deleted = client
        .send("DELETE", &format!("/api/v1/weights/{id}"), None)
        .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    let again = client
        .send("DELETE", &format!("/api/v1/weights/{id}"), None)
        .await;
    assert_eq!(again.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn weights_are_listed_newest_first() {
    let mut client = Client::signed_up_with_profile("a@b.is").await;
    for weight in [90, 89, 88] {
        client
            .send(
                "POST",
                "/api/v1/weights",
                Some(json!({ "weight": weight, "waistInCm": null })),
            )
            .await;
    }

    let list = client.send("GET", "/api/v1/weights", None).await.body;
    let weights: Vec<f64> = list
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["weight"].as_f64().unwrap())
        .collect();

    assert_eq!(weights, vec![88.0, 89.0, 90.0]);
}

#[tokio::test]
async fn nobody_sees_or_changes_another_users_weights() {
    let mut alice = Client::signed_up_with_profile("alice@b.is").await;
    let id = alice
        .send(
            "POST",
            "/api/v1/weights",
            Some(json!({ "weight": 70, "waistInCm": null })),
        )
        .await
        .body["id"]
        .as_i64()
        .unwrap();
    let mut bob = alice.other_browser();
    bob.register("bob@b.is").await;
    let path = format!("/api/v1/weights/{id}");

    let list = bob.send("GET", "/api/v1/weights", None).await;
    let edit = bob
        .send(
            "PUT",
            &path,
            Some(json!({ "weight": 1, "waistInCm": null })),
        )
        .await;
    let delete = bob.send("DELETE", &path, None).await;

    assert_eq!(list.body, json!([]));
    assert_eq!(edit.status, StatusCode::NOT_FOUND);
    assert_eq!(delete.status, StatusCode::NOT_FOUND);
    let still_there = alice.send("GET", "/api/v1/weights", None).await.body;
    assert_eq!(still_there[0]["weight"], 70.0);
}

#[tokio::test]
async fn weights_validate_input() {
    let mut client = Client::signed_up_with_profile("a@b.is").await;

    for body in [
        json!({ "weight": 0 }),
        json!({ "weight": 80, "waistInCm": -5 }),
    ] {
        let reply = client.send("POST", "/api/v1/weights", Some(body)).await;
        assert_eq!(reply.status, StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn unknown_api_paths_are_a_json_404() {
    let mut client = Client::new().await;

    let reply = client.send("GET", "/api/v1/nothing-here", None).await;

    assert_eq!(reply.status, StatusCode::NOT_FOUND);
    assert!(reply.body["error"].is_string());
}

// ---- Weekly push reminder ------------------------------------------------------

// A real browser subscription's keys (from web-push-native's docs); the endpoint
// is ours, so the tests can see what the server sends.
const P256DH: &str =
    "BLn9b-VR0ca83knDNZ32dCHGyjJp-1riX9ZTN40MqV8K_LpQmLqxC_DoHvqvFXO_nGdAB4W9dogZb_sM-uV4JbY";
const AUTH: &str = "_ordMnz7uTCmrpBTeUV4Bw";

fn subscription(endpoint: &str) -> Value {
    json!({ "endpoint": endpoint, "keys": { "p256dh": P256DH, "auth": AUTH }, "language": "is" })
}

/// A fake push service on a random local port. Answers every push with `status`
/// and records the headers of each request it got.
async fn fake_push_service(
    status: StatusCode,
) -> (
    String,
    std::sync::Arc<std::sync::Mutex<Vec<axum::http::HeaderMap>>>,
) {
    use std::sync::{Arc, Mutex};
    let received: Arc<Mutex<Vec<axum::http::HeaderMap>>> = Arc::default();
    let log = received.clone();
    let app = Router::new().route(
        "/push/{id}",
        axum::routing::post(move |headers: axum::http::HeaderMap| async move {
            log.lock().unwrap().push(headers);
            status
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/push/device1", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    (url, received)
}

/// The API only accepts https endpoints, so the test stores its http one directly.
async fn store_subscription(client: &Client, user_id: i64, endpoint: &str) {
    sqlx::query(
        "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)",
    )
    .bind(user_id)
    .bind(endpoint)
    .bind(P256DH)
    .bind(AUTH)
    .execute(&client.pool)
    .await
    .unwrap();
}

async fn add_weight_at(client: &Client, user_id: i64, created: &str) {
    sqlx::query("INSERT INTO weights (user_id, weight, created) VALUES (?, 80, ?)")
        .bind(user_id)
        .bind(created)
        .execute(&client.pool)
        .await
        .unwrap();
}

async fn send_reminders_at(client: &Client, now: &str) -> usize {
    let pusher = weight_tracker::reminders::service::Pusher {
        client: reqwest::Client::new(),
        subject: "mailto:test@example.com".into(),
    };
    weight_tracker::reminders::service::send_due(&client.pool, &pusher, now.parse().unwrap())
        .await
        .unwrap_or_else(|_| panic!("send_due failed"))
}

async fn subscription_count(client: &Client) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM push_subscriptions")
        .fetch_one(&client.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn the_public_key_is_created_once_and_kept() {
    let mut client = Client::new().await;
    assert_eq!(
        client
            .send("GET", "/api/v1/reminders/public-key", None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    client.register("a@b.is").await;

    let first = client
        .send("GET", "/api/v1/reminders/public-key", None)
        .await;
    let second = client
        .send("GET", "/api/v1/reminders/public-key", None)
        .await;

    assert_eq!(first.status, StatusCode::OK);
    let key = first.body["publicKey"].as_str().unwrap();
    assert_eq!(key.len(), 87, "65-byte uncompressed P-256 key in base64url");
    assert_eq!(second.body["publicKey"], key);
}

#[tokio::test]
async fn subscribing_validates_and_unsubscribing_removes_only_your_own() {
    let mut client = Client::new().await;
    client.register("a@b.is").await;
    let endpoint = "https://push.example.com/abc";

    let http = client
        .send(
            "POST",
            "/api/v1/reminders/subscriptions",
            Some(subscription("http://evil.local/x")),
        )
        .await;
    let mut bad_keys = subscription(endpoint);
    bad_keys["keys"]["auth"] = json!("nope");
    let bad_keys = client
        .send("POST", "/api/v1/reminders/subscriptions", Some(bad_keys))
        .await;
    assert_eq!(http.status, StatusCode::BAD_REQUEST);
    assert_eq!(bad_keys.status, StatusCode::BAD_REQUEST);

    let ok = client
        .send(
            "POST",
            "/api/v1/reminders/subscriptions",
            Some(subscription(endpoint)),
        )
        .await;
    assert_eq!(ok.status, StatusCode::NO_CONTENT);
    // Subscribing again (e.g. after reinstalling) doesn't duplicate it.
    client
        .send(
            "POST",
            "/api/v1/reminders/subscriptions",
            Some(subscription(endpoint)),
        )
        .await;
    assert_eq!(subscription_count(&client).await, 1);

    let mut other = client.other_browser();
    other.register("other@b.is").await;
    let unsubscribe = json!({ "endpoint": endpoint });
    other
        .send(
            "DELETE",
            "/api/v1/reminders/subscriptions",
            Some(unsubscribe.clone()),
        )
        .await;
    assert_eq!(subscription_count(&client).await, 1, "not theirs to remove");

    let removed = client
        .send(
            "DELETE",
            "/api/v1/reminders/subscriptions",
            Some(unsubscribe),
        )
        .await;
    assert_eq!(removed.status, StatusCode::NO_CONTENT);
    assert_eq!(subscription_count(&client).await, 0);
}

#[tokio::test]
async fn the_reminder_goes_out_on_sunday_evening_once_when_no_weight_this_week() {
    let (endpoint, received) = fake_push_service(StatusCode::CREATED).await;
    let mut client = Client::new().await;
    let user_id = client.register("a@b.is").await.body["id"].as_i64().unwrap();
    store_subscription(&client, user_id, &endpoint).await;
    // A weigh-in last week doesn't count. 2026-11-29 is a Sunday.
    add_weight_at(&client, user_id, "2026-11-22T09:00:00.000Z").await;

    assert_eq!(
        send_reminders_at(&client, "2026-11-28T20:00:00Z").await,
        0,
        "Saturday"
    );
    assert_eq!(
        send_reminders_at(&client, "2026-11-29T17:59:00Z").await,
        0,
        "too early"
    );
    assert_eq!(send_reminders_at(&client, "2026-11-29T18:00:00Z").await, 1);
    assert_eq!(
        send_reminders_at(&client, "2026-11-29T18:10:00Z").await,
        0,
        "once a week"
    );

    let headers = received.lock().unwrap()[0].clone();
    assert_eq!(headers["content-encoding"], "aes128gcm");
    assert!(
        headers["authorization"]
            .to_str()
            .unwrap()
            .starts_with("vapid t=")
    );

    // The next week they weighed in on Monday: no reminder.
    add_weight_at(&client, user_id, "2026-11-30T07:00:00.000Z").await;
    assert_eq!(send_reminders_at(&client, "2026-12-06T18:00:00Z").await, 0);
    // The week after, nothing again: reminded.
    assert_eq!(send_reminders_at(&client, "2026-12-13T18:00:00Z").await, 1);
}

#[tokio::test]
async fn a_subscription_the_push_service_calls_gone_is_forgotten() {
    let (endpoint, _) = fake_push_service(StatusCode::GONE).await;
    let mut client = Client::new().await;
    let user_id = client.register("a@b.is").await.body["id"].as_i64().unwrap();
    store_subscription(&client, user_id, &endpoint).await;

    assert_eq!(send_reminders_at(&client, "2026-11-29T18:00:00Z").await, 0);
    assert_eq!(subscription_count(&client).await, 0);
}
