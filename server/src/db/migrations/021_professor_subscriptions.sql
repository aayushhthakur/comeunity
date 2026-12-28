-- The professors a student subscribes to. Subscribing opens a professor's notes and
-- materials to the student; it does not change what Ask can answer from.
CREATE TABLE professor_subscriptions (
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  professor_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscribed_at  TEXT NOT NULL,
  PRIMARY KEY (user_id, professor_id)
);

-- Where something in a student's library came from, when they added it from a professor.
-- The library holds a copy, so it stays if the student unsubscribes or the professor
-- removes the original, which only clears original_id.
CREATE TABLE library_copies (
  source_id      INTEGER PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  professor_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_id    INTEGER REFERENCES sources(id) ON DELETE SET NULL,
  UNIQUE (user_id, original_id)
);
CREATE INDEX library_copies_original ON library_copies (original_id);
