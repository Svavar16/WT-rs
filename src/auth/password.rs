use std::sync::LazyLock;

use argon2::{
    Argon2,
    password_hash::{PasswordHasher, PasswordVerifier, phc::PasswordHash},
};
use tokio::sync::{Semaphore, SemaphorePermit};

use crate::error::AppError;

const MIN_LENGTH: usize = 8;

/// At most this many argon2 runs at once. Each one takes ~19 MB of memory, so
/// without a cap a burst of logins could exhaust the server; extra ones wait.
static ARGON2_PERMITS: Semaphore = Semaphore::const_new(4);

/// A real hash of a password nobody knows, made on first use: login checks
/// against it when the email has no account, so both cases take as long.
static DUMMY_HASH: LazyLock<String> = LazyLock::new(|| {
    Argon2::default()
        .hash_password(b"no account has this password")
        .map(|h| h.to_string())
        .unwrap_or_default()
});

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
    let _permit = permit().await?;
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
    let _permit = permit().await?;
    tokio::task::spawn_blocking(move || verify_blocking(&password, &hash))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))
}

/// Does the work of `verify` for an email with no account, so a response that
/// comes back faster doesn't reveal that the account doesn't exist.
pub async fn verify_dummy(password: String) -> Result<(), AppError> {
    let _permit = permit().await?;
    // `DUMMY_HASH` is read on the blocking thread, so making it doesn't stall tokio.
    tokio::task::spawn_blocking(move || verify_blocking(&password, &DUMMY_HASH))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?;
    Ok(())
}

fn verify_blocking(password: &str, hash: &str) -> bool {
    // A hash that can't be parsed (e.g. a hand-inserted test user) never matches.
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

/// Waits for a free argon2 slot. The permit is handed back when it is dropped,
/// i.e. when the caller's `_permit` goes out of scope (like C#'s `using`).
async fn permit() -> Result<SemaphorePermit<'static>, AppError> {
    ARGON2_PERMITS
        .acquire()
        .await
        .map_err(|e| AppError::Internal(e.to_string())) // only if closed, which we never do
}
