use sqlx::SqlitePool;

use super::{model::CredentialsInput, password, repository};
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

/// Unknown email and wrong password both give the same 401, so the response
/// doesn't reveal which emails have an account.
pub async fn login(pool: &SqlitePool, input: CredentialsInput) -> Result<(User, String), AppError> {
    let email = input.email.trim().to_lowercase();
    let (user_id, hash) = repository::find_credentials(pool, &email)
        .await?
        .ok_or(AppError::Unauthorized)?;
    if !password::verify(input.password, hash).await? {
        return Err(AppError::Unauthorized);
    }
    repository::delete_expired_sessions(pool).await?;
    let token = start_session(pool, user_id).await?;
    let user = crate::users::service::get_me(pool, user_id).await?;
    Ok((user, token))
}

pub async fn logout(pool: &SqlitePool, token: &str) -> Result<(), AppError> {
    repository::delete_session(pool, token).await?;
    Ok(())
}

async fn start_session(pool: &SqlitePool, user_id: i64) -> Result<String, AppError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| AppError::Internal(e.to_string()))?;
    let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    repository::create_session(pool, &token, user_id).await?;
    Ok(token)
}
