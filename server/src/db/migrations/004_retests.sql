-- A failed re-test reopens a card. Only answers given after that count towards
-- its mastery bar again.
ALTER TABLE sprint_cards ADD COLUMN reopened_at TEXT;

-- Re-test questions for finished cards are a fourth part of the daily set.
CREATE TABLE daily_sets_next (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  day           TEXT NOT NULL,              -- clock date, YYYY-MM-DD
  ord           INTEGER NOT NULL,
  question_id   INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  part          TEXT NOT NULL CHECK (part IN ('generic','personal','gap','retest')),
  card_id       INTEGER REFERENCES sprint_cards(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, day, ord),
  UNIQUE (user_id, day, question_id)
);
INSERT INTO daily_sets_next SELECT * FROM daily_sets;
DROP TABLE daily_sets;
ALTER TABLE daily_sets_next RENAME TO daily_sets;
