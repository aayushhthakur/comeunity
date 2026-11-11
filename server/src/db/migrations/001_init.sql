-- Every table carries user_id. user_id = 0 is the reserved system owner of the
-- generic lake. Professor exists as an owner type and lake so Phase 7 needs no
-- migration; it has no screens yet and retrieval does not return its content.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL,            -- self-reference, for the uniform rule
  name          TEXT NOT NULL,
  owner_type    TEXT NOT NULL CHECK (owner_type IN ('student','system','professor')),
  is_synthetic  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE skills (
  id            TEXT PRIMARY KEY,
  user_id       INTEGER NOT NULL DEFAULT 0 REFERENCES users(id),
  name          TEXT NOT NULL,
  description   TEXT NOT NULL,
  domain        TEXT NOT NULL,               -- the subject area, 'consulting' for now
  keywords      TEXT NOT NULL DEFAULT '[]'   -- JSON array, used by the offline tagger
);

-- Interests are required for a student and come from the skills map.
CREATE TABLE student_interests (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  skill_id      TEXT NOT NULL REFERENCES skills(id),
  PRIMARY KEY (user_id, skill_id)
);

-- A goal is optional: a course, an exam or a role, plus the skills it covers.
CREATE TABLE student_goals (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id),
  type          TEXT NOT NULL CHECK (type IN ('course','exam','role')),
  title         TEXT NOT NULL
);

CREATE TABLE student_goal_skills (
  user_id       INTEGER NOT NULL REFERENCES student_goals(user_id) ON DELETE CASCADE,
  skill_id      TEXT NOT NULL REFERENCES skills(id),
  PRIMARY KEY (user_id, skill_id)
);

CREATE TABLE skill_edges (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  from_skill    TEXT NOT NULL REFERENCES skills(id),
  to_skill      TEXT NOT NULL REFERENCES skills(id),
  weight        REAL NOT NULL,
  origin        TEXT NOT NULL CHECK (origin IN ('shared','personal')),
  UNIQUE (user_id, from_skill, to_skill, origin)
);

-- A generic primer is a source with type 'primer' and lake 'generic'.
CREATE TABLE sources (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  lake          TEXT NOT NULL CHECK (lake IN ('generic','personal','professor')),
  url           TEXT,
  slug          TEXT,
  title         TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('primer','youtube','article','pdf','slides','video')),
  primary_skill TEXT REFERENCES skills(id),
  difficulty    INTEGER,
  body          TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK (review_status IN ('approved','needs_review','rejected')),
  created_by    TEXT NOT NULL CHECK (created_by IN ('human','ai','student','professor')),
  captured_at   TEXT NOT NULL
);

CREATE TABLE chunks (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  source_id     INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  lake          TEXT NOT NULL CHECK (lake IN ('generic','personal','professor')),
  ord           INTEGER NOT NULL,
  text          TEXT NOT NULL,
  content_hash  TEXT NOT NULL,
  embedding     BLOB NOT NULL,
  embed_model   TEXT NOT NULL
);
CREATE INDEX chunks_user ON chunks(user_id);

CREATE TABLE chunk_skill_tags (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  chunk_id      INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  skill_id      TEXT NOT NULL REFERENCES skills(id),
  relevance     REAL NOT NULL CHECK (relevance BETWEEN 0 AND 1),
  PRIMARY KEY (chunk_id, skill_id)
);

CREATE TABLE questions (
  id              INTEGER PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id),
  slug            TEXT UNIQUE,
  skill_id        TEXT NOT NULL REFERENCES skills(id),
  case_type       TEXT NOT NULL,
  difficulty      INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  story_points    INTEGER NOT NULL,
  format          TEXT NOT NULL CHECK (format IN ('mcq','numeric','open')),
  prompt          TEXT NOT NULL,
  options         TEXT,                     -- JSON array, mcq only
  answer_key      TEXT NOT NULL,            -- JSON
  rubric          TEXT,                     -- JSON array, open only
  layer           TEXT NOT NULL CHECK (layer IN ('generic','personal','professor')),
  source_chunk_id INTEGER REFERENCES chunks(id),
  review_status   TEXT NOT NULL CHECK (review_status IN ('approved','needs_review','rejected')),
  created_by      TEXT NOT NULL CHECK (created_by IN ('human','ai'))
);
CREATE INDEX questions_skill ON questions(skill_id, review_status);

CREATE TABLE question_ratings (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  question_id   INTEGER PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
  rating        REAL NOT NULL
);

CREATE TABLE sprint_cards (
  id              INTEGER PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id),
  title           TEXT NOT NULL,
  skill_ids       TEXT NOT NULL,            -- JSON array
  story_points    INTEGER NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('backlog','this_sprint','in_progress','ready_to_verify','done')),
  retest_step     INTEGER NOT NULL DEFAULT 0,
  next_retest_at  TEXT
);

CREATE TABLE card_content_links (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  card_id       INTEGER NOT NULL REFERENCES sprint_cards(id) ON DELETE CASCADE,
  source_id     INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  skill_id      TEXT NOT NULL REFERENCES skills(id),
  relevance     REAL NOT NULL,
  PRIMARY KEY (card_id, source_id, skill_id)
);

CREATE TABLE attempts (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  question_id   INTEGER NOT NULL REFERENCES questions(id),
  card_id       INTEGER REFERENCES sprint_cards(id),
  answer        TEXT NOT NULL,
  score         REAL NOT NULL,
  correct       INTEGER NOT NULL,
  xp_awarded    INTEGER NOT NULL,
  answered_at   TEXT NOT NULL
);
CREATE INDEX attempts_user ON attempts(user_id, answered_at);

CREATE TABLE skill_ratings (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  skill_id      TEXT NOT NULL REFERENCES skills(id),
  rating        REAL NOT NULL,
  PRIMARY KEY (user_id, skill_id)
);

CREATE TABLE xp_ledger (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  attempt_id    INTEGER REFERENCES attempts(id),
  amount        INTEGER NOT NULL,
  reason        TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

-- "Simulate next day" moves this offset; all engine time flows through clock.ts.
CREATE TABLE app_clock (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id),
  day_offset    INTEGER NOT NULL DEFAULT 0
);
