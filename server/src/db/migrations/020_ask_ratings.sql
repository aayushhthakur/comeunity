-- What a student thought of an answer. It is for people to read: nothing in Ask uses it.
-- Removing the answer removes its rating.
CREATE TABLE ask_ratings (
  ask_id    INTEGER PRIMARY KEY REFERENCES asks(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  liked     INTEGER NOT NULL CHECK (liked IN (0, 1)),
  reason    TEXT CHECK (reason IN ('wrong', 'not_answered', 'too_general', 'wrong_case')),
  rated_at  TEXT NOT NULL
);
