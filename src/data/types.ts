// The shape of every file in data/ (and data.example/).
// Each file is a JSON array of one of these records.

export type CollectionName = 'accounts' | 'snapshots' | 'posts' | 'pillars' | 'ideas' | 'requests';

export type Platform =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'threads'
  | 'x'
  | 'facebook'
  | 'linkedin'
  | 'substack'
  | 'bluesky'
  | 'other';

/** Where a number came from: the vidIQ connector, the platform's own page read in Chrome, or typed by hand. */
export type Source = 'vidiq' | 'chrome' | 'manual';

/** accounts.json — the accounts the user wants to monitor. */
export interface Account {
  id: string;
  platform: Platform;
  handle: string;
  displayName?: string;
  url?: string;
  /** File name inside data/avatars/, e.g. "ig.jpg". Saved locally because platform image links expire. */
  avatar?: string;
  /** Preferred source for this account. Sync falls back to Chrome when vidIQ can't reach it. */
  source: Source;
}

/** snapshots.json — one row per account per day it was synced. */
export interface Snapshot {
  accountId: string;
  /** YYYY-MM-DD */
  date: string;
  followers: number;
  source: Source;
}

/** A metric is null when the source did not report it. Never guess a value. */
export interface PostMetrics {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

/** posts.json — published posts and reels with their latest metrics. */
export interface Post {
  /** `${platform}:${id on the platform}` so a re-sync updates the same row. */
  id: string;
  accountId: string;
  url?: string;
  title: string;
  /** ISO date or datetime */
  publishedAt: string;
  pillarId?: string;
  /** True when it was posted as a trial reel. */
  trial?: boolean;
  metrics: PostMetrics;
  /** File name inside data/thumbs/. Saved locally because platform image links expire. */
  thumbnail?: string;
  /** Same value on every cross-post of one piece of content, so they can be shown as one video. */
  contentId?: string;
  /** Views on each day it was synced, oldest first. One entry per day. */
  history?: { date: string; views: number | null }[];
  /** ISO datetime of the last sync that touched this post. */
  syncedAt: string;
  source: Source;
}

/** pillars.json — the content pillars. */
export interface Pillar {
  id: string;
  name: string;
  description?: string;
  /** Hex color used for chips. */
  color: string;
  targetPerWeek: number;
  /** Where this pillar's content normally goes. A new idea in the pillar inherits these. */
  platforms?: Platform[];
}

/** `inbox` is the dump: raw thoughts and saved links nobody has sorted yet. */
export const IDEA_STATUSES = ['inbox', 'idea', 'scripted', 'filmed', 'edited', 'posted'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

/** ideas.json — the board: every piece of content from a raw thought to a published post. */
export interface Idea {
  id: string;
  title: string;
  hook?: string;
  /** The words to say, written on the card. Plain text. */
  script?: string;
  notes?: string;
  pillarId?: string;
  status: IdeaStatus;
  /** 'research' = found by Claude or the user on someone else's account. */
  origin: 'own' | 'research';
  referenceUrl?: string;
  /** Where this piece should go. Left out, it follows its pillar's platforms. */
  platforms?: Platform[];
  /** Platforms it has gone out on, ticked by hand or by sync. */
  postedOn?: Platform[];
  /** Ids in posts.json of the published versions, set by sync, so the card can show results. */
  postIds?: string[];
  /** YYYY-MM-DD the user plans to post it. Shown on the This week strip. */
  plannedFor?: string;
  /** True when it is a test (for example an Instagram trial reel) rather than a normal post. */
  trial?: boolean;
  /** What the test tries, e.g. "question hook" vs "result first". */
  variant?: string;
  /** How the test ended. Left out while it is still running. */
  trialResult?: 'promoted' | 'dropped';
  verdict?: string;
  /** ISO datetime */
  createdAt: string;
}

/** Something the user asked Claude to do from a dashboard button. Worked through by the run-queue skill. */
export interface ClaudeRequest {
  id: string;
  /** What to do, in the user's words, e.g. "Sync my creator dashboard". */
  prompt: string;
  status: 'pending' | 'done' | 'failed';
  /** ISO datetime the button was clicked. */
  createdAt: string;
  /** ISO datetime Claude finished or gave up. */
  doneAt?: string;
  /** One line from Claude: what was done, or why it could not be. */
  result?: string;
}
