//! Slows down password guessing: after `MAX_FAILURES` wrong passwords for the
//! same key within `WINDOW`, every attempt for that key is refused with a 429
//! until the window is over. A correct password clears the count.
//!
//! Keys are an email for login, and `user:{id}` for the password checks of a
//! signed-in user (change password, delete account).
//!
//! Kept in memory, so a restart forgets it, which is fine for slowing guessers.
//! One per router: `build_router_with` adds it as an `Extension`.

use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

use crate::error::AppError;

const MAX_FAILURES: u32 = 5;
const WINDOW: Duration = Duration::from_secs(15 * 60);

#[derive(Default)]
pub struct LoginLimiter {
    // std's Mutex, not tokio's: it is never held across an `.await`.
    failures: Mutex<HashMap<String, Failures>>,
}

struct Failures {
    count: u32,
    /// The first failure of this window.
    since: Instant,
}

impl LoginLimiter {
    /// 429 if `key` has failed too often lately. Call before checking the password.
    pub fn check(&self, key: &str) -> Result<(), AppError> {
        self.check_at(key, Instant::now())
    }

    pub fn record_failure(&self, key: &str) {
        self.record_failure_at(key, Instant::now());
    }

    pub fn clear(&self, key: &str) {
        self.lock().remove(key);
    }

    fn check_at(&self, key: &str, now: Instant) -> Result<(), AppError> {
        match self.lock().get(key) {
            Some(f) if f.count >= MAX_FAILURES && now < f.since + WINDOW => {
                let minutes = (f.since + WINDOW - now).as_secs().div_ceil(60);
                Err(AppError::TooManyRequests(format!(
                    "Too many failed attempts. Try again in {minutes} minutes."
                )))
            }
            _ => Ok(()),
        }
    }

    fn record_failure_at(&self, key: &str, now: Instant) {
        let mut failures = self.lock();
        // Forget windows that are over, so the map can't grow without bound.
        failures.retain(|_, f| now < f.since + WINDOW);
        let entry = failures.entry(key.to_string()).or_insert(Failures {
            count: 0,
            since: now,
        });
        entry.count += 1;
    }

    /// A panic while holding the lock "poisons" it; the counts are still usable.
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Failures>> {
        self.failures.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fail(limiter: &LoginLimiter, key: &str, times: u32, now: Instant) {
        for _ in 0..times {
            limiter.record_failure_at(key, now);
        }
    }

    #[test]
    fn allows_four_failures_and_locks_on_the_fifth() {
        let limiter = LoginLimiter::default();
        let now = Instant::now();
        fail(&limiter, "a@b.is", 4, now);
        assert!(limiter.check_at("a@b.is", now).is_ok());

        fail(&limiter, "a@b.is", 1, now);
        let Err(AppError::TooManyRequests(message)) = limiter.check_at("a@b.is", now) else {
            panic!("expected a 429");
        };
        assert_eq!(
            message,
            "Too many failed attempts. Try again in 15 minutes."
        );
        assert!(limiter.check_at("other@b.is", now).is_ok());
    }

    #[test]
    fn unlocks_when_the_window_is_over() {
        let limiter = LoginLimiter::default();
        let start = Instant::now();
        fail(&limiter, "a@b.is", 5, start);

        assert!(
            limiter
                .check_at("a@b.is", start + WINDOW - Duration::from_secs(1))
                .is_err()
        );
        assert!(limiter.check_at("a@b.is", start + WINDOW).is_ok());
    }

    #[test]
    fn a_new_window_starts_counting_from_zero() {
        let limiter = LoginLimiter::default();
        let start = Instant::now();
        fail(&limiter, "a@b.is", 4, start);

        let later = start + WINDOW;
        fail(&limiter, "a@b.is", 1, later);
        assert!(limiter.check_at("a@b.is", later).is_ok());
    }

    #[test]
    fn clear_forgets_the_failures() {
        let limiter = LoginLimiter::default();
        let now = Instant::now();
        fail(&limiter, "a@b.is", 5, now);
        limiter.clear("a@b.is");
        assert!(limiter.check_at("a@b.is", now).is_ok());
    }
}
