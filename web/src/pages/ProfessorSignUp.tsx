import { useEffect, useState, type FormEvent } from 'react';
import { config } from '@comeunity/shared';
import { useAuth } from '../auth';
import ExpertisePicker from '../components/ExpertisePicker';

const field = 'block w-full rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal';
const card = 'space-y-md rounded-lg border border-subtle bg-surface/40 p-lg';
const primary = 'w-full rounded-md bg-teal px-lg py-sm text-md font-semibold text-canvas disabled:opacity-50';
const { minutes } = config.auth.professorCode;

interface Sent { signupId: string; email: string; delivery: 'email' | 'terminal'; resendSeconds: number }

// A professor's account in two steps: their details, then the code emailed to them.
// The account exists only once the code is right.
export default function ProfessorSignUp({ onDone }: { onDone: () => void }) {
  const { verifyProfessor } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [expertise, setExpertise] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [remember, setRemember] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Without the suggestions a professor can still write their own areas.
  useEffect(() => { fetch('/api/auth/professor/areas').then(r => r.json()).then(b => setAreas(b.areas ?? [])).catch(() => {}); }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async (path: 'sign-up' | 'resend', body: unknown) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/auth/professor/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) return setError(data.error ?? 'That did not work. Try again.');
      setSent(data);
      setWait(data.resendSeconds);
      setCode('');
    } catch {
      setError('The API is not reachable.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!sent) return;
    setBusy(true);
    setError('');
    const message = await verifyProfessor(sent.signupId, code, remember);
    setBusy(false);
    if (message) setError(message);
    else onDone();
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [key]: e.target.value }));
  const problem = error && <p role="alert" className="text-base text-rose">{error}</p>;

  if (sent) {
    return (
      <form onSubmit={verify} className={card}>
        <p role="status" className="break-words text-md text-ink-secondary">
          {sent.delivery === 'email'
            ? <>We emailed a 6-digit code to <span className="text-ink-primary">{sent.email}</span>. It works for {minutes} minutes. Check spam if it isn't there.</>
            : <>Email isn't set up on this server yet, so nothing was sent to {sent.email}. The 6-digit code is in the terminal ComeUnity runs in.</>}
        </p>
        <label className="block space-y-xs">
          <span className="text-base text-ink-secondary">Code</span>
          <input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code"
            autoFocus required pattern="\d{6}" title="The 6-digit code" className={`${field} font-mono tracking-[0.3em]`} />
        </label>
        {problem}
        <button type="submit" disabled={busy || code.length !== 6} className={primary}>Confirm and create account</button>
        <div className="flex flex-wrap justify-between gap-sm text-base text-ink-secondary">
          <button type="button" disabled={busy || wait > 0} onClick={() => send('resend', { signupId: sent.signupId })} className="hover:text-teal disabled:opacity-60 disabled:hover:text-ink-secondary">
            {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          </button>
          <button type="button" disabled={busy} onClick={() => { setSent(null); setError(''); }} className="hover:text-teal">Change my details</button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={e => { e.preventDefault(); send('sign-up', { ...form, expertise }); }} className={card}>
      <label className="block space-y-xs">
        <span className="text-base text-ink-secondary">Your name</span>
        <input value={form.name} onChange={set('name')} autoComplete="name" required className={field} />
      </label>
      <label className="block space-y-xs">
        <span className="text-base text-ink-secondary">Email</span>
        <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required className={field} />
        <span className="block text-sm text-ink-tertiary">You confirm this address with a code in the next step.</span>
      </label>
      <label className="block space-y-xs">
        <span className="text-base text-ink-secondary">Password</span>
        <input type="password" value={form.password} onChange={set('password')} required minLength={config.auth.minPasswordLength} autoComplete="new-password" className={field} />
        <span className="block text-sm text-ink-tertiary">At least {config.auth.minPasswordLength} characters.</span>
      </label>
      <ExpertisePicker suggestions={areas} value={expertise} onChange={setExpertise} />
      <label className="flex items-center gap-sm text-base text-ink-secondary">
        <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="h-4 w-4 accent-teal" />
        Keep me signed in
      </label>
      {problem}
      <button type="submit" disabled={busy} className={primary}>{busy ? 'Sending the code…' : 'Send my code'}</button>
    </form>
  );
}
