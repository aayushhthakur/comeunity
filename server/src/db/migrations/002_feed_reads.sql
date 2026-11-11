-- Which sources a student opened in the feed. Opening is only ever recorded here:
-- it never moves a sprint card.
CREATE TABLE source_reads (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  source_id     INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  read_at       TEXT NOT NULL,
  PRIMARY KEY (user_id, source_id)
);
