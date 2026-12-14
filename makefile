.PHONY: install run run_web dev dev_mock screen_check pwa_assets pwa_screenshots api_types test test_rust test_web check fmt build_web build start docker_build docker_run clean_db

# One-time setup: install the Angular dependencies
install:
	cd web && npm ci

# --- Development ---------------------------------------------------------------

# Rust server only, on http://localhost:5171
run:
	cargo run

# Angular dev server on http://localhost:4200, proxies /api to the Rust server
run_web:
	cd web && npm start

# Both at once. Open http://localhost:4200 in the browser.
dev:
	$(MAKE) -j2 run run_web

# Angular only, against an in-browser fake API (no Rust needed). Starts signed
# in as test / test. See web/src/app/mock/mock-backend.ts.
dev_mock:
	cd web && npm run start:mock

# With the Rust server running: regenerate web/src/app/api/openapi.d.ts from
# its OpenAPI spec (/api/openapi.json), so a contract change breaks the Angular build.
api_types:
	cd web && npm run api-types

# With dev_mock running: screenshot every screen at phone width (375px), in
# light/English and dark/Icelandic (the longest strings), failing on horizontal
# overflow. Screenshots go to /tmp/screens. Uses $CHROME_BIN or chromium.
screen_check:
	node web/scripts/screen-check.mjs 375 light /tmp/screens en
	node web/scripts/screen-check.mjs 375 dark /tmp/screens is

# After changing web/src/assets-src/icon.svg: regenerate the app icons, favicon
# and iOS launch screens (and their tags in index.html). Needs ImageMagick 7.
pwa_assets:
	sh web/scripts/make-icons.sh
	node web/scripts/make-splash.mjs
	cd web && npx prettier --write src/index.html

# With dev_mock running: retake the screenshots Android/desktop Chrome show in
# the install sheet (web/public/screenshots) and list them in the manifest.
pwa_screenshots:
	node web/scripts/make-screenshots.mjs

# --- Quality -------------------------------------------------------------------

test: test_rust test_web

test_rust:
	cargo test

test_web:
	cd web && npx ng test --watch=false

# Formatting + lints for both sides, fails on any warning. Run before committing.
check:
	cargo fmt --check
	cargo clippy --all-targets -- -D warnings
	cd web && npx prettier --check src scripts
	cd web && npx ng lint

# Auto-format all code
fmt:
	cargo fmt
	cd web && npx prettier --write src

# --- Production build ----------------------------------------------------------

# Build Angular into web/dist/web/browser
build_web:
	cd web && npm run build

# One self-contained binary at target/release/weight_tracker. Angular must be
# built first, because the release build embeds those files.
build: build_web
	cargo build --release

# Run the production binary: serves both API and Angular on port 5171
start: build
	./target/release/weight_tracker

# Alpine image with the one binary (see Dockerfile); data in the weight-data volume.
docker_build:
	docker build -t weight-tracker .

docker_run:
	docker run --rm -p 5171:5171 -v weight-data:/data weight-tracker

# --- Database ------------------------------------------------------------------

# Delete the local dev database. It's recreated (empty) on the next run.
clean_db:
	rm -f weight_tracker.db weight_tracker.db-shm weight_tracker.db-wal
