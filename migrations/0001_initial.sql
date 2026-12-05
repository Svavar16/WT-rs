-- Runs automatically at startup (see `sqlx::migrate!` in main.rs).
-- sqlx records applied migrations in a `_sqlx_migrations` table, like EF's
-- `__EFMigrationsHistory`. Never edit a migration after it has run; add a new
-- file (0002_...sql) instead.
--
-- SQLite has no DATETIME or BOOLEAN types: dates are ISO-8601 TEXT and
-- booleans are INTEGER 0/1. sqlx converts them to Rust types for you.

CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    email         TEXT    NOT NULL UNIQUE,
    user_name     TEXT,
    phone_number  TEXT,
    password_hash TEXT    NOT NULL,
    height        REAL,              -- metres, e.g. 1.87
    date_of_birth TEXT,              -- 'YYYY-MM-DD'
    male          INTEGER            -- 0 / 1 / NULL
);

CREATE TABLE weights (
    id             INTEGER PRIMARY KEY,
    user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weight         REAL    NOT NULL,
    waist_in_cm    INTEGER,
    created        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    bmi            REAL,
    fat_percentage REAL
);

CREATE INDEX idx_weights_user_id ON weights(user_id);
