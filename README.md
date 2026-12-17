# Weight Tracker

A weight tracking app with a Rust backend ([axum](https://docs.rs/axum) +
SQLite through [sqlx](https://docs.rs/sqlx)) and an Angular frontend.

In production, everything ships as **one binary**: the Angular build is
embedded into it with [rust-embed](https://docs.rs/rust-embed), and the SQLite
database is a single file created next to it.

## Requirements

- **Rust**: install with [rustup](https://rustup.rs). Check with `cargo --version`.
- **Node.js + npm**: for building the Angular app.
- **sqlite3** (optional): handy for poking at the database by hand.

## Quick start

```sh
make install   # once: install the Angular dependencies
make dev       # start the Rust server and Angular dev server
```

Open **http://localhost:4200** and register an account.

### Frontend without the backend

```sh
make dev_mock  # Angular only, with a fake API inside the browser
```

Open http://localhost:4200: you're already signed in as a test user with about
14 months of weekly weigh-ins. Log out to see the login/register pages; log back in as
**test / test**, or register a new account. The fake API
(`web/src/app/mock/mock-backend.ts`) follows the same contract the Rust server
should implement, so it's also a reference for the endpoints. Its data is kept
in the browser's localStorage under `wt.mock-backend.v4`; delete that key (DevTools
→ Application → Local Storage) to start over. Normal builds never include it.

## Make targets

| Command | What it does |
|---|---|
| `make install` | Installs Angular dependencies (`npm ci`). Run once, and again after `package.json` changes. |
| `make run` | Starts the Rust server on port 5171 (`cargo run`). Recompiles if code changed. |
| `make run_web` | Starts the Angular dev server on port 4200. |
| `make dev` | Runs both of the above in parallel. Use http://localhost:4200: Angular reloads on save and forwards `/api/...` to the Rust server (see `web/proxy.conf.json`). |
| `make dev_mock` | Angular only, against the in-browser fake API. No Rust needed. |
| `make screen_check` | With `dev_mock` running: screenshots every screen at 375px (English/light and Icelandic/dark) and fails if anything is wider than the screen. |
| `make pwa_assets` | After editing `web/src/assets-src/icon.svg`: regenerates the app icons, favicon and iOS launch screens. Needs ImageMagick 7. |
| `make pwa_screenshots` | With `dev_mock` running: retakes the screenshots shown in the install sheet. Do this after visible UI changes. |
| `make api_types` | With the Rust server running: generates TypeScript types from `/api/openapi.json` into `web/src/app/api/openapi.d.ts`. |
| `make test` | Runs all tests, Rust and Angular. `make test_rust` / `make test_web` run one side only. |
| `make check` | Checks formatting and lints both sides: `cargo fmt`, clippy, prettier and ESLint. Fails on any warning. Run before committing. |
| `make fmt` | Formats all code (`cargo fmt` + prettier). |
| `make build_web` | Builds Angular into `web/dist/web/browser`. |
| `make build` | Builds Angular, then the release binary at `target/release/weight_tracker` with Angular embedded inside it. |
| `make start` | Builds everything and runs the production binary on http://localhost:5171. |
| `make clean_db` | Deletes the local database. An empty one is created on the next run. |

### Day-to-day workflow

1. `make dev` and open http://localhost:4200.
2. **Angular changes** reload in the browser automatically.
3. **Rust changes**: stop with `Ctrl+C` and run `make dev` again. For automatic
   restarts, install `cargo install cargo-watch` and use `cargo watch -x run`
   instead of `make run`.
4. `make test` and `make check` before committing.

## Languages

The app is in English and Icelandic. It follows the browser's language until
you pick one in the ☰ menu at the top right, which also holds light/dark mode
(and, on phones, the page links). Translations are in `web/src/locale/messages.is.json`.

## Installing on a phone (PWA)

The app is a Progressive Web App: open it in the phone's browser and choose
**Add to Home screen** / **Install app**, and it runs full-screen with its own
icon. It needs HTTPS (or `localhost`) for that. The service worker caches the
app itself, so it opens instantly, but your data always comes from the server.
It's only active in production builds (`make start`), not in `make dev`.

Android and desktop Chrome show the screenshots in `web/public/screenshots` in
their install sheet. iOS shows a launch screen (the icon on the light or dark
background) from `web/public/splash` while the app starts.

## Deploying

```sh
make build
scp target/release/weight_tracker server:~/weight-tracker/
ssh server 'cd ~/weight-tracker && ./weight_tracker'
```

That's it: no Docker image, runtime or static folder needed. The database
(`weight_tracker.db`) is created in the folder you start it from. **Back that
file up**; it's all your data.

Build on the same OS and CPU type as the server (e.g. Linux x86_64).

## Configuration

All settings are environment variables with sensible defaults:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `5171` | Port to listen on. |
| `DATABASE_URL` | `sqlite:weight_tracker.db` | SQLite file. Created if missing. |
| `RUST_LOG` | `info,tower_http=debug` | Log level, e.g. `RUST_LOG=debug make run`. |
| `COOKIE_SECURE` | `true` | `false` drops the session cookie's `Secure` flag, to use the app over plain HTTP on another host (e.g. a phone on the LAN). Not needed for `localhost`. |

## How the frontend is served

- **Development (`make dev`)**: Angular's dev server serves the frontend and
  proxies `/api` calls to Rust. The Rust server isn't serving Angular at all.
- **Debug Rust build (`make run`)**: reads files from `web/dist/web/browser` on
  disk, so after `make build_web` you can view the built app on port 5171
  without recompiling Rust.
- **Release build (`make build`)**: the files are compiled *into* the binary.
  **Angular must be built before Rust**, which `make build` takes care of.

Any path that isn't an API route or a real file returns `index.html`, so
Angular routes like `/weights` work on page reload.

## Project layout

```
.
├── Cargo.toml            # Rust dependencies (like .csproj / package.json)
├── Cargo.lock            # exact resolved versions; commit it
├── makefile
├── migrations/           # SQL migrations, applied automatically at startup
│   └── 0001_initial.sql
├── src/
│   └── main.rs           # the server, routes, and Rust tests
├── test-fixtures/static/ # tiny stand-in frontend used by the Rust tests
└── web/                  # the Angular app (conventions in web/CLAUDE.md)
    ├── proxy.conf.json   # dev proxy: /api -> localhost:5171
    └── src/app/          # one folder per domain: auth, users, weights, shared
        └── mock/         # fake API for `make dev_mock`
```

## Database and migrations

- The database is a single file, `weight_tracker.db`.
- When the server starts, it runs any SQL files in `migrations/` that haven't
  run yet. sqlx keeps track of them in a `_sqlx_migrations` table.
- To change the schema, add a new file such as `migrations/0002_add_something.sql`.
  **Never edit a migration that has already run.** sqlx checksums them and
  will refuse to start.
- The migrations are embedded in the binary too, so deploying a new version
  upgrades the database automatically.
- To look inside: `sqlite3 weight_tracker.db`, then `.tables` or
  `SELECT * FROM weights;`.

## Tests

**Rust** tests live at the bottom of `src/main.rs`, inside `mod tests`. Each
test gets a fresh in-memory database, and the embedded frontend is swapped for
`test-fixtures/static`, so tests don't need Angular to be built.

- **HTTP tests** send a request through the router without opening a real port.
- **Database tests** run SQL against the in-memory database.

```sh
cargo test                      # all Rust tests
cargo test health               # only tests whose name contains "health"
cargo test -- --nocapture       # show println! output from tests
```

**Angular** tests are the `*.spec.ts` files next to each component, run with
[Vitest](https://vitest.dev). `src/app/weights/weight.service.spec.ts` shows how
to fake HTTP responses with `HttpTestingController`.

```sh
cd web && npx ng test           # watch mode, re-runs on save
```
