-- A second fingerprint for every passage, from a small meaning model that runs on this
-- machine. Search uses it when the main embedding model can't be reached, so an outage
-- never leaves the lake searchable only by shared words.
ALTER TABLE chunks ADD COLUMN backup_embedding BLOB;
ALTER TABLE chunks ADD COLUMN backup_model TEXT;
