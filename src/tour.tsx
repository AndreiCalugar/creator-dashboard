// The platform tour: a spotlight that walks the top bar, one stop per page, and says what each
// part is for. It starts by itself the first time the dashboard is opened and can be replayed
// from the Tour button. Stops are found by their data-tour attribute.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { t } from './i18n';

const SEEN = 'creator-dashboard:tour-seen';

interface Stop {
  /** data-tour value of the element to point at; none for a centred card. */
  target?: string;
  title: string;
  body: string;
}

const STOPS: Stop[] = [
  {
    title: 'A one-minute tour',
    body: 'Creator Dashboard is your workspace for making content with Claude. Here is what each part is for.',
  },
  {
    target: 'overview',
    title: 'Overview: start here',
    body: 'Connect your accounts first. After that, this page shows your audience, what to do today and your best post of the week.',
  },
  {
    target: 'focus',
    title: 'Focus: the most important one',
    body: 'One piece of content at a time: idea, hook, script, voiceover, footage, edit. Claude helps at every step and makes the cut.',
  },
  {
    target: 'pillars',
    title: 'Pillars: what you post about',
    body: 'The themes of your content, each with a weekly target and the platforms it goes to.',
  },
  {
    target: 'inspire',
    title: 'Inspire: where ideas come from',
    body: 'Watch creators you learn from, paste a video for Claude to break down, and reuse the formats that worked.',
  },
  {
    target: 'ideas',
    title: 'Idea board: everything you might make',
    body: 'Dump thoughts and links here, then move each idea along until it is posted.',
  },
  {
    target: 'week',
    title: 'This week: how it went',
    body: 'Every post of the week on every platform, each compared with your usual views.',
  },
  {
    target: 'best',
    title: 'Best posts: what to make more of',
    body: 'Your top posts by how far they beat your usual views, by pillar and by platform.',
  },
  {
    target: 'queue',
    title: 'For Claude: how the buttons work',
    body: 'A button that needs Claude adds a request here. Paste one line into Claude to run them all, or turn on auto-run and skip the paste.',
  },
  {
    target: 'tools',
    title: 'Language and tour',
    body: 'Switch between English and Romanian here, and replay this tour whenever you like.',
  },
];

export const tourSeen = () => localStorage.getItem(SEEN) === '1';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function Tour({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const stop = STOPS[index];
  const last = index === STOPS.length - 1;

  const close = useCallback(() => {
    localStorage.setItem(SEEN, '1');
    onClose();
  }, [onClose]);

  const measure = useCallback(() => {
    const element = stop.target ? document.querySelector<HTMLElement>(`[data-tour="${stop.target}"]`) : null;
    if (!element) return setBox(null);
    const rect = element.getBoundingClientRect();
    setBox({ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 });
  }, [stop.target]);

  useLayoutEffect(() => {
    const element = stop.target ? document.querySelector<HTMLElement>(`[data-tour="${stop.target}"]`) : null;
    // The page tabs scroll sideways on a narrow screen, so bring the stop into view first.
    element?.scrollIntoView({ block: 'nearest', inline: 'center' });
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure, stop.target]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, STOPS.length - 1));
      if (event.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // The card sits under its stop, or above it when there is no room, and never leaves the screen.
  const cardWidth = Math.min(380, window.innerWidth - 24);
  const below = box ? box.top + box.height + 12 : 0;
  const card: React.CSSProperties = box
    ? {
        width: cardWidth,
        left: Math.max(12, Math.min(box.left + box.width / 2 - cardWidth / 2, window.innerWidth - cardWidth - 12)),
        ...(below + 230 < window.innerHeight ? { top: below } : { bottom: window.innerHeight - box.top + 12 }),
      }
    : { width: cardWidth, left: (window.innerWidth - cardWidth) / 2, top: '28vh' };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={t('Platform tour')}>
      {box ? <div className="tour-spot" style={box} /> : <div className="tour-dim" />}
      <div className="tour-card" style={card}>
        <p className="tour-count">
          {index + 1} / {STOPS.length}
        </p>
        <h2>{t(stop.title)}</h2>
        <p>{t(stop.body)}</p>
        <div className="tour-actions">
          {!last && (
            <button type="button" className="link" onClick={close}>
              {t('Skip the tour')}
            </button>
          )}
          <span className="grow" />
          {index > 0 && (
            <button type="button" onClick={() => setIndex(index - 1)}>
              {t('Back')}
            </button>
          )}
          <button type="button" className="primary" autoFocus onClick={() => (last ? close() : setIndex(index + 1))}>
            {last ? t('Done') : index === 0 ? t('Show me') : t('Next')}
          </button>
        </div>
      </div>
    </div>
  );
}
