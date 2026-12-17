# WeightTracker

A Rust (axum + sqlx/SQLite) server with an Angular frontend in `web/`. In
release builds the server embeds `web/dist/web/browser` (rust-embed) and ships
as one binary. The frontend has its own rules in `web/CLAUDE.md`.

## Division of work

The user writes the Rust backend to learn Rust; Claude builds the frontend.

- **Rust is the user's code:** `src/`, `migrations/`, `Cargo.toml`, `build.rs`
  and the Rust tests. Claude reviews, explains, and gives hints and skeletons
  in chat, but does not edit these files unless the user clearly asks
  ("you write it", "change my handler").
- **Ambiguous means review.** A short message about Rust ("fix it", "go", "like
  this?") is a request to check: read the current files, `cargo build` /
  `cargo test`, and report. If it might be a request to edit, ask first.
- **Re-read before overwriting** any file: the user edits in their IDE at the
  same time.
- Explain Rust concepts with C# comparisons where it helps; the user knows C#
  and Angular well, Rust less so.

## Backend layout

- One folder per domain: `src/<domain>/{mod,handler,service,repository,model}.rs`
  (e.g. `users/`, `auth/`, `health/`).
  - `handler`: axum handlers with `#[utoipa::path]`; thin, call the service.
  - `service`: validation and logic; returns `Result<_, AppError>`.
  - `repository`: sqlx queries only; returns `Result<_, sqlx::Error>`.
  - `model`: `*Row` (`FromRow`, DB shape) → API type (`Serialize`, `ToSchema`)
    via `From`; `*Input` (`Deserialize`, `ToSchema`) for request bodies.
- Each domain exposes `router() -> OpenApiRouter<SqlitePool>`, merged in
  `build_router` (`src/lib.rs`) under `/api/v1`.
- Plain functions; no traits or dependency injection until something needs it.

## Conventions

- **Errors** go through `AppError` (`src/error.rs`) and reach the client as
  `{ "error": "message" }`. A wrong password on a signed-in request (change
  password, delete account) is **400, never 401**: the client treats 401 as
  "session expired" and logs out.
- **JSON** is camelCase (`#[serde(rename_all = "camelCase")]`).
- **API docs:** every endpoint has `#[utoipa::path]` with real `body` types;
  docs at `/api/docs`, spec at `/api/openapi.json`. After changing an endpoint,
  `make api_types` regenerates the frontend's TypeScript types.
- **SQL:** literal strings only (sqlx 0.9 rejects `format!`-built SQL). Dates
  are ISO-8601 `TEXT`, booleans `INTEGER`.
- **Migrations:** never edit one that has run; add the next numbered file.
  `build.rs` makes cargo notice new ones.
- **Auth** (`src/auth/`): sessions in the `sessions` table, an HttpOnly
  `session` cookie (SameSite=Lax), argon2 in `spawn_blocking` (`password.rs`).
  `session.rs` has the middleware that reads the cookie on every API request and
  renews the session (rolling 30 days, at most once a day), and the
  `CurrentUser` extractor: a `user: CurrentUser` handler parameter means
  "signed in only" (401 otherwise). Every query on user data is scoped to
  `user.id`. The database stores only the SHA-256 of each token
  (`session_id`); the cookie is `Secure` unless `COOKIE_SECURE=false`.
  `limiter.rs` (an `Extension`) answers 429 after 5 wrong passwords in 15
  minutes, per email for login and per user for change password / delete
  account; at most 4 argon2 runs at once; login with an unknown email still
  runs argon2 (dummy hash) so timing doesn't reveal accounts. Changing the
  password signs out the user's other sessions.
- **Reminders** (`src/reminders/`): Web Push. `main` spawns `service::run`, which
  every 10 minutes sends the Sunday-evening (18:00 UTC) reminder to devices whose
  user has no weigh-in since Monday, at most once a week. The VAPID key is
  generated on first use and kept in `app_secrets`; changing it breaks every
  subscription. `VAPID_SUBJECT` env var: contact URL for the push services.
- **Routines** (`src/routines/`): Gemini (`gemini.rs`, env `GEMINI_API_KEY`,
  `GEMINI_MODEL`) writes a two-week template with a weekly multiplier per
  exercise; the frontend (`routine-progression.ts`) grows it over 13 weeks. One
  routine per user per 90 days; a failed call doesn't count. Gemini never gets
  email, name, phone or date of birth (notes are scrubbed), and `sanitize`
  clamps whatever it returns. `PUT /routines/{id}/starting-weight` changes one
  exercise's week 1 weight (by template week/day/exercise index) without
  touching the 90 days. The client is an `Extension`; tests use
  `build_router_with` and a fake Gemini server.
- **Tests:** API flows live in `tests/api.rs` (a `Client` that keeps the cookie);
  unit tests next to the code.

## API contract

Agree on an endpoint's request/response shape before either side builds it.
The in-browser mock (`web/src/app/mock/mock-backend.ts`) is the frontend's
reference for the contract; when the contract changes, the mock changes with it.

## Commands

- `make dev`: Rust on :5171 and Angular on :4200 (proxies `/api`)
- `make dev_mock`: frontend only, with the mock API
- `make test` (`test_rust`, `test_web`); `make fmt` (cargo fmt + prettier)
- `make check`: `cargo fmt --check`, clippy with warnings as errors, prettier
  and ng lint; any Rust warning fails it
- `make start`: production build, everything on :5171
- `make docker_build` / `make docker_run`: the Alpine image (`Dockerfile`), data
  in the `weight-data` volume at `/data`
- `make clean_db`: delete the local database
