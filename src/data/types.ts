// The shape of every file in data/ (and data.example/).
// Each file is a JSON array of one of these records.

export type CollectionName =
  | 'accounts'
  | 'snapshots'
  | 'posts'
  | 'pillars'
  | 'ideas'
  | 'requests'
  | 'creators'
  | 'inspirations'
  | 'formats';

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
/** reel = short vertical video, video = long video, text = a written post or article. */
export type ContentKind = 'reel' | 'carousel' | 'text' | 'video';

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
  /** Id in formats.json of the format this idea reuses. */
  formatId?: string;
  /** What kind of piece it is. Decides which steps Focus shows. */
  kind?: ContentKind;
  /** The platform it is made for first. The others are decided after it is posted. */
  mainPlatform?: Platform;
  /** The Focus step the user was on, so Focus reopens there. */
  focusStep?: string;
  /** Hooks Claude suggested, for the user to pick from in Focus. */
  hookOptions?: string[];
  /** The direction the user gave for the script. Cleared by Claude once the script is rewritten. */
  scriptBrief?: string;
  /** The script as it was before Claude last changed it, so the user can go back. */
  scriptPrev?: string;
  /**
   * The voiceover cleanup Claude proposed: the recording split into parts, each kept or cut.
   * `from` and `to` are word numbers in data/projects/<id>/work/voiceover-words.json.
   */
  voiceClean?: {
    /** The voiceover file it was made for. */
    source: string;
    segments: { from: number; to: number; keep: boolean; reason?: string }[];
    /** Claude's summary: what it cut, and any line that needs recording again. */
    note?: string;
    /** The cleaned file in voiceover/, once it has been made from these segments. */
    file?: string;
    at: string;
  };
  /** Where the footage is when it is not on this computer yet, and which clips to bring. */
  footageSource?: string;
  /** What Claude saw in each clip of footage/, so the edit and the user know what is there. */
  footageLog?: { file: string; seconds?: number; shows: string }[];
  /** Notes Claude left on this piece and messages the user sent it from Focus, oldest first. */
  thread?: { from: 'you' | 'claude'; step?: string; text: string; at: string }[];
  /** What the user wants changed in the next cut. Cleared by Claude once a new cut is rendered. */
  refine?: string;
  /** Cuts Claude rendered into data/projects/<id>/exports/, oldest first. */
  cuts?: { file: string; note?: string; at: string }[];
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
  /** Auto-run could not do it (it needs an answer, a connector or a tool it may not use). It waits for the pasted line. */
  needsChat?: boolean;
}

/** creators.json — other people's accounts the user watches for inspiration. Not the user's own accounts. */
export interface Creator {
  id: string;
  platform: Platform;
  handle: string;
  displayName?: string;
  url?: string;
  /** File name inside data/avatars/. */
  avatar?: string;
  /** The pillar this creator is a reference for. */
  pillarId?: string;
  /** ISO datetime */
  addedAt: string;
  /** ISO datetime of the last watchlist check that read this creator. */
  lastCheckedAt?: string;
  /** Median views of their recent posts at the last check. Outliers are measured against it. */
  medianViews?: number | null;
}

/** inspirations.json — posts from the watchlist that did far better than that creator's usual. */
export interface Inspiration {
  /** `${platform}:${id on the platform}` */
  id: string;
  creatorId: string;
  url: string;
  /** Caption or title, shortened. */
  title: string;
  /** The opening line or on-screen text that stops the scroll. */
  hook?: string;
  /** One or two sentences from Claude on why it worked. A reading, not a fact. */
  why?: string;
  formatId?: string;
  pillarId?: string;
  views: number | null;
  /** Views divided by the creator's median views. */
  ratio: number | null;
  /** ISO date or datetime */
  publishedAt: string;
  /** File name inside data/thumbs/. */
  thumbnail?: string;
  /** ISO datetime the watchlist check found it. */
  foundAt: string;
  status: 'new' | 'saved' | 'dismissed';
  /** Id in ideas.json once it was added to the board. */
  ideaId?: string;
  /** What Claude saw when it looked at the video itself, frame by frame. */
  scan?: VideoScan;
  /** True for a link the user pasted to be scanned; it has no watched creator and no ratio. */
  pasted?: boolean;
  /** Who posted it, for a pasted link: the handle as the platform shows it. */
  by?: string;
}

/** A breakdown made by the scan-video skill from the frames of a video. */
export interface VideoScan {
  /** ISO datetime */
  at: string;
  /** The first three seconds: what is on screen and what the text says. */
  hook: string;
  /** The beats in order, each with a rough timestamp. */
  structure: string[];
  /** Shot length, text style, b-roll, anything repeated. */
  editing: string;
  /** What to borrow, and what to do differently. */
  borrow: string;
  /** Where the spoken words came from; "none" means only the pictures were analysed. */
  words: 'captions' | 'transcript' | 'none';
  /** How it was watched: by vidIQ (costs credits, hears the sound) or from frames on this computer. */
  by?: 'vidiq' | 'frames';
}

/** formats.json — reusable patterns: a kind of hook plus a structure. An idea is a format plus a topic. */
export interface Format {
  id: string;
  name: string;
  /** The hook as a pattern with a blank, e.g. "I tried ___ for 30 days". */
  hook: string;
  /** The beats in order, one short line each. */
  structure: string[];
  why?: string;
  /** 'own' = found in the user's posts, 'watchlist' = found in watched creators' posts. */
  source: 'own' | 'watchlist';
  /** Posts it was seen in. */
  examples: { title: string; url?: string; ratio?: number | null }[];
  pillarIds?: string[];
  /** ISO datetime */
  createdAt: string;
}
