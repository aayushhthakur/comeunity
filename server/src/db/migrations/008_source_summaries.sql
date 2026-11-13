-- The article a student reads in the feed in place of a capture's full text.
-- Written by the LLM once per capture and kept, so opening it again costs nothing.
CREATE TABLE source_summaries (
  source_id  INTEGER PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  summary    TEXT NOT NULL,
  written_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_source_summaries_user ON source_summaries(user_id);
