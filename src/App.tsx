import { useEffect, useState } from 'react';
import { AskClaude } from './components';
import { useCollection } from './data/store';
import type { Account } from './data/types';
import { Best } from './pages/Best';
import { Overview } from './pages/Overview';
import { Pillars } from './pages/Pillars';
import { Pipeline } from './pages/Pipeline';
import { Week } from './pages/Week';

const TABS = [
  { id: 'overview', label: 'Overview', page: Overview },
  { id: 'week', label: 'This week', page: Week },
  { id: 'best', label: 'Best posts', page: Best },
  { id: 'ideas', label: 'Idea board', page: Pipeline },
  { id: 'pillars', label: 'Pillars', page: Pillars },
] as const;

function tabFromHash(): string {
  const id = window.location.hash.slice(1);
  return TABS.some((tab) => tab.id === id) ? id : TABS[0].id;
}

export function App() {
  const [active, setActive] = useState(tabFromHash);
  const { mode, loading } = useCollection<Account>('accounts');

  useEffect(() => {
    const onHash = () => setActive(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const Page = TABS.find((tab) => tab.id === active)!.page;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          Creator Dashboard
        </div>
        <nav aria-label="Pages">
          {TABS.map((tab) => (
            <a key={tab.id} href={`#${tab.id}`} aria-current={tab.id === active ? 'page' : undefined}>
              {tab.label}
            </a>
          ))}
        </nav>
      </header>

      {!loading && mode === 'example' && (
        <div className="banner">
          <p>
            <strong>You are looking at example data.</strong> To use your own, open this folder in Claude and
            paste the line this button copies. Claude connects your accounts, proposes your pillars and fills
            the idea board.
          </p>
          <AskClaude prompt="Set up my creator dashboard">Set up with Claude</AskClaude>
        </div>
      )}

      <main>
        <Page />
      </main>
    </div>
  );
}
