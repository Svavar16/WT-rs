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
    /// ISO-8601 timestamp, set by the database
    pub created: String,
    /// Computed when saved, from the profile at that time; null without a height.
    pub bmi: Option<f64>,
    /// Deurenberg formula; null without height, date of birth or sex.
    pub fat_percentage: Option<f64>,
}

/// Body of `POST /weights` and `PUT /weights/{id}`.
#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WeightInput {
    pub weight: f64,
    pub waist_in_cm: Option<i64>,
}

/// The values computed from the weight and the user's profile.
pub struct BodyStats {
    pub bmi: Option<f64>,
    pub fat_percentage: Option<f64>,
}
