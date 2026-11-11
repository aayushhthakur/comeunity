-- Sign-in. An account belongs to one users row. The seeded demo student has an
-- account with no email or password: it is opened from the sign-in screen's demo button.
CREATE TABLE accounts (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email         TEXT UNIQUE,                 -- lower-cased
  password_hash TEXT,                        -- scrypt$salt$hash
  role          TEXT NOT NULL CHECK (role IN ('student','admin')),
  onboarded_at  TEXT,                        -- set the first time a student saves their interests
  created_at    TEXT NOT NULL
);

-- Only a hash of the session token is stored, so a copy of the database can't be used to sign in.
CREATE TABLE sessions (
  token_hash    TEXT PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
