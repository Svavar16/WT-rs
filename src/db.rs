// ===========================================================
// The weight tracker database
//
// This should be managing our database and their actions
// ===========================================================
use sqlx::sqlite::{SqliteConnectOptions, SqlitePool};
use std::str::FromStr;

pub async fn connect(database_url: &str) -> SqlitePool {
    // Database. The file is created if it doesn't exist.

    let options = SqliteConnectOptions::from_str(database_url)
        .expect("invalid DATABASE_URL")
        .create_if_missing(true);
    // A pool is a set of reusable connections, like EF's DbContext pooling.
    // It's cheap to clone (it's a handle), so each request can get one.
    let pool = SqlitePool::connect_with(options)
        .await
        .expect("failed to open database");
    // `migrate!` embeds the .sql files in ./migrations into the binary at
    // compile time, then applies any that haven't run yet.
    sqlx::migrate!()
        .run(&pool)
        .await
        .expect("failed to run migrations");

    return pool;
}
