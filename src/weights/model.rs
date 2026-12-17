use serde::{Deserialize, Serialize};
use sqlx::prelude::FromRow;
use utoipa::ToSchema;

/// One weigh-in. The row and the API shape are the same, so one struct does both.
#[derive(FromRow, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Weight {
    pub id: i64,
    /// kg
    pub weight: f64,
    pub waist_in_cm: Option<i64>,
    pub neck_in_cm: Option<i64>,
    pub hip_in_cm: Option<i64>,
    /// ISO-8601 timestamp, set by the database
    pub created: String,
    /// Computed when saved, from the profile at that time; null without a height.
    pub bmi: Option<f64>,
    /// Navy method with waist and neck (and hip for women), else Deurenberg;
    /// null without height and sex (plus date of birth for Deurenberg).
    pub fat_percentage: Option<f64>,
    /// How `fat_percentage` was computed; null on weigh-ins saved before this was stored.
    pub fat_method: Option<FatMethod>,
}

/// How a fat % was computed. Stored as TEXT: 'navy' or 'bmi'.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, ToSchema, sqlx::Type)]
#[serde(rename_all = "lowercase")]
#[sqlx(rename_all = "lowercase")]
pub enum FatMethod {
    /// U.S. Navy tape method, from waist, neck (and hip) and height.
    Navy,
    /// Deurenberg, from BMI, age and sex.
    Bmi,
}

/// Body of `POST /weights` and `PUT /weights/{id}`.
#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WeightInput {
    pub weight: f64,
    pub waist_in_cm: Option<i64>,
    pub neck_in_cm: Option<i64>,
    /// Only used for women.
    pub hip_in_cm: Option<i64>,
}

/// The values computed from the weight and the user's profile.
pub struct BodyStats {
    pub bmi: Option<f64>,
    pub fat_percentage: Option<f64>,
    pub fat_method: Option<FatMethod>,
}
