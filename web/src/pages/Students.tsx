import { useEffect, useState } from 'react';

interface Student { id: number; name: string; email: string | null; joinedAt: string; signedInSince: string | null; saved: number; asked: number }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// Everyone with a student account. Counts only: what a student saves and asks stays theirs.
export default function Students() {
  const [students, setStudents] = useState<Student[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/admin/students').then(async r => { if (!r.ok) throw new Error(); setStudents((await r.json()).students); }).catch(() => setError('The students could not be loaded.'));
  }, []);
  if (error) return <p className="text-rose">{error}</p>;
  if (!students) return <p className="text-ink-tertiary">Loading the students…</p>;
  const visible = students.filter(s => `${s.name} ${s.email ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="space-y-md">
      <div className="flex flex-wrap items-center gap-md">
        <p className="text-base text-ink-secondary">{students.length} {students.length === 1 ? 'student has' : 'students have'} an account.</p>
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search names and emails" aria-label="Search names and emails"
          className="min-w-[14rem] flex-1 rounded-md border border-subtle bg-surface px-md py-xs text-sm outline-none focus:border-teal" />
      </div>
      {visible.length === 0 ? <p className="text-ink-tertiary">{students.length ? 'No student matches your search.' : 'No students yet.'}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-subtle text-left font-mono text-xs text-ink-tertiary">
                <th className="py-xs pr-md font-normal">Name</th><th className="py-xs pr-md font-normal">Email</th><th className="py-xs pr-md font-normal">Joined</th><th className="py-xs pr-md font-normal">Signed in since</th>
                <th className="py-xs pr-md text-right font-normal">In library</th><th className="py-xs text-right font-normal">Questions asked</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(s => (
                <tr key={s.id} className="border-b border-subtle">
                  <td className="py-sm pr-md">{s.name}</td><td className="py-sm pr-md text-ink-secondary">{s.email ?? 'Demo student, no email'}</td>
                  <td className="whitespace-nowrap py-sm pr-md">{day(s.joinedAt)}</td><td className="whitespace-nowrap py-sm pr-md">{s.signedInSince ? day(s.signedInSince) : 'Signed out'}</td>
                  <td className="py-sm pr-md text-right font-mono">{s.saved}</td><td className="py-sm text-right font-mono">{s.asked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
