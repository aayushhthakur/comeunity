import { useState } from 'react';
import { Toaster } from 'sonner';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, LogOut, Settings2, Library, Rss, Database, ShieldCheck, Columns, Swords, Gamepad2, BarChart3, Network, Users, MessageCircle, GraduationCap } from 'lucide-react';
import AnimatedTabs from './ported/stratedge/components/AnimatedTabs';
import { AppProvider } from './ported/stratedge/context/AppContext';
import BrainGames from './ported/stratedge/pages/BrainGames';
import ProgressTracker from './ported/stratedge/pages/ProgressTracker';
import HomePage from './pages/Home';
import LakePage from './pages/Lake';
import LibraryPage from './pages/Library';
import FeedPage from './pages/Feed';
import SprintPage from './pages/Sprint';
import ArenaPage from './pages/Arena';
import OnboardingPage from './pages/Onboarding';
import AdminPage from './pages/Admin';
import AskPage from './pages/Ask';
import ProfessorPage from './pages/Professor';
import GraphPage from './pages/Graph';
import BatchPage from './pages/Batch';
import DayControl from './components/DayControl';
import Landing from './pages/Landing';
import SignInPage from './pages/SignIn';
import { AuthProvider, useAuth } from './auth';

// Brain games and Progress are still the ported StratEdge pages on stub data. Every other screen is wired to the API.
// `roles` lists who sees a tab. The generic lake is the admin's alone, and the professor
// lake its professor's: a student reaches both only through Ask and the Arena.
const TABS = [
  { id: '/', label: 'Home', icon: Home, roles: ['student'] },
  { id: '/ask', label: 'Ask', icon: MessageCircle, roles: ['student'] },
  { id: '/feed', label: 'Feed', icon: Rss, roles: ['student'] },
  { id: '/library', label: 'Library', icon: Library, roles: ['student'] },
  { id: '/sprint', label: 'Sprint board', icon: Columns, roles: ['student'] },
  { id: '/arena', label: 'Arena', icon: Swords, roles: ['student'] },
  { id: '/admin', label: 'Admin', icon: ShieldCheck, roles: ['admin'] },
  { id: '/lake', label: 'Lake', icon: Database, roles: ['admin'] },
  { id: '/professor', label: 'Course material', icon: GraduationCap, roles: ['professor'] },
  { id: '/games', label: 'Brain games', icon: Gamepad2, roles: ['student'] },
  { id: '/progress', label: 'Progress', icon: BarChart3, roles: ['student'] },
  { id: '/graph', label: 'Graph', icon: Network, roles: ['student'] },
  { id: '/batch', label: 'Batch', icon: Users, roles: ['student', 'admin'] },
];

function Shell() {
  const { user, loading, refresh: refreshUser, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Bumped when the demo clock or the demo data changes, so the open screen loads again.
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey(k => k + 1);

  if (loading) return <div className="min-h-screen bg-canvas" />;
  if (!user) return <SignInPage />;

  const leave = async () => { await signOut(); navigate('/'); };
  const account = (
    <div className="ml-auto flex items-center gap-md text-base text-ink-secondary">
      <span>{user.name}{user.role !== 'student' && <span className="ml-sm rounded-sm border border-subtle px-sm py-[1px] font-mono text-xs text-ink-tertiary">{user.role}</span>}</span>
      {user.role === 'student' && user.onboarded && (
        <Link to="/preferences" aria-label="Preferences" title="Preferences" className="hover:text-teal"><Settings2 size={16} /></Link>
      )}
      <button onClick={leave} aria-label="Sign out" title="Sign out" className="hover:text-teal"><LogOut size={16} /></button>
    </div>
  );

  // A new student sees only this until their interests are saved. It never comes back after that.
  if (user.role === 'student' && !user.onboarded) {
    return (
      <div className="min-h-screen bg-canvas text-ink-primary">
        <header className="flex items-center gap-lg border-b border-subtle px-xl py-md">
          <span className="font-serif text-xl">ComeUnity</span>
          {account}
        </header>
        <main className="mx-auto max-w-content px-xl py-xl">
          <OnboardingPage onDone={async () => { await refreshUser(); navigate('/'); }} />
        </main>
      </div>
    );
  }

  const isStudent = user.role === 'student';
  const tabs = TABS.filter(t => t.roles.includes(user.role));
  const home = user.role === 'admin' ? '/admin' : user.role === 'professor' ? '/professor' : '/';
  const active = tabs.find(t => t.id !== '/' && location.pathname.startsWith(t.id))?.id ?? (location.pathname === '/' ? home : '');

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-lg border-b border-subtle bg-canvas/90 px-xl py-md backdrop-blur">
        <span className="font-serif text-xl">ComeUnity</span>
        <AnimatedTabs items={tabs} value={active} onChange={(id: string) => navigate(id)} ariaLabel="Sections" />
        {isStudent && <DayControl refreshKey={refreshKey} onAdvance={refresh} />}
        {account}
      </header>
      <main className="mx-auto max-w-content px-xl py-xl">
        {user.role === 'professor' ? (
          <Routes>
            <Route path="/professor" element={<ProfessorPage />} />
            <Route path="*" element={<Navigate to="/professor" replace />} />
          </Routes>
        ) : user.role === 'admin' ? (
          <Routes key={refreshKey}>
            <Route path="/admin" element={<AdminPage onReset={refresh} />} />
            <Route path="/lake" element={<LakePage />} />
            <Route path="/batch" element={<BatchPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        ) : (
          <Routes key={refreshKey}>
            <Route path="/" element={<HomePage />} />
            <Route path="/preferences" element={<OnboardingPage />} />
            <Route path="/ask" element={<AskPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/sprint" element={<SprintPage />} />
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/arena" element={<ArenaPage />} />
            <Route path="/games" element={<BrainGames />} />
            <Route path="/games/:gameId" element={<BrainGames />} />
            <Route path="/progress" element={<ProgressTracker />} />
            <Route path="/graph" element={<GraphPage />} />
            <Route path="/batch" element={<BatchPage />} />
            {/* /admin and /lake land here too: a student has neither screen. */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/welcome" element={<Landing />} />
            <Route path="/*" element={<Shell />} />
          </Routes>
        </BrowserRouter>
        {/* The one toaster for the whole app. Pages call toast() and never mount their own. */}
        <Toaster theme="dark" position="bottom-right" toastOptions={{ style: { fontFamily: 'inherit' } }} />
      </AuthProvider>
    </AppProvider>
  );
}
