-- The searches an answer ran: the question itself, or one search per thing a question
-- about several things asks about.
ALTER TABLE ask_contexts ADD COLUMN searches TEXT NOT NULL DEFAULT '[]';
