import { Router } from 'express';
import { createAccount, validateSignUp } from '../auth';
import { expertiseOf } from '../professorSignUp';
import type { DB } from '../db';
import { documentRoutes } from './documents';
import { hasOwnLibrary, OWN_LIBRARY, resetToDemo } from '../seed/seed';

const STATUSES = ['approved', 'needs_review', 'rejected'];

// Human review of AI-drafted generic content. This is the only way a question
// reaches `approved`. No auth: the demo runs locally with one operator.
export function adminRoutes(db: DB) {
  const router = Router();

  router.get('/questions', (req, res) => {
    const { status, skill } = req.query;
    const rows = (db.prepare(`
      SELECT q.id, q.slug, q.skill_id AS skillId, s.name AS skillName, q.case_type AS caseType, q.difficulty,
             q.story_points AS storyPoints, q.format, q.prompt, q.options, q.answer_key AS answerKey, q.rubric,
             q.review_status AS reviewStatus, q.created_by AS createdBy
      FROM questions q JOIN skills s ON s.id = q.skill_id
      WHERE q.layer = 'generic'
        AND (@status IS NULL OR q.review_status = @status)
        AND (@skill IS NULL OR q.skill_id = @skill)
      ORDER BY s.name, q.difficulty, q.id`).all({ status: status ?? null, skill: skill ?? null }) as any[])
      .map(q => ({
        ...q,
        options: q.options ? JSON.parse(q.options) : null,
        answerKey: JSON.parse(q.answerKey),
        rubric: q.rubric ? JSON.parse(q.rubric) : null,
      }));
    res.json({ questions: rows, counts: counts(db, 'questions', `layer = 'generic'`) });
  });

  router.get('/primers', (_req, res) => {
    const primers = db.prepare(`
      SELECT s.id, s.slug, s.title, s.primary_skill AS skillId, k.name AS skillName, s.difficulty, s.body,
             s.review_status AS reviewStatus, s.created_by AS createdBy
      FROM sources s JOIN skills k ON k.id = s.primary_skill
      WHERE s.type = 'primer' ORDER BY k.name, s.difficulty, s.id`).all();
    res.json({ primers, counts: counts(db, 'sources', `type = 'primer'`) });
  });

  router.use('/documents', documentRoutes(db));

  // Approved bank questions per skill and difficulty, so a reviewer can see where
  // the bank is thin before a daily set runs short.
  router.get('/coverage', (_req, res) => {
    const rows = db.prepare(`
      SELECT s.id AS skillId, s.name AS skillName, q.difficulty, q.review_status AS status, COUNT(*) AS n
      FROM questions q JOIN skills s ON s.id = q.skill_id
      WHERE q.layer = 'generic' GROUP BY s.id, q.difficulty, q.review_status`).all() as { skillId: string; skillName: string; difficulty: number; status: string; n: number }[];
    const skills = db.prepare('SELECT id, name FROM skills ORDER BY name').all() as { id: string; name: string }[];
    res.json({
      skills: skills.map(s => ({
        skillId: s.id, name: s.name,
        byDifficulty: [1, 2, 3, 4, 5].map(difficulty => {
          const of = (status: string) => rows.find(r => r.skillId === s.id && r.difficulty === difficulty && r.status === status)?.n ?? 0;
          return { difficulty, approved: of('approved'), needsReview: of('needs_review'), rejected: of('rejected') };
        }),
      })),
    });
  });

  // How students rated Ask's answers, unhelpful ones first. Without names: the admin reads
  // the answer, not the student.
  router.get('/ratings', (_req, res) => {
    const groups = db.prepare(`
      SELECT x.prompt_version AS version, x.kind, SUM(r.liked) AS liked, SUM(1 - r.liked) AS notHelpful
      FROM ask_ratings r JOIN ask_contexts x ON x.ask_id = r.ask_id
      GROUP BY x.prompt_version, x.kind ORDER BY MAX(r.ask_id) DESC`).all();
    const rated = (db.prepare(`
      SELECT a.id, a.question, a.answer, a.citations, a.answered_by AS answeredBy, r.liked, r.reason, r.rated_at AS ratedAt,
             x.prompt_version AS version, x.kind, s.title AS caseTitle
      FROM ask_ratings r JOIN asks a ON a.id = r.ask_id LEFT JOIN ask_contexts x ON x.ask_id = a.id LEFT JOIN sources s ON s.id = a.case_id
      ORDER BY r.liked, r.rated_at DESC, a.id DESC LIMIT 100`).all() as any[])
      .map(({ citations, ...r }) => ({ ...r, liked: r.liked === 1, sources: (JSON.parse(citations) as { title: string }[]).map(c => c.title) }));
    res.json({ groups, rated });
  });

  // Questions written from students' own captures. They stay in that student's
  // personal layer; this list is for oversight and nothing here promotes them.
  router.get('/generated', (_req, res) => {
    const rows = (db.prepare(`
      SELECT q.id, q.user_id AS userId, u.name AS studentName, q.skill_id AS skillId, s.name AS skillName, q.difficulty, q.format,
             q.prompt, q.options, q.answer_key AS answerKey, q.rubric, q.created_by AS createdBy, src.title AS sourceTitle
      FROM questions q JOIN skills s ON s.id = q.skill_id JOIN users u ON u.id = q.user_id
      LEFT JOIN chunks c ON c.id = q.source_chunk_id LEFT JOIN sources src ON src.id = c.source_id
      WHERE q.layer = 'personal' ORDER BY q.id DESC`).all() as any[])
      .map(q => ({
        ...q,
        options: q.options ? JSON.parse(q.options) : null,
        answerKey: JSON.parse(q.answerKey),
        rubric: q.rubric ? JSON.parse(q.rubric) : null,
      }));
    res.json({ questions: rows });
  });

  // Professors can create their own account by confirming their email. The admin can also add
  // one here, without that check, and passes on the password. The password is stored hashed and never sent back.
  router.get('/professors', (_req, res) => {
    const professors = db.prepare(`
      SELECT u.id, u.name, a.email, a.created_at AS createdAt, a.email_verified_at AS emailVerifiedAt,
             (SELECT COUNT(*) FROM sources s WHERE s.user_id = u.id AND s.lake = 'professor') AS sources
      FROM accounts a JOIN users u ON u.id = a.user_id
      WHERE a.role = 'professor' ORDER BY a.created_at DESC, u.id DESC`).all() as any[];
    res.json({ professors: professors.map(p => ({ ...p, expertise: expertiseOf(db, p.id) })) });
  });

  // Everyone with a student account; the made-up students of the batch view have none. Counts
  // only: what a student saves and asks is not shown.
  router.get('/students', (_req, res) => {
    const students = db.prepare(`
      SELECT u.id, u.name, a.email, a.created_at AS joinedAt,
             (SELECT MAX(created_at) FROM sessions WHERE user_id = u.id AND expires_at > @now) AS signedInSince,
             (SELECT COUNT(*) FROM sources WHERE user_id = u.id AND lake = 'personal') AS saved,
             (SELECT COUNT(*) FROM asks WHERE user_id = u.id) AS asked
      FROM accounts a JOIN users u ON u.id = a.user_id
      WHERE a.role = 'student' ORDER BY a.created_at DESC, u.id DESC`).all({ now: new Date().toISOString() });
    res.json({ students });
  });

  router.post('/professors', (req, res) => {
    const input = validateSignUp(req.body);
    if ('error' in input) return res.status(400).json({ error: input.error.replace('your name', "the professor's name") });
    if (db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(input.email)) return res.status(409).json({ error: 'That email already has an account.' });
    const { id, name, email } = createAccount(db, { ...input, role: 'professor' });
    res.status(201).json({ professor: { id, name, email } });
  });

  // Back to the state the demo script starts from. Everything the demo student
  // did since the last reset is deleted. The custom header keeps another website
  // from triggering this with a plain cross-site form post.
  router.post('/demo-reset', async (req, res, next) => {
    if (req.get('X-ComeUnity-Confirm') !== 'demo-reset') return res.status(400).json({ error: 'confirmation header missing' });
    if (hasOwnLibrary(db)) return res.status(409).json({ error: OWN_LIBRARY });
    try {
      res.json({ ok: true, seed: await resetToDemo(db) });
    } catch (err) {
      next(err);
    }
  });

  const review = (table: 'questions' | 'sources', scope: string) => {
    router.post(`/${table === 'questions' ? 'questions' : 'primers'}/bulk-approve`, (_req, res) => {
      const { changes } = db.prepare(`UPDATE ${table} SET review_status = 'approved' WHERE ${scope} AND review_status = 'needs_review'`).run();
      res.json({ changed: changes, counts: counts(db, table, scope) });
    });
    router.post(`/${table === 'questions' ? 'questions' : 'primers'}/:id/review`, (req, res) => {
      const { status } = req.body ?? {};
      if (!STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of ${STATUSES.join(', ')}` });
      const { changes } = db.prepare(`UPDATE ${table} SET review_status = ? WHERE id = ? AND ${scope}`).run(status, req.params.id);
      if (!changes) return res.status(404).json({ error: 'not found' });
      res.json({ id: Number(req.params.id), reviewStatus: status, counts: counts(db, table, scope) });
    });
  };
  review('questions', `layer = 'generic'`);
  review('sources', `type = 'primer'`);

  return router;
}

function counts(db: DB, table: string, scope: string) {
  const rows = db.prepare(`SELECT review_status AS status, COUNT(*) AS n FROM ${table} WHERE ${scope} GROUP BY review_status`).all() as { status: string; n: number }[];
  return Object.fromEntries(STATUSES.map(s => [s, rows.find(r => r.status === s)?.n ?? 0]));
}
