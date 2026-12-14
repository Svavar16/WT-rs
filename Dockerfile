# One small Alpine image with the server binary (API + embedded Angular app).
#   docker build -t weight-tracker .
#   docker run -p 5171:5171 -v weight-data:/data weight-tracker

# --- 1. Angular -----------------------------------------------------------------
FROM node:24-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# --- 2. Rust (musl, so it runs on Alpine) ----------------------------------------
FROM rust:1-alpine AS server
# musl-dev: the C library headers; cmake/perl/make: build aws-lc (TLS for push).
RUN apk add --no-cache musl-dev cmake perl make
WORKDIR /app
COPY Cargo.toml Cargo.lock build.rs ./
COPY src ./src
COPY migrations ./migrations
COPY test-fixtures ./test-fixtures
# rust-embed bakes this folder into the binary at compile time.
COPY --from=web /app/web/dist/web/browser ./web/dist/web/browser
# Cache mounts keep downloaded crates and compiled deps between builds.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    cargo build --release && cp target/release/weight_tracker /weight_tracker

# --- 3. Runtime -----------------------------------------------------------------
FROM alpine:3
# ca-certificates: trusted roots for the HTTPS calls to Apple's/Google's push services.
# tini: a tiny init as PID 1, so `docker stop` (SIGTERM) stops the server right away.
RUN apk add --no-cache ca-certificates tini \
    && adduser -D -H -u 10001 app \
    && mkdir /data && chown app /data
COPY --from=server /weight_tracker /usr/local/bin/weight_tracker
USER app
ENV PORT=5171 \
    DATABASE_URL=sqlite:/data/weight_tracker.db \
    RUST_LOG=info
# The database (and the push signing key inside it) lives here: keep it on a volume.
VOLUME /data
EXPOSE 5171
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["weight_tracker"]
