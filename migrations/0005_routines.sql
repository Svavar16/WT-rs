-- AI-generated workout routines: a two-week template plus weekly progression.
-- `input` and `plan` are JSON (validated by the server before storing).
CREATE TABLE routines (
    id      INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    input   TEXT    NOT NULL,
    plan    TEXT    NOT NULL,
    model   TEXT    NOT NULL
);

CREATE INDEX idx_routines_user_id ON routines(user_id, created);
