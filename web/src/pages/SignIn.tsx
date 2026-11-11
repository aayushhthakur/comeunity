import { useState, type FormEvent } from 'react';
import { config } from '@comeunity/shared';
import { useAuth } from '../auth';

const field = 'block w-full rounded-md border border-default bg-surface px-md py-sm text-md outline-none placeholder:text-ink-quaternary focus:border-teal';

export default function SignInPage() {
  const { signIn, signUp, demo } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setError('');
    const message = await action();
    if (message) setError(message);
    setBusy(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(() => (mode === 'in' ? signIn(email, password) : signUp(name, email, password)));
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-lg py-xl text-ink-primary">
      <div className="w-full max-w-sm space-y-xl">
        <header className="space-y-sm text-center">
          <p className="font-serif text-4xl">ComeUnity</p>
          <p className="text-md text-ink-secondary">{mode === 'in' ? 'Sign in to pick up where you left off.' : 'Create your account. You choose your interests next.'}</p>
        </header>

        <form onSubmit={submit} className="space-y-md rounded-lg border border-subtle bg-surface/40 p-lg">
          {mode === 'up' && (
            <label className="block space-y-xs">
              <span className="text-base text-ink-secondary">Your name</span>
              <input value={name} onChange={e => setName(e.target.value)} autoComplete="name" required className={field} />
            </label>
          )}
          <label className="block space-y-xs">
            <span className="text-base text-ink-secondary">Email</span>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required className={field} />
          </label>
          <label className="block space-y-xs">
            <span className="text-base text-ink-secondary">Password</span>
            <input
              type="password" value={password} onChange={e => setPassword(e.target.value)} required
              minLength={mode === 'up' ? config.auth.minPasswordLength : undefined}
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'} className={field}
            />
            {mode === 'up' && <span className="block text-sm text-ink-tertiary">At least {config.auth.minPasswordLength} characters.</span>}
          </label>
          {error && <p role="alert" className="text-base text-rose">{error}</p>}
          <button type="submit" disabled={busy} className="w-full rounded-md bg-teal px-lg py-sm text-md font-semibold text-canvas disabled:opacity-50">
            {mode === 'in' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="space-y-md text-center text-base text-ink-secondary">
          <p>
            {mode === 'in' ? 'New here?' : 'Already have an account?'}{' '}
            <button type="button" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(''); }} className="text-teal hover:underline">
              {mode === 'in' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
          {config.auth.demoSignIn && (
            <button type="button" disabled={busy} onClick={() => run(demo)} className="rounded-md border border-subtle px-lg py-sm text-ink-secondary hover:border-teal hover:text-teal disabled:opacity-50">
              Continue as the demo student
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
