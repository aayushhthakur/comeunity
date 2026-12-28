import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db';

const migration = readFileSync(fileURLToPath(new URL('../src/db/migrations/025_demo_names.sql', import.meta.url)), 'utf8');

describe('the names of the demo accounts', () => {
  it('change on a library seeded earlier, and leave everyone else alone', () => {
    const db = openDb(':memory:');
    const add = db.prepare('INSERT INTO users (id, user_id, name, owner_type) VALUES (?, ?, ?, ?)');
    add.run(1, 1, 'Demo Student', 'student');
    add.run(2, 2, 'Demo Professor', 'professor');
    add.run(3, 3, 'Asha Rao', 'student');
    add.run(4, 4, 'Prof. Iyer', 'professor');
    db.exec(migration);
    expect(db.prepare('SELECT name FROM users WHERE id IN (1, 2, 3, 4) ORDER BY id').pluck().all()).toEqual(['Demo User', 'Demo Expert', 'Asha Rao', 'Prof. Iyer']);
  });
});
