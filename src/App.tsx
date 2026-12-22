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
import { setLang, t, useLang } from './i18n';
import { QueueButton, QueueProvider } from './queue';
import { Tour, tourSeen } from './tour';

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
  // Reading the language here redraws every page when it changes.
  const lang = useLang();
  // The tour opens by itself the first time, on any page but Focus.
  const [tour, setTour] = useState(() => !tourSeen() && tabFromHash() !== 'focus');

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
          <span className="brand-name">Creator Dashboard</span>
        </div>
        <nav aria-label={t('Pages')}>
          {TABS.map((tab, index) => (
            <Fragment key={tab.id}>
              {tab.group && tab.group !== TABS[index - 1].group && <span className="nav-group">{t(tab.group)}</span>}
              <a href={`#${tab.id}`} data-tour={tab.id} aria-current={tab.id === active ? 'page' : undefined}>
                {t(tab.label)}
              </a>
              {tab.id === 'overview' && (
                <a href="#focus" className="nav-focus" data-tour="focus">
                  {t('Focus')}
                </a>
              )}
            </Fragment>
          ))}
        </nav>
        <div className="topbar-tools">
          <span data-tour="queue">
            <QueueButton />
          </span>
          <span className="topbar-pair" data-tour="tools">
            <span className="lang" role="group" aria-label={t('Language')}>
              <button type="button" aria-pressed={lang === 'en'} title={t('English')} onClick={() => setLang('en')}>
                EN
              </button>
              <button type="button" aria-pressed={lang === 'ro'} title={t('Romanian')} onClick={() => setLang('ro')}>
                RO
              </button>
            </span>
            <button type="button" className="tour-open" title={t('Replay the platform tour')} onClick={() => setTour(true)}>
              {t('Tour')}
            </button>
          </span>
        </div>
      </header>

      {!loading && mode === 'example' && (
        <div className="banner">
          <p>
            <strong>{t('You are looking at example data.')}</strong>{' '}
            {t(
              'To use your own, open this folder in Claude and paste the line this button copies. Claude connects your accounts, proposes your pillars and fills the idea board.',
            )}
          </p>
          <AskClaude prompt="Set up my creator dashboard">{t('Set up with Claude')}</AskClaude>
        </div>
      )}

      <main>
        <Page />
      </main>
      {tour && <Tour onClose={() => setTour(false)} />}
    </div>
    </QueueProvider>
  );
}
