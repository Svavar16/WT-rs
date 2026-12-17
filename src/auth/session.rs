//! Sessions: the cookie, the middleware that reads (and renews) it, and the
//! `CurrentUser` extractor handlers use to require a signed-in user.
//!
//! Rolling expiry: a session lasts 30 days from its last renewal, and any request
//! with a session last renewed over a day ago renews it (database and cookie).
//! So you stay signed in as long as you use the app at least once a month.
//!
//! The database keeps only a SHA-256 of each token (`session_id`), so a copy of
//! the database can't be used to sign in. The token itself is 32 random bytes,
//! so a fast hash is enough here; slow hashing is for guessable passwords.

use axum::{
    extract::{FromRequestParts, Request, State},
    http::{header, request::Parts},
    middleware::Next,
    response::{IntoResponse, Response},
};
use axum_extra::extract::{
    CookieJar,
    cookie::{Cookie, SameSite},
};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use std::sync::LazyLock;

use super::repository;
use crate::error::AppError;

pub const COOKIE_NAME: &str = "session";

/// The signed-in user. Adding `user: CurrentUser` to a handler's parameters is
/// axum's `[Authorize]`: without a valid session the handler never runs and the
/// client gets a 401.
#[derive(Clone, Copy)]
pub struct CurrentUser {
    pub id: i64,
}

impl<S: Send + Sync> FromRequestParts<S> for CurrentUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, AppError> {
        // `session_middleware` put it there if the cookie was valid.
        parts
            .extensions
            .get::<CurrentUser>()
            .copied()
            .ok_or(AppError::Unauthorized)
    }
}

/// The `sessions.id` stored for a token: its SHA-256, in hex.
pub fn session_id(token: &str) -> String {
    hex(&Sha256::digest(token.as_bytes()))
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// The cookie that carries the session token. HttpOnly keeps it away from
/// JavaScript; SameSite=Lax stops other sites from sending it with their forms;
/// Secure keeps it off plain HTTP.
pub fn session_cookie(token: String) -> Cookie<'static> {
    Cookie::build((COOKIE_NAME, token))
        .http_only(true)
        .same_site(SameSite::Lax)
        .secure(secure_cookies())
        .path("/")
        .max_age(time::Duration::days(30))
        .build()
}

/// What `jar.remove(...)` needs to delete the cookie: the same name and path.
pub fn removal_cookie() -> Cookie<'static> {
    Cookie::build(COOKIE_NAME)
        .path("/")
        .secure(secure_cookies())
        .build()
}

/// `COOKIE_SECURE=false` turns the Secure flag off, for using the app over plain
/// HTTP on another host (e.g. a phone on the LAN). Browsers accept Secure cookies
/// from http://localhost, so `make dev` works with it on. Read once, on first use.
fn secure_cookies() -> bool {
    static SECURE: LazyLock<bool> =
        LazyLock::new(|| std::env::var("COOKIE_SECURE").map_or(true, |v| v != "false"));
    *SECURE
}

/// Runs before every API handler (like ASP.NET's authentication middleware):
/// looks up the session cookie, stores the `CurrentUser` in the request's
/// extensions, and renews the session when it is due.
pub async fn session_middleware(
    State(pool): State<SqlitePool>,
    jar: CookieJar,
    mut request: Request,
    next: Next,
) -> Response {
    let mut renewed_token = None;

    if let Some(token) = jar.get(COOKIE_NAME).map(|c| c.value().to_owned()) {
        let id = session_id(&token);
        match repository::find_session(&pool, &id).await {
            Ok(Some((user_id, due_for_renewal))) => {
                if due_for_renewal {
                    if let Err(e) = repository::renew_session(&pool, &id).await {
                        return AppError::from(e).into_response();
                    }
                    renewed_token = Some(token);
                }
                request.extensions_mut().insert(CurrentUser { id: user_id });
            }
            Ok(None) => {} // unknown or expired: carry on signed out
            Err(e) => return AppError::from(e).into_response(),
        }
    }

    let mut response = next.run(request).await;

    // Refresh the cookie's Max-Age too, unless the handler set or removed the
    // cookie itself (login, logout, delete account).
    if let Some(token) = renewed_token
        && !response.headers().contains_key(header::SET_COOKIE)
        && let Ok(value) = session_cookie(token).to_string().parse()
    {
        response.headers_mut().append(header::SET_COOKIE, value);
    }
    response
}
