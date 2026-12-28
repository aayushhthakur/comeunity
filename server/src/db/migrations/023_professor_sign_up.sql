-- Professors create their own account by confirming their email address. When an address was
-- confirmed; empty for students, and for a professor the admin added by hand.
ALTER TABLE accounts ADD COLUMN email_verified_at TEXT;

-- What a professor teaches, in the order they gave it. An area is a skill's name or their own words.
CREATE TABLE professor_expertise (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  area      TEXT NOT NULL COLLATE NOCASE,
  position  INTEGER NOT NULL,
  PRIMARY KEY (user_id, area)
);

-- A sign-up waiting for its emailed code. No account exists until the code is entered, so an
-- unconfirmed professor is in no list. Only hashes of the password and the code are stored.
CREATE TABLE professor_signups (
  id            TEXT PRIMARY KEY,            -- random, known only to the browser that signed up
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  expertise     TEXT NOT NULL,               -- JSON list
  code_hash     TEXT NOT NULL,
  attempts      INTEGER NOT NULL DEFAULT 0,  -- wrong codes entered since the last one was sent
  expires_at    TEXT NOT NULL
);

-- Codes sent in the last hour, to limit how often one address is emailed.
CREATE TABLE verification_sends (
  id       INTEGER PRIMARY KEY,
  email    TEXT NOT NULL,
  sent_at  TEXT NOT NULL
);
