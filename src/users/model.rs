use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};
use sqlx::prelude::FromRow;
use utoipa::ToSchema;

#[derive(FromRow)]
pub struct UserRow {
    pub id: i64,
    pub email: String,
    pub user_name: Option<String>,
    pub phone_number: Option<String>,
    pub height: Option<f64>,
    pub date_of_birth: Option<NaiveDate>,
    pub male: Option<bool>,
    pub goal_weight: Option<f64>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: i64,
    pub email: String,
    pub user_name: Option<String>,
    pub phone_number: Option<String>,
    pub height: Option<f64>,
    pub date_of_birth: Option<NaiveDate>,
    pub male: Option<bool>,
    /// kg; null means no goal.
    pub goal_weight: Option<f64>,
    pub age: Option<i32>,
}

#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateUserInput {
    pub user_name: Option<String>,
    pub phone_number: Option<String>,
    pub height: Option<f64>,
    pub date_of_birth: Option<NaiveDate>,
    pub male: Option<bool>,
    pub goal_weight: Option<f64>,
}

/// Body of `PUT /users/me/password`.
#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ChangePasswordInput {
    pub current_password: String,
    pub new_password: String,
}

/// Body of `DELETE /users/me`: the password, to confirm.
#[derive(Deserialize, ToSchema)]
pub struct DeleteAccountInput {
    pub password: String,
}

impl From<UserRow> for User {
    fn from(row: UserRow) -> Self {
        let age = row.date_of_birth.map(|dob| {
            let today = chrono::Utc::now().date_naive();
            let mut age = today.year() - dob.year();
            if (today.month(), today.day()) < (dob.month(), dob.day()) {
                age -= 1
            }
            age
        });

        User {
            id: row.id,
            email: row.email,
            user_name: row.user_name,
            phone_number: row.phone_number,
            height: row.height,
            date_of_birth: row.date_of_birth,
            male: row.male,
            goal_weight: row.goal_weight,
            age,
        }
    }
}
