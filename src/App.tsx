import { useEffect, useState } from 'react';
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
        <p className="banner">
          This is example data, so it is read-only. Open this folder in Claude and run <code>/setup</code> to
          connect your own accounts.
        </p>
      )}

      <main>
        <Page />
      </main>
    </div>
  );
}
