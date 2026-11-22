-- A follow-up question is read with the student's earlier questions. The answer keeps the
-- question it followed on from, for the Ask screen; the log keeps every earlier ask used.
ALTER TABLE asks ADD COLUMN follows TEXT;
ALTER TABLE ask_contexts ADD COLUMN earlier TEXT NOT NULL DEFAULT '[]';
