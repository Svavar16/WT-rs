-- Browser push subscriptions (one per device that turned the weekly reminder on).
CREATE TABLE push_subscriptions (
    id           INTEGER PRIMARY KEY,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint     TEXT    NOT NULL UNIQUE,
    p256dh       TEXT    NOT NULL,
    auth         TEXT    NOT NULL,
    language     TEXT    NOT NULL DEFAULT 'en',
    created      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_sent_at TEXT
);

CREATE INDEX idx_push_subscriptions_user_id ON push_subscriptions(user_id);

-- Server-wide secrets the app generates itself on first use (the VAPID key).
CREATE TABLE app_secrets (
    name  TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
