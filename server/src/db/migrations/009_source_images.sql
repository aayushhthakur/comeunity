-- The lead photo shown with a capture in the feed, found once in a free photo
-- library and kept. Only the photo's address and credit are stored, not the file.
CREATE TABLE source_images (
  source_id        INTEGER PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  url              TEXT NOT NULL,
  alt              TEXT NOT NULL,
  photographer     TEXT NOT NULL,
  photographer_url TEXT NOT NULL,
  photo_url        TEXT NOT NULL,
  query            TEXT NOT NULL,
  created_at       TEXT NOT NULL
);
CREATE INDEX idx_source_images_user ON source_images(user_id);
