import { Fragment, useEffect, useState } from 'react';
import { AskClaude } from './components';
import { useCollection } from './data/store';
import type { Account } from './data/types';
import { Best } from './pages/Best';
import { Focus } from './pages/Focus';
import { Inspire } from './pages/Inspire';
import { Overview } from './pages/Overview';
import { Pillars } from './pages/Pillars';
import { Pipeline } from './pages/Pipeline';
import { Week } from './pages/Week';
import { QueueButton, QueueProvider } from './queue';

// Ordered as the loop runs: decide what to make, then see how it did.
const TABS = [
  { id: 'overview', label: 'Overview', page: Overview, group: null },
  { id: 'pillars', label: 'Pillars', page: Pillars, group: 'Plan' },
  { id: 'inspire', label: 'Inspire', page: Inspire, group: 'Plan' },
  { id: 'ideas', label: 'Idea board', page: Pipeline, group: 'Plan' },
  { id: 'week', label: 'This week', page: Week, group: 'Track' },
  { id: 'best', label: 'Best posts', page: Best, group: 'Track' },
] as const;

function tabFromHash(): string {
  const id = window.location.hash.slice(1);
  return id === 'focus' || TABS.some((tab) => tab.id === id) ? id : TABS[0].id;
}

export function App() {
  const [active, setActive] = useState(tabFromHash);
  const { mode, loading } = useCollection<Account>('accounts');

  useEffect(() => {
    const onHash = () => setActive(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Focus takes the whole screen: one piece of content, no tabs, no numbers.
  if (active === 'focus') {
    return (
      <QueueProvider>
        <Focus />
      </QueueProvider>
    );
  }

  const Page = TABS.find((tab) => tab.id === active)!.page;

  return (
    <QueueProvider>
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          Creator Dashboard
        </div>
        <nav aria-label="Pages">
          {TABS.map((tab, index) => (
            <Fragment key={tab.id}>
              {tab.group && tab.group !== TABS[index - 1].group && <span className="nav-group">{tab.group}</span>}
              <a href={`#${tab.id}`} aria-current={tab.id === active ? 'page' : undefined}>
                {tab.label}
              </a>
              {tab.id === 'overview' && (
                <a href="#focus" className="nav-focus">
                  Focus
                </a>
              )}
            </Fragment>
          ))}
        </nav>
        <QueueButton />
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
    </QueueProvider>
  );
}
