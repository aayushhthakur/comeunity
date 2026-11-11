import { useState } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { Home, UserRound, Library, Rss, Database, ShieldCheck, Columns, Swords, Gamepad2, BarChart3, Network, Users } from 'lucide-react';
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
import GraphPage from './pages/Graph';
import BatchPage from './pages/Batch';
import DayControl from './components/DayControl';
import Landing from './pages/Landing';

// Brain games and Progress are still the ported StratEdge pages on stub data. Every other screen is wired to the API.
const TABS = [
  { id: '/', label: 'Home', icon: Home },
  { id: '/onboarding', label: 'Onboarding', icon: UserRound },
  { id: '/feed', label: 'Feed', icon: Rss },
  { id: '/library', label: 'Library', icon: Library },
  { id: '/sprint', label: 'Sprint board', icon: Columns },
  { id: '/arena', label: 'Arena', icon: Swords },
  { id: '/lake', label: 'Lake', icon: Database },
  { id: '/admin', label: 'Admin', icon: ShieldCheck },
  { id: '/games', label: 'Brain games', icon: Gamepad2 },
  { id: '/progress', label: 'Progress', icon: BarChart3 },
  { id: '/graph', label: 'Graph', icon: Network },
  { id: '/batch', label: 'Batch', icon: Users },
];

function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  // Bumped when the demo clock or the demo data changes, so the open screen loads again.
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey(k => k + 1);
  const active = TABS.find(t => t.id !== '/' && location.pathname.startsWith(t.id))?.id ?? '/';

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-lg border-b border-subtle bg-canvas/90 px-xl py-md backdrop-blur">
        <span className="font-serif text-xl">ComeUnity</span>
                <AnimatedTabs items={TABS} value={active} onChange={(id: string) => navigate(id)} ariaLabel="Sections" />
        <DayControl refreshKey={refreshKey} onAdvance={refresh} />
      </header>
      <main className="mx-auto max-w-content px-xl py-xl">
        <Routes key={refreshKey}>
          <Route path="/" element={<HomePage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/lake" element={<LakePage />} />
          <Route path="/admin" element={<AdminPage onReset={refresh} />} />
          <Route path="/sprint" element={<SprintPage />} />
          <Route path="/feed" element={<FeedPage />} />
          <Route path="/arena" element={<ArenaPage />} />
          <Route path="/games" element={<BrainGames />} />
          <Route path="/games/:gameId" element={<BrainGames />} />
          <Route path="/progress" element={<ProgressTracker />} />
          <Route path="/graph" element={<GraphPage />} />
          <Route path="/batch" element={<BatchPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/welcome" element={<Landing />} />
          <Route path="/*" element={<Shell />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
