import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export interface SessionUser { id: number; name: string; email: string | null; role: 'student' | 'admin' | 'professor'; onboarded: boolean }

// What people see for each role. The code, the API and the database keep student and professor.
export const ROLE_LABEL: Record<SessionUser['role'], string> = { student: 'User', professor: 'Expert', admin: 'Admin' };

interface Auth {
  user: SessionUser | null;
  loading: boolean;
  // Each returns an error message for the form, or null when it worked.
  // `remember` keeps the session after the browser closes.
  signIn: (email: string, password: string, remember: boolean) => Promise<string | null>;
  signUp: (name: string, email: string, password: string, remember: boolean) => Promise<string | null>;
  // The emailed code, which creates a professor's account and signs them in.
  verifyProfessor: (signupId: string, code: string, remember: boolean) => Promise<string | null>;
  demo: (remember: boolean) => Promise<string | null>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me');
      setUser(res.ok ? (await res.json()).user : null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const post = async (path: string, body?: unknown) => {
    try {
      const res = await fetch(`/api/auth/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) return (data.error as string) ?? 'That did not work. Try again.';
      setUser(data.user ?? null);
      return null;
    } catch {
      return 'The API is not reachable.';
    }
  };

  const value: Auth = {
    user, loading, refresh,
    signIn: (email, password, remember) => post('sign-in', { email, password, remember }),
    signUp: (name, email, password, remember) => post('sign-up', { name, email, password, remember }),
    verifyProfessor: (signupId, code, remember) => post('professor/verify', { signupId, code, remember }),
    demo: remember => post('demo', { remember }),
    signOut: async () => { await post('sign-out'); setUser(null); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth needs an AuthProvider above it.');
  return auth;
}
