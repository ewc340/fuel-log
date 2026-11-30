-- In-app sign-in sessions. Only a SHA-256 of the session token is stored, never the token itself.
CREATE TABLE sessions (
  id_hash    TEXT    PRIMARY KEY,
  email      TEXT    NOT NULL,       -- same user id the records table uses
  name       TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_email ON sessions (email);
