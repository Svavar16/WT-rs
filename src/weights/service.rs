use sqlx::SqlitePool;

use super::{
    model::{BodyStats, Weight, WeightInput},
    repository,
};
use crate::{
    error::AppError,
    users::{model::User, service as users},
};

pub async fn list(pool: &SqlitePool, user_id: i64) -> Result<Vec<Weight>, AppError> {
    Ok(repository::list(pool, user_id).await?)
}

pub async fn create(
    pool: &SqlitePool,
    user_id: i64,
    input: &WeightInput,
) -> Result<Weight, AppError> {
    validate(input)?;
    let stats = body_stats(&users::get_me(pool, user_id).await?, input.weight);
    Ok(repository::create(pool, user_id, input, &stats).await?)
}

pub async fn update(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
    input: &WeightInput,
) -> Result<Weight, AppError> {
    validate(input)?;
    let stats = body_stats(&users::get_me(pool, user_id).await?, input.weight);
    repository::update(pool, user_id, id, input, &stats)
        .await?
        .ok_or(AppError::NotFound)
}

pub async fn delete(pool: &SqlitePool, user_id: i64, id: i64) -> Result<(), AppError> {
    if repository::delete(pool, user_id, id).await? {
        Ok(())
    } else {
        Err(AppError::NotFound)
    }
}

fn validate(input: &WeightInput) -> Result<(), AppError> {
    if !(input.weight > 0.0 && input.weight < 1000.0) {
        return Err(AppError::BadRequest(
            "weight must be a positive number".into(),
        ));
    }
    if let Some(waist) = input.waist_in_cm
        && !(1..1000).contains(&waist)
    {
        return Err(AppError::BadRequest(
            "waistInCm must be a positive number".into(),
        ));
    }
    Ok(())
}

/// BMI = kg / m², and fat % by the Deurenberg formula, both rounded to 2 decimals.
/// Same as the frontend's mock backend, so both give the same numbers.
fn body_stats(user: &User, weight: f64) -> BodyStats {
    let Some(height) = user.height else {
        return BodyStats {
            bmi: None,
            fat_percentage: None,
        };
    };
    let bmi = weight / (height * height);
    let fat_percentage = match (user.age, user.male) {
        (Some(age), Some(male)) => {
            let sex = if male { 1.0 } else { 0.0 };
            Some(round2(1.2 * bmi + 0.23 * f64::from(age) - 10.8 * sex - 5.4))
        }
        _ => None,
    };
    BodyStats {
        bmi: Some(round2(bmi)),
        fat_percentage,
    }
}

fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(height: Option<f64>, age: Option<i32>, male: Option<bool>) -> User {
        User {
            id: 1,
            email: "a@b.is".into(),
            user_name: None,
            phone_number: None,
            height,
            date_of_birth: None,
            male,
            goal_weight: None,
            age,
        }
    }

    #[test]
    fn computes_bmi_and_fat_percentage() {
        let stats = body_stats(&user(Some(1.8), Some(36), Some(true)), 81.0);
        assert_eq!(stats.bmi, Some(25.0));
        // 1.2 * 25 + 0.23 * 36 - 10.8 - 5.4 = 22.08
        assert_eq!(stats.fat_percentage, Some(22.08));
    }

    #[test]
    fn needs_a_height_for_anything() {
        let stats = body_stats(&user(None, Some(36), Some(true)), 81.0);
        assert_eq!(stats.bmi, None);
        assert_eq!(stats.fat_percentage, None);
    }

    #[test]
    fn needs_age_and_sex_for_fat_percentage() {
        let stats = body_stats(&user(Some(1.8), None, Some(false)), 81.0);
        assert_eq!(stats.bmi, Some(25.0));
        assert_eq!(stats.fat_percentage, None);
    }
}
