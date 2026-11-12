-- A source type for uploaded Word and text files and for Google Docs. SQLite can't
-- change a CHECK, so the table is rebuilt. migrate() runs with foreign keys off, so
-- dropping the old table does not cascade into chunks.
CREATE TABLE sources_next (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  lake          TEXT NOT NULL CHECK (lake IN ('generic','personal','professor')),
  url           TEXT,
  slug          TEXT,
  title         TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('primer','youtube','article','pdf','slides','video','doc')),
  primary_skill TEXT REFERENCES skills(id),
  difficulty    INTEGER,
  body          TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK (review_status IN ('approved','needs_review','rejected')),
  created_by    TEXT NOT NULL CHECK (created_by IN ('human','ai','student','professor')),
  captured_at   TEXT NOT NULL
);
INSERT INTO sources_next SELECT * FROM sources;
DROP TABLE sources;
ALTER TABLE sources_next RENAME TO sources;
