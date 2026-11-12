-- A third sign-in role: the professor, who owns the professor lake.
CREATE TABLE accounts_next (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email         TEXT UNIQUE,                 -- lower-cased
  password_hash TEXT,                        -- scrypt$salt$hash
  role          TEXT NOT NULL CHECK (role IN ('student','admin','professor')),
  onboarded_at  TEXT,                        -- set the first time a student saves their interests
  created_at    TEXT NOT NULL
);
INSERT INTO accounts_next SELECT * FROM accounts;
DROP TABLE accounts;
ALTER TABLE accounts_next RENAME TO accounts;

-- A question a student asked, and the answer prepared from the three lakes.
-- A student never browses the generic or professor lake: this is the only way in.
CREATE TABLE asks (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question      TEXT NOT NULL,
  answer        TEXT NOT NULL,
  citations     TEXT NOT NULL DEFAULT '[]',  -- JSON: [{ n, sourceId, title, lake, quote }]
  cards         TEXT NOT NULL DEFAULT '[]',  -- JSON: cards the cited sources were linked to
  answered_by   TEXT NOT NULL CHECK (answered_by IN ('gemini','offline','none')),
  asked_at      TEXT NOT NULL
);
CREATE INDEX asks_user ON asks (user_id, asked_at);
