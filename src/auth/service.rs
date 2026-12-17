use sqlx::SqlitePool;

use super::{
    limiter::LoginLimiter,
    model::CredentialsInput,
    password, repository,
    session::{hex, session_id},
};
use crate::{error::AppError, users::model::User};

pub async fn register(
    pool: &SqlitePool,
    input: CredentialsInput,
) -> Result<(User, String), AppError> {
    let email = input.email.trim().to_lowercase();
    if !email.contains('@') {
        return Err(AppError::BadRequest("Email must contain @".to_string()));
    }
    password::check_length(&input.password)?;
    let password_hash = password::hash(input.password).await?;
    let new_user = repository::create_user(pool, &email, &password_hash)
        .await
        .map_err(|e| match e {
            sqlx::Error::Database(db) if db.is_unique_violation() => {
                AppError::Conflict("Email already registered".into())
            }
            other => other.into(),
        })?;
    let token = start_session(pool, new_user.id).await?;
    Ok((new_user.into(), token))
}

/// Unknown email and wrong password both give the same 401 after the same
/// argon2 work, so neither the response nor its timing reveals which emails
/// have an account. Too many failures for an email give 429 (see `limiter`).
pub async fn login(
    pool: &SqlitePool,
    limiter: &LoginLimiter,
    input: CredentialsInput,
) -> Result<(User, String), AppError> {
    let email = input.email.trim().to_lowercase();
    limiter.check(&email)?;
    let verified = match repository::find_credentials(pool, &email).await? {
        Some((user_id, hash)) => password::verify(input.password, hash)
            .await?
            .then_some(user_id),
        None => {
            password::verify_dummy(input.password).await?;
            None
        }
    };
    let Some(user_id) = verified else {
        limiter.record_failure(&email);
        return Err(AppError::Unauthorized);
    };
    limiter.clear(&email);
    repository::delete_expired_sessions(pool).await?;
    let token = start_session(pool, user_id).await?;
    let user = crate::users::service::get_me(pool, user_id).await?;
    Ok((user, token))
}

pub async fn logout(pool: &SqlitePool, token: &str) -> Result<(), AppError> {
    repository::delete_session(pool, &session_id(token)).await?;
    Ok(())
}

async fn start_session(pool: &SqlitePool, user_id: i64) -> Result<String, AppError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| AppError::Internal(e.to_string()))?;
    let token = hex(&bytes);
    repository::create_session(pool, &session_id(&token), user_id).await?;
    Ok(token)
}
