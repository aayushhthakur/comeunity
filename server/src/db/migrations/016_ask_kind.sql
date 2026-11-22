-- The kind of question the quick model read it as (explain, how-to, compare, example,
-- judgement), which shapes the writer's instructions; null when it was not read.
ALTER TABLE ask_contexts ADD COLUMN kind TEXT;
