use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};

pub enum AppError {
    BadRequest(String), // 400 - validation failed, message says why
    Unauthorized,       // 401
    NotFound,           // 404
    Conflict(String),   // 409 - e.g. "Email already registered"
    Internal(String),   // 500 - log the details, show the client a generic message
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            AppError::BadRequest(msg) => (StatusCode::BAD_REQUEST, msg),
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "Unauthorized".to_string()),
            AppError::NotFound => (StatusCode::NOT_FOUND, "NotFound".to_string()),
            AppError::Conflict(msg) => (StatusCode::CONFLICT, msg),
            // The details go to the server log; the client only learns that something broke.
            AppError::Internal(msg) => {
                tracing::error!("internal error: {msg}");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Something went wrong".to_string(),
                )
            }
        };
        (status, Json(serde_json::json!({ "error": message }))).into_response()
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        // which variant should a database failure become?
        AppError::Internal(err.to_string())
    }
}
