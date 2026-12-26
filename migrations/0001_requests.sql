CREATE TABLE IF NOT EXISTS requests (
  reference TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('preorder','research_interest','contact')),
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','replied','closed','spam')),
  received_at TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  environment TEXT,
  topic TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS requests_inbox ON requests(status, received_at DESC);
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  count INTEGER NOT NULL
);
