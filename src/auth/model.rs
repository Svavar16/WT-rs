use serde::Deserialize;
use utoipa::ToSchema;

/// Body of register and login.
#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CredentialsInput {
    pub email: String,
    pub password: String,
}
