use sqlx::SqlitePool;

use super::{
    model::{ChangePasswordInput, DeleteAccountInput, UpdateUserInput, User},
    repository,
};
use crate::{
    auth::{limiter::LoginLimiter, password},
    error::AppError,
};

pub async fn get_me(pool: &SqlitePool, id: i64) -> Result<User, AppError> {
    let row = repository::find_by_id(pool, id)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(row.into())
}

pub async fn update_me(
    pool: &SqlitePool,
    id: i64,
    input: &UpdateUserInput,
) -> Result<User, AppError> {
    validate(input)?;
    let row = repository::update(pool, id, input)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(row.into())
}

// Checks the input before it reaches the database. `Ok(())` means "nothing wrong".
fn validate(input: &UpdateUserInput) -> Result<(), AppError> {
    // Height is in metres; 187 means someone typed centimetres.
    if let Some(height) = input.height
        && !(0.5..=2.5).contains(&height)
    {
        return Err(AppError::BadRequest(
            "height must be in metres, between 0.5 and 2.5".into(),
        ));
    }
    if let Some(dob) = input.date_of_birth
        && dob > chrono::Utc::now().date_naive()
    {
        return Err(AppError::BadRequest(
            "dateOfBirth can't be in the future".into(),
        ));
    }
    if let Some(goal) = input.goal_weight
        && !(20.0..=500.0).contains(&goal)
    {
        return Err(AppError::BadRequest(
            "goalWeight must be between 20 and 500 kg".into(),
        ));
    }
    Ok(())
}

// A wrong password here is 400, not 401: the client treats 401 as "session expired".
/// Also signs out every other device, in case the password was changed because
/// someone else knew it; `session_id` (this device's) stays signed in.
pub async fn change_password(
    pool: &SqlitePool,
    limiter: &LoginLimiter,
    id: i64,
    session_id: &str,
    input: ChangePasswordInput,
) -> Result<(), AppError> {
    if !password_matches(pool, limiter, id, input.current_password).await? {
        return Err(AppError::BadRequest("Current password is wrong".into()));
    }
    password::check_length(&input.new_password)?;
    let hash = password::hash(input.new_password).await?;
    repository::set_password_hash(pool, id, &hash).await?;
    repository::delete_other_sessions(pool, id, session_id).await?;
    Ok(())
}

pub async fn delete_account(
    pool: &SqlitePool,
    limiter: &LoginLimiter,
    id: i64,
    input: DeleteAccountInput,
) -> Result<(), AppError> {
    if !password_matches(pool, limiter, id, input.password).await? {
        return Err(AppError::BadRequest("Password is wrong".into()));
    }
    repository::delete(pool, id).await?;
    Ok(())
}

/// The password check of a signed-in user, limited like login (a stolen session
/// shouldn't make guessing the password easy): 429 after too many failures.
async fn password_matches(
    pool: &SqlitePool,
    limiter: &LoginLimiter,
    id: i64,
    password: String,
) -> Result<bool, AppError> {
    let key = format!("user:{id}");
    limiter.check(&key)?;
    let hash = repository::find_password_hash(pool, id)
        .await?
        .ok_or(AppError::NotFound)?;
    let matches = password::verify(password, hash).await?;
    if matches {
        limiter.clear(&key);
    } else {
        limiter.record_failure(&key);
    }
    Ok(matches)
}
