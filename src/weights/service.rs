use sqlx::SqlitePool;

use super::{
    model::{BodyStats, FatMethod, Weight, WeightInput},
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
    let stats = body_stats(&users::get_me(pool, user_id).await?, input)?;
    Ok(repository::create(pool, user_id, input, &stats).await?)
}

pub async fn update(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
    input: &WeightInput,
) -> Result<Weight, AppError> {
    validate(input)?;
    let stats = body_stats(&users::get_me(pool, user_id).await?, input)?;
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
    for (field, value) in [
        ("waistInCm", input.waist_in_cm),
        ("neckInCm", input.neck_in_cm),
        ("hipInCm", input.hip_in_cm),
    ] {
        if let Some(cm) = value
            && !(1..1000).contains(&cm)
        {
            return Err(AppError::BadRequest(format!(
                "{field} must be a positive number"
            )));
        }
    }
    Ok(())
}

/// BMI = kg / m², and fat % by the Navy method when the weigh-in has the
/// measurements it needs, else by Deurenberg; all rounded to 2 decimals.
/// Same as the frontend's mock backend, so both give the same numbers.
fn body_stats(user: &User, input: &WeightInput) -> Result<BodyStats, AppError> {
    let Some(height) = user.height else {
        return Ok(BodyStats {
            bmi: None,
            fat_percentage: None,
            fat_method: None,
        });
    };
    let bmi = input.weight / (height * height);
    let (fat_percentage, fat_method) = if let Some(navy) = navy_fat(user, height, input)? {
        (Some(navy), Some(FatMethod::Navy))
    } else if let (Some(age), Some(male)) = (user.age, user.male) {
        let sex = if male { 1.0 } else { 0.0 };
        let deurenberg = 1.2 * bmi + 0.23 * f64::from(age) - 10.8 * sex - 5.4;
        (Some(deurenberg), Some(FatMethod::Bmi))
    } else {
        (None, None)
    };
    Ok(BodyStats {
        bmi: Some(round2(bmi)),
        fat_percentage: fat_percentage.map(round2),
        fat_method,
    })
}

/// U.S. Navy body fat %, from waist and neck (plus hip for women) and the height
/// in metres. `Ok(None)` when the weigh-in or profile lacks what it needs.
fn navy_fat(user: &User, height: f64, input: &WeightInput) -> Result<Option<f64>, AppError> {
    let (Some(male), Some(waist), Some(neck)) = (user.male, input.waist_in_cm, input.neck_in_cm)
    else {
        return Ok(None);
    };
    let (girth, a, b, c) = if male {
        (waist - neck, 1.0324, 0.19077, 0.15456)
    } else {
        let Some(hip) = input.hip_in_cm else {
            return Ok(None);
        };
        (waist + hip - neck, 1.29579, 0.35004, 0.22100)
    };
    // The formula takes the log of the girth, which must be positive.
    if girth <= 0 {
        return Err(AppError::BadRequest(
            "waist must be larger than neck".into(),
        ));
    }
    let height_cm = height * 100.0;
    let density = a - b * (girth as f64).log10() + c * height_cm.log10();
    Ok(Some(495.0 / density - 450.0))
}

fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(waist: Option<i64>, neck: Option<i64>, hip: Option<i64>) -> WeightInput {
        WeightInput {
            weight: 81.0,
            waist_in_cm: waist,
            neck_in_cm: neck,
            hip_in_cm: hip,
        }
    }

    fn weight_only() -> WeightInput {
        input(None, None, None)
    }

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
        let stats = body_stats(&user(Some(1.8), Some(36), Some(true)), &weight_only()).unwrap();
        assert_eq!(stats.bmi, Some(25.0));
        // 1.2 * 25 + 0.23 * 36 - 10.8 - 5.4 = 22.08
        assert_eq!(stats.fat_percentage, Some(22.08));
        assert_eq!(stats.fat_method, Some(FatMethod::Bmi));
    }

    #[test]
    fn needs_a_height_for_anything() {
        let stats = body_stats(&user(None, Some(36), Some(true)), &weight_only()).unwrap();
        assert_eq!(stats.bmi, None);
        assert_eq!(stats.fat_percentage, None);
        assert_eq!(stats.fat_method, None);
    }

    #[test]
    fn needs_age_and_sex_for_fat_percentage() {
        let stats = body_stats(&user(Some(1.8), None, Some(false)), &weight_only()).unwrap();
        assert_eq!(stats.bmi, Some(25.0));
        assert_eq!(stats.fat_percentage, None);
        assert_eq!(stats.fat_method, None);
    }

    // Same numbers as the frontend's mock backend.
    #[test]
    fn uses_the_navy_method_for_men_with_waist_and_neck() {
        let stats = body_stats(
            &user(Some(2.0), None, Some(true)),
            &input(Some(90), Some(40), None),
        )
        .unwrap();
        assert_eq!(stats.fat_percentage, Some(15.25));
        assert_eq!(stats.fat_method, Some(FatMethod::Navy));
    }

    #[test]
    fn needs_the_hip_too_for_the_navy_method_for_women() {
        let woman = user(Some(1.7), Some(36), Some(false));
        let without_hip = body_stats(&woman, &input(Some(80), Some(34), None)).unwrap();
        assert_eq!(without_hip.fat_method, Some(FatMethod::Bmi));

        let with_hip = body_stats(&woman, &input(Some(80), Some(34), Some(100))).unwrap();
        assert_eq!(with_hip.fat_percentage, Some(30.07));
        assert_eq!(with_hip.fat_method, Some(FatMethod::Navy));
    }

    #[test]
    fn rejects_a_neck_not_smaller_than_the_waist() {
        let man = user(Some(1.8), Some(36), Some(true));
        assert!(body_stats(&man, &input(Some(40), Some(40), None)).is_err());
        // A neck without a waist is just stored: there is nothing to compare it with.
        assert!(body_stats(&man, &input(None, Some(40), None)).is_ok());
    }
}
