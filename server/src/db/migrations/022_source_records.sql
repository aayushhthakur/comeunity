-- The waiting area: a document added to the core curriculum is held until the admin
-- approves it, and nothing a student sees reads a held document. Everything already
-- stored stays in use, so it starts as not held.
ALTER TABLE sources ADD COLUMN held INTEGER NOT NULL DEFAULT 0 CHECK (held IN (0, 1));

-- Where a document came from and why it may be used. `url` was already there.
-- permission: 'own' (the admin's own work), 'granted' (the owner said yes) or
-- 'open' (an open licence); permission_note says who agreed, or which licence.
ALTER TABLE sources ADD COLUMN author TEXT;
ALTER TABLE sources ADD COLUMN permission TEXT CHECK (permission IN ('own','granted','open'));
ALTER TABLE sources ADD COLUMN permission_note TEXT;
-- The day to look at it again (YYYY-MM-DD), for facts that go out of date.
ALTER TABLE sources ADD COLUMN review_by TEXT;
ALTER TABLE sources ADD COLUMN reviewed_at TEXT;
