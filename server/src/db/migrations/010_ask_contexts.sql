-- What one answer was prepared from: every passage retrieval returned, whether it
-- cleared the score floor and was sent to the model, and whether the answer cited it.
-- With this, a poor answer can be traced to retrieval or to the model.
CREATE TABLE ask_contexts (
  ask_id          INTEGER PRIMARY KEY REFERENCES asks(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prompt_version  TEXT NOT NULL,
  chat_model      TEXT,                       -- null when no model was called
  embed_model     TEXT NOT NULL,
  passages        TEXT NOT NULL DEFAULT '[]', -- JSON: [{ chunkId, sourceId, lake, score, sent, cited }]
  prompt_chars    INTEGER NOT NULL DEFAULT 0, -- system + user text sent to the model
  retrieve_ms     INTEGER NOT NULL,
  answer_ms       INTEGER NOT NULL,
  error           TEXT                        -- what went wrong: search fell back to shared words, or the model's answer was not used
);
