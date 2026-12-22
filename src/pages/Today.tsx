// "Today" on the Overview: the one thing worth doing next, picked from the board and the numbers,
// and a short list of what comes after it.
import type { ReactNode } from 'react';
import { AskClaude } from '../components';
import type { Account, Idea, Pillar, Post } from '../data/types';
import { daysAgo, fmtDate } from '../lib';
import { platformInfo } from '../platforms';
import { openInFocus } from './Focus';
import { postedOf, targetsOf } from './Pipeline';

interface Step {
  key: string;
  /** Small label above the headline, such as the pillar or "Planned for today". */
  kicker: string;
  title: string;
  why: string;
  color?: string;
  action: ReactNode;
}

const STAGE_NEXT: Partial<Record<Idea['status'], string>> = {
  edited: 'The cut is ready. Post it.',
  filmed: 'The footage is in. Next is the edit.',
  scripted: 'The script is written. Next is the voiceover.',
};

const STAGE_RANK: Record<Idea['status'], number> = { inbox: 0, idea: 1, scripted: 2, filmed: 3, edited: 4, posted: 5 };

function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const names = (list: string[]) =>
  list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;

export function Today(props: {
  ideas: Idea[];
  pillars: Pillar[];
  posts: Post[];
  accounts: Account[];
  lastSync?: string;
  canAsk: boolean;
}) {
  const { ideas, pillars, posts, accounts, lastSync, canAsk } = props;
  const today = localDay();
  const pillarOf = (id?: string) => pillars.find((pillar) => pillar.id === id);
  const focus = (idea: Idea, label: string) => (
    <button type="button" className="primary" onClick={() => openInFocus(idea.id)}>
      {label}
    </button>
  );
  const used = new Set<string>();
  const steps: Step[] = [];

  // 1. Something the user put a date on, due today or overdue.
  const due = ideas
    .filter((idea) => idea.status !== 'posted' && idea.plannedFor && idea.plannedFor <= today)
    .sort((a, b) => a.plannedFor!.localeCompare(b.plannedFor!));
  for (const idea of due.slice(0, 2)) {
    used.add(idea.id);
    steps.push({
      key: `due-${idea.id}`,
      kicker: idea.plannedFor === today ? 'Planned for today' : `Was planned for ${fmtDate(idea.plannedFor!)}`,
      title: idea.title,
      why: STAGE_NEXT[idea.status] ?? 'It is still an idea. Start with the hook.',
      color: pillarOf(idea.pillarId)?.color,
      action: focus(idea, 'Open in Focus'),
    });
  }

  // 2. The piece closest to being finished.
  const started = ideas
    .filter((idea) => !used.has(idea.id) && idea.status !== 'posted' && idea.status !== 'inbox')
    .filter((idea) => idea.focusStep || STAGE_RANK[idea.status] >= STAGE_RANK.scripted)
    .sort((a, b) => STAGE_RANK[b.status] - STAGE_RANK[a.status]);
  if (started[0]) {
    const idea = started[0];
    used.add(idea.id);
    steps.push({
      key: `started-${idea.id}`,
      kicker: 'Already started',
      title: idea.title,
      why: STAGE_NEXT[idea.status] ?? 'You started this one in Focus. Pick it up where you left off.',
      color: pillarOf(idea.pillarId)?.color,
      action: focus(idea, 'Continue in Focus'),
    });
  }

  // 3. The pillar furthest behind its weekly target. Cross-posts would count twice, so take the busiest account.
  const behind = pillars
    .map((pillar) => {
      const perAccount = new Map<string, number>();
      for (const post of posts) {
        if (post.pillarId === pillar.id && daysAgo(post.publishedAt) <= 7) {
          perAccount.set(post.accountId, (perAccount.get(post.accountId) ?? 0) + 1);
        }
      }
      const posted = Math.max(0, ...perAccount.values());
      const ready = ideas
        .filter((idea) => idea.pillarId === pillar.id && idea.status === 'idea' && !used.has(idea.id))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { pillar, posted, gap: pillar.targetPerWeek - posted, ready };
    })
    .filter((row) => row.gap > 0)
    .sort((a, b) => b.gap - a.gap);
  for (const row of behind.slice(0, 2)) {
    const count = `${row.posted} of ${row.pillar.targetPerWeek} posted in the last 7 days`;
    const idea = row.ready[0];
    if (idea) used.add(idea.id);
    steps.push({
      key: `pillar-${row.pillar.id}`,
      kicker: `${row.pillar.name} is behind`,
      title: idea ? idea.title : `Nothing ready for ${row.pillar.name}`,
      why: idea
        ? `${count}. ${row.ready.length} ${row.ready.length === 1 ? 'idea is' : 'ideas are'} ready; this is the oldest.`
        : `${count}, and no idea is waiting for this pillar.`,
      color: row.pillar.color,
      action: idea ? focus(idea, 'Start in Focus') : <a href="#inspire">Find an idea in Inspire</a>,
    });
  }

  // 4. A recent piece that has not gone out everywhere it should.
  const cross = ideas
    .filter((idea) => idea.status === 'posted' && !used.has(idea.id))
    .map((idea) => {
      const done = postedOf(idea, posts, accounts);
      return { idea, missing: done.length > 0 ? targetsOf(idea, pillars).filter((platform) => !done.includes(platform)) : [] };
    })
    .filter((row) => row.missing.length > 0)
    .sort((a, b) => b.idea.createdAt.localeCompare(a.idea.createdAt))[0];
  if (cross) {
    steps.push({
      key: `cross-${cross.idea.id}`,
      kicker: 'Cross-post',
      title: cross.idea.title,
      why: `Posted, but not yet on ${names(cross.missing.map((platform) => platformInfo(platform).label))}.`,
      color: pillarOf(cross.idea.pillarId)?.color,
      action: focus(cross.idea, 'Open in Focus'),
    });
  }

  // 5. Housekeeping that Claude does.
  const inbox = ideas.filter((idea) => idea.status === 'inbox').length;
  if (inbox > 0) {
    steps.push({
      key: 'inbox',
      kicker: 'Inbox',
      title: `${inbox} ${inbox === 1 ? 'thought' : 'thoughts'} to sort`,
      why: 'Claude gives each one a pillar and a hook, and moves it onto the board.',
      action: canAsk ? <AskClaude prompt="Process my creator dashboard inbox">Sort with Claude</AskClaude> : <a href="#ideas">Open the board</a>,
    });
  }
  if (lastSync && lastSync < today) {
    steps.push({
      key: 'sync',
      kicker: 'Numbers',
      title: `Your numbers are from ${fmtDate(lastSync)}`,
      why: 'A sync brings in new posts and today’s follower counts.',
      action: canAsk ? <AskClaude prompt="Sync my creator dashboard">Sync now</AskClaude> : null,
    });
  }
  const test = ideas.find((idea) => idea.trial && idea.status === 'posted' && !idea.trialResult);
  if (test) {
    steps.push({
      key: `test-${test.id}`,
      kicker: 'Test running',
      title: test.title,
      why: 'Decide whether to promote it or drop it once it has a few days of views.',
      color: pillarOf(test.pillarId)?.color,
      action: <a href="#ideas">Open the board</a>,
    });
  }

  const [first, ...rest] = steps;
  if (!first) {
    return (
      <section className="today" aria-label="Today">
        <p className="today-kicker">Today</p>
        <h2>You are on target this week</h2>
        <p className="muted">Nothing is due, nothing is half-finished and every pillar has its posts.</p>
        <p className="today-act">
          <a href="#inspire">Look for the next idea in Inspire</a>
        </p>
      </section>
    );
  }

  return (
    <section className="today" aria-label="Today" style={{ '--chip': first.color } as React.CSSProperties}>
      <p className="today-kicker">Today · {first.kicker}</p>
      <h2>{first.title}</h2>
      <p className="muted">{first.why}</p>
      <p className="today-act">{first.action}</p>
      {rest.length > 0 && (
        <>
          <p className="today-after">After that</p>
          <ul>
            {rest.slice(0, 4).map((step) => (
              <li key={step.key} style={{ '--chip': step.color } as React.CSSProperties}>
                <span className="today-dot" aria-hidden="true" />
                <div className="grow">
                  <p className="today-row-title">
                    <span className="muted">{step.kicker}:</span> {step.title}
                  </p>
                  <p className="muted small">{step.why}</p>
                </div>
                <span className="today-row-act">{step.action}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
