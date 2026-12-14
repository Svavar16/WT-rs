use axum::{
    http::{StatusCode, Uri, header},
    response::{Html, IntoResponse, Response},
};
use rust_embed::Embed;

use crate::error::AppError;

// The embedded frontend, like Go's `//go:embed`.
//
// `#[derive(Embed)]` generates code that, in a release build, reads every file
// in the folder at *compile time* and bakes it into the binary. So build the
// Angular app first (`make build` does this for you). In debug builds it reads
// the files from disk instead, so rebuilding Angular doesn't require
// recompiling Rust.
//
// `cfg_attr(test, ...)` swaps in a tiny fixture folder when running tests, so
// `cargo test` works without building Angular.
#[derive(Embed)]
#[cfg_attr(not(test), folder = "web/dist/web/browser")]
#[cfg_attr(test, folder = "test-fixtures/static")]
#[allow_missing = true] // compile even if Angular hasn't been built yet
struct Assets;

// Serves a file from the embedded frontend. `uri: Uri` is an *extractor*:
// axum sees the parameter type and fills it in from the request.
pub async fn static_file(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');

    // An unknown API path is a JSON 404, not the Angular app: the client expects JSON there.
    if path == "api" || path.starts_with("api/") {
        return AppError::NotFound.into_response();
    }

    // `match` is like a C# switch expression, but the compiler makes sure
    // every case is handled. `Assets::get` returns an `Option`: Some(file)
    // or None.
    match Assets::get(path) {
        // A real file such as main-XYZ.js: send it with the right Content-Type.
        Some(file) => {
            let mime = file.metadata.mimetype();
            ([(header::CONTENT_TYPE, mime)], file.data).into_response()
        }
        // Anything else (/, /weights, /login, ...) is an Angular route, so
        // send index.html and let the Angular router take over.
        None => match Assets::get("index.html") {
            Some(index) => Html(index.data).into_response(),
            None => (
                StatusCode::NOT_FOUND,
                "Frontend not built. Run `make build_web` or use `make dev`.",
            )
                .into_response(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*; // brings in static_file, StatusCode, Response from this file
    use axum::{
        Router,
        body::{Body, to_bytes},
        http::Request,
    };
    use tower::ServiceExt; // gives us `.oneshot()`

    async fn get(path: &str) -> Response {
        let app = Router::new().fallback(static_file);
        app.oneshot(Request::get(path).body(Body::empty()).unwrap())
            .await
            .unwrap()
    }

    async fn body_string(response: Response) -> String {
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        String::from_utf8(bytes.to_vec()).unwrap()
    }

    #[tokio::test]
    async fn serves_static_files() {
        let response = get("/style.css").await;

        assert_eq!(response.status(), StatusCode::OK);
        assert!(body_string(response).await.contains("color: red"));
    }

    #[tokio::test]
    async fn unknown_api_paths_are_a_json_404() {
        let response = get("/api/v1/nope").await;

        assert_eq!(response.status(), StatusCode::NOT_FOUND);
        assert!(body_string(response).await.contains("\"error\""));
    }

    #[tokio::test]
    async fn unknown_paths_fall_back_to_index_html() {
        // An Angular route like /list has no matching file, but must still
        // load the app. (In tests, `Assets` points at test-fixtures/static.)
        let response = get("/list").await;

        assert_eq!(response.status(), StatusCode::OK);
        assert!(body_string(response).await.contains("test index"));
    }
}
