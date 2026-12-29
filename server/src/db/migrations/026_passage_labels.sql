-- What a passage is about: the industries of the businesses in it and the business problems
-- it discusses, by the ids in lake/topics.ts. Ask can then search one industry and problem
-- at a time. Skill tags stay as they are: the library, the feed and practice use those.
CREATE TABLE chunk_labels (
  user_id   INTEGER NOT NULL REFERENCES users(id),
  chunk_id  INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('industry', 'problem')),
  label     TEXT NOT NULL,
  PRIMARY KEY (chunk_id, kind, label)
);
CREATE INDEX chunk_labels_label ON chunk_labels (kind, label);

-- What labelled the passage: 'case' for a case's own TYPE and INDUSTRY lines, else the
-- model's name. NULL = not looked at yet, which is not the same as "about no industry".
ALTER TABLE chunks ADD COLUMN labelled_by TEXT;
