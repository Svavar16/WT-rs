// =============================================================================
// The Weight Tracker server.
//
// It does three things:
//   1. Serves the JSON API under /api/v1 (just /health for now)
//   2. Serves the Angular app, which is *embedded in the binary*
//   3. Falls back to index.html for unknown paths, so Angular routing works
// =============================================================================

// `use` brings names into scope, like `using` in C#.
use std::{env, net::SocketAddr};
use weight_tracker::{build_router, db};

// `#[tokio::main]` is a macro that turns our `async fn main` into a normal
// `fn main` which starts the Tokio async runtime. Rust has no built-in async
// runtime (unlike .NET), so we pick one; Tokio is the standard choice.
#[tokio::main]
async fn main() {
    // Logging. RUST_LOG controls the level, e.g. `RUST_LOG=debug cargo run`.
    // Like the "Logging:LogLevel" section in appsettings.json.
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,tower_http=debug".into()),
        )
        .init();

    // Read config from environment variables, with defaults.
    // `env::var` returns a `Result<String, VarError>`: Rust has no exceptions
    // or null, so "might fail" is part of the type. `unwrap_or_else` says
    // "if it's an error, use this value instead".
    let port: u16 = env::var("PORT")
        .ok() // Result -> Option (throw away the error details)
        .and_then(|p| p.parse().ok()) // try to parse the string as a u16
        .unwrap_or(5171);

    // the database connection string
    let database_url =
        env::var("DATABASE_URL").unwrap_or_else(|_| "sqlite:weight_tracker.db".to_string());

    let pool = db::connect(&database_url).await;

    let app = build_router(pool);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("listening on http://{addr}");

    // `.await` waits for an async operation, just like `await` in C#.
    // `.expect("...")` means: if this fails, crash with this message.
    // Fine at startup; in request handlers we'll handle errors properly.
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("failed to bind port");
    axum::serve(listener, app).await.expect("server error");
}

// A handler is just an async function. Its return type must implement
// axum's `IntoResponse` trait (a trait is like a C# interface).
// `&'static str` is a string literal baked into the binary; it becomes
// a 200 OK with a text/plain body.

// =============================================================================
// Tests. Run them with `cargo test`.
// `#[cfg(test)]` means this module is only compiled when testing.
// =============================================================================
#[cfg(test)]
mod tests {
    use super::*; // import everything from the parent module (this file)
    use axum::{
        body::{Body, to_bytes},
        http::{Request, StatusCode},
        response::Response,
    };
    use sqlx::{SqlitePool, sqlite::SqlitePoolOptions};
    use tower::ServiceExt; // gives us `.oneshot()`: send one request to the router

    // ---- Helpers --------------------------------------------------------------
    // Plain functions, shared by the tests below. Similar to a test fixture or
    // a setup method in xUnit.

