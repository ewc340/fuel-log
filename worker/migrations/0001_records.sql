-- Generic per-user record store, reusable across apps: each app picks a `collection` name.
CREATE TABLE records (
  user_id    TEXT    NOT NULL,
  collection TEXT    NOT NULL,
  uid        TEXT    NOT NULL,
  data       TEXT    NOT NULL,           -- JSON
  updated_at INTEGER NOT NULL,           -- client ms timestamp, last write wins
  deleted    INTEGER NOT NULL DEFAULT 0, -- tombstone so deletes sync
  version    INTEGER NOT NULL,           -- per-user change counter, for incremental pulls
  PRIMARY KEY (user_id, collection, uid)
);
CREATE INDEX records_pull ON records (user_id, collection, version);

CREATE TABLE counters (
  user_id TEXT PRIMARY KEY,
  v       INTEGER NOT NULL
);
