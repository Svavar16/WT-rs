-- Sessions are now stored by the SHA-256 of their token (see auth/session.rs),
-- so the old rows, keyed by the raw token, can never match again. Remove them:
-- everyone signs in once more.
DELETE FROM sessions;
