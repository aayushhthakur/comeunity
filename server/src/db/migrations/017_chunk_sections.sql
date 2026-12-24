-- Where each passage sits in its document's text (sources.body), and the headings above it.
-- Ask matches on the short passage and hands the writer the section around it. Null for
-- passages stored before this, which are read as they are until they are cut again.
ALTER TABLE chunks ADD COLUMN section TEXT;
ALTER TABLE chunks ADD COLUMN start_at INTEGER;
ALTER TABLE chunks ADD COLUMN end_at INTEGER;
ALTER TABLE chunks ADD COLUMN section_start INTEGER;
ALTER TABLE chunks ADD COLUMN section_end INTEGER;