    // A fresh, empty in-memory database with all migrations applied.
    // `max_connections(1)` matters: each in-memory connection is its own
    // separate database, so we need every query to share one connection.
    async fn test_pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!().run(&pool).await.unwrap();
        pool
    }

    // Send one GET request through the whole router and return the response.
    async fn get(path: &str) -> Response {
        let app = build_router(test_pool().await);
        app.oneshot(Request::get(path).body(Body::empty()).unwrap())
            .await
            .unwrap()
    }

    // Read a response body into a String.
    async fn body_string(response: Response) -> String {
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        String::from_utf8(bytes.to_vec()).unwrap()
    }

    // ---- HTTP tests ------------------------------------------------------------
    // `#[tokio::test]` is `#[test]` for async functions: it starts a runtime.
    // A test passes if it returns without panicking; `assert!`/`assert_eq!`
    // panic when they fail (like Assert.Equal in xUnit).

    #[tokio::test]
    async fn health_returns_ok() {
        let response = get("/api/v1/health").await;

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(body_string(response).await, "ok");
    }

    // ---- Users tests ------------------------------------------------------------

    // A router whose database already has the dev user (id 1), as the users
    // endpoints expect until auth exists.
    async fn app_with_dev_user() -> axum::Router {
        let pool = test_pool().await;
        sqlx::query(
            "INSERT INTO users (id, email, password_hash) VALUES (1, 'dev@example.com', 'x')",
        )
        .execute(&pool)
        .await
        .unwrap();
        build_router(pool)
    }

    // Send a PUT with a JSON body. `.clone()` because `oneshot` consumes the router.
    async fn put_json(app: &axum::Router, path: &str, json: &str) -> Response {
        app.clone()
            .oneshot(
                Request::put(path)
                    .header("content-type", "application/json")
                    .body(Body::from(json.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap()
    }

    async fn body_json(response: Response) -> serde_json::Value {
        serde_json::from_str(&body_string(response).await).unwrap()
    }

    #[tokio::test]
    async fn get_me_returns_the_user() {
        let app = app_with_dev_user().await;
        let response = app
            .oneshot(
                Request::get("/api/v1/users/me")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(body_json(response).await["email"], "dev@example.com");
    }

    #[tokio::test]
    async fn get_me_without_the_user_is_404() {
        let response = get("/api/v1/users/me").await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn update_me_saves_the_profile_and_computes_age() {
        let app = app_with_dev_user().await;
        let response = put_json(
            &app,
            "/api/v1/users/me",
            r#"{"height": 1.87, "dateOfBirth": "2000-01-01", "male": true}"#,
        )
        .await;

        assert_eq!(response.status(), StatusCode::OK);
        let user = body_json(response).await;
        assert_eq!(user["height"], 1.87);
        assert_eq!(user["male"], true);
        assert!(user["age"].as_i64().unwrap() >= 26);
    }

    #[tokio::test]
    async fn update_me_clears_a_field_sent_as_null() {
        let app = app_with_dev_user().await;
        put_json(&app, "/api/v1/users/me", r#"{"phoneNumber": "555"}"#).await;
        let response = put_json(&app, "/api/v1/users/me", r#"{"phoneNumber": null}"#).await;

        assert_eq!(
            body_json(response).await["phoneNumber"],
            serde_json::Value::Null
        );
    }

    #[tokio::test]
    async fn update_me_rejects_height_in_centimetres() {
        let app = app_with_dev_user().await;
        let response = put_json(&app, "/api/v1/users/me", r#"{"height": 187}"#).await;
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    }

    // ---- Database tests ----------------------------------------------------------

    #[tokio::test]
    async fn can_insert_and_read_a_weight() {
        let pool = test_pool().await;

        // `query` + `bind` = parameterized SQL, safe from injection.
        // `?` placeholders are filled in order by the `.bind()` calls.
        sqlx::query("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)")
            .bind(1)
            .bind("test@example.com")
            .bind("not-a-real-hash")
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query("INSERT INTO weights (user_id, weight) VALUES (?, ?)")
            .bind(1)
            .bind(82.5)
            .execute(&pool)
            .await
            .unwrap();

        // `query_as` maps columns to a Rust type; a tuple works for quick checks.
        // In your own code you'll map to a struct with `#[derive(sqlx::FromRow)]`.
        let (weight, created): (f64, String) =
            sqlx::query_as("SELECT weight, created FROM weights WHERE user_id = ?")
                .bind(1)
                .fetch_one(&pool)
                .await
                .unwrap();

        assert_eq!(weight, 82.5);
        assert!(
            !created.is_empty(),
            "created should get a default timestamp"
        );
    }

    #[tokio::test]
    async fn weight_requires_an_existing_user() {
        let pool = test_pool().await;

        // No user with id 999 exists, so the foreign key should reject this.
        let result = sqlx::query("INSERT INTO weights (user_id, weight) VALUES (?, ?)")
            .bind(999)
            .bind(80.0)
            .execute(&pool)
            .await;

        // Here we *expect* an error, so we check the Result instead of unwrapping.
        assert!(result.is_err());
    }
}
