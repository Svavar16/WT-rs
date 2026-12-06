use sqlx::SqlitePool;

use super::{
    model::{UpdateUserInput, User},
    repository,
};
use crate::error::AppError;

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
    Ok(())
}
