use argon2::{
    Argon2,
    password_hash::{PasswordHasher, PasswordVerifier, phc::PasswordHash},
};

use crate::error::AppError;

const MIN_LENGTH: usize = 8;

/// 400 unless the password is long enough. Shared by register and change password.
pub fn check_length(password: &str) -> Result<(), AppError> {
    if password.len() < MIN_LENGTH {
        return Err(AppError::BadRequest(format!(
            "Password must be at least {MIN_LENGTH} characters"
        )));
    }
    Ok(())
}

/// Hashes with argon2 on a blocking thread: hashing is deliberately slow CPU work,
/// and running it inline would stall one of tokio's few worker threads.
pub async fn hash(password: String) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes())
            .map(|h| h.to_string())
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))? // the thread panicked
    .map_err(|e| AppError::Internal(e.to_string())) // hashing failed
}

/// True if `password` matches the stored `hash` (a PHC string like `$argon2id$v=19$...`).
pub async fn verify(password: String, hash: String) -> Result<bool, AppError> {
    tokio::task::spawn_blocking(move || {
        // A hash that can't be parsed (e.g. a hand-inserted test user) never matches.
        let Ok(parsed) = PasswordHash::new(&hash) else {
            return false;
        };
        Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok()
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))
}
