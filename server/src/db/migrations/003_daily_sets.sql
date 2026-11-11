-- One row per question in a student's set for a clock day. The set is stored so
-- it stays the same through the day while answers come in.
CREATE TABLE daily_sets (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  day           TEXT NOT NULL,              -- clock date, YYYY-MM-DD
  ord           INTEGER NOT NULL,
  question_id   INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  part          TEXT NOT NULL CHECK (part IN ('generic','personal','gap')),
  card_id       INTEGER REFERENCES sprint_cards(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, day, ord),
  UNIQUE (user_id, day, question_id)
);
