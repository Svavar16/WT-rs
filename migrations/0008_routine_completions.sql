-- Exercises the user has finished in a routine. `week` is 1-based as shown in the
-- app; `day` and `exercise` are 0-based positions in the two-week template.
CREATE TABLE routine_completions (
    routine_id   INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    week         INTEGER NOT NULL,
    day          INTEGER NOT NULL,
    exercise     INTEGER NOT NULL,
    completed_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (routine_id, week, day, exercise)
);
