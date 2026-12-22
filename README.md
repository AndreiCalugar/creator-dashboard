# Creator Dashboard

A content dashboard that runs on your own computer and is kept up to date by Claude.

- **Overview**: every connected account with its followers, plus the platforms you can still
  connect (Instagram, TikTok, YouTube, Threads, X, Facebook, LinkedIn, Substack, Bluesky)
- **This week**: what went out this week on every platform, with a details panel per post
- **Best posts**: posts ranked by views against their account's median, per pillar
- **Focus**: one piece at a time, away from the numbers. Pick a platform and a kind of piece,
  then go step by step: idea, script, voiceover, footage, the edit (Claude cuts it from your
  voiceover and clips), refine, publish, and only then decide where to cross-post
- **Inspire**: a watchlist of creators you learn from, the few posts that beat their usual,
  and reusable formats (a hook with a blank plus the beats) that turn into ideas in one step
- **Idea board**: dump thoughts and saved links into an inbox, then move each card from idea to
  posted. The hook and script are written on the card, each card has its platforms, and a
  card can be marked as a test (for example a trial reel)
- **Pillars**: what you post about, your weekly target, and the ideas waiting under each

There is no account to create and no server. Your data is a folder of JSON files that never
leaves your machine.

## Requirements

- [Node.js](https://nodejs.org) 20.19 or newer
- [Claude Code](https://claude.com/claude-code) (terminal or desktop app)
- For automatic analytics, at least one of:
  - the vidIQ connector in Claude, with your social accounts connected
  - the Claude in Chrome extension, logged in to the platforms you want to monitor

Without either you can still use the dashboard and enter numbers by hand.

## Start

```bash
git clone <this repo> creator-dashboard
cd creator-dashboard
npm install
npm run dev
```

Open the address it prints. You will see example data. To use your own, open the folder in
Claude and say:

```
Set up my creator dashboard
```

The Overview page then shows a four-step list that ticks itself off as Claude works:

1. **Connect your accounts.** You say which ones; you sign in yourself where needed.
2. **Bring in your posts.** A first sync of recent posts and follower counts.
3. **Choose your pillars.** Claude proposes three to five from what you already post, and
   you edit or accept them.
4. **Fill the idea board.** Claude drafts ideas per pillar from your own best posts.

You can stop after any step and pick it up later; each step has a button that copies the
line to paste into Claude.

## Day to day

| Ask Claude | What happens |
|---|---|
| `/sync` | Pulls fresh numbers for every account and updates the This week and Best posts pages |
| "connect my LinkedIn account" | Adds the account, its profile picture and a first snapshot |
| `/process-inbox` | Sorts the inbox: reads each saved link, picks a pillar, suggests a hook |
| `/scan-video` | Breaks down a card's reference video from its frames (needs `yt-dlp` and `ffmpeg`) |
| `/research-ideas` | Finds posts that outperformed in your niche and saves them as ideas |
| "check my watchlist" | Reads the creators on your Inspire watchlist and keeps their outliers, at most 10 per check |
| "find formats in my best posts" | Extracts reusable formats from what already worked for you |
| "add an idea about X to the tutorials pillar" | Claude edits `data/ideas.json` directly |

Buttons in the dashboard such as **Sync now**, **Connect** or **Suggest ideas** cannot reach
Claude by themselves. Each one adds a request to the **For Claude** list in the top bar and
copies one line, `Run my creator dashboard queue`. Click as many as you like, paste that
line into Claude once, and it works through the list and ticks each request off.

The dashboard refreshes on its own when Claude changes a file. You can also add and move
ideas and pillars in the dashboard itself.

## Where your data lives

| Folder | What it is | In git? |
|---|---|---|
| `data/` | Your accounts, posts, ideas and pillars | **No**, ignored |
| `data.example/` | Fake sample data shown before setup | Yes |

Updating the dashboard with `git pull` does not touch `data/`. To back it up or use it on a
second computer, copy the folder yourself, or keep it in a private cloud folder and start the
dashboard with `CREATOR_DATA_DIR=/path/to/that/folder npm run dev`.

No passwords or API keys are stored. Claude reads your numbers through connectors you have
already signed in to.

## How it works

The app is Vite + React + TypeScript. `vite.config.ts` adds a small local API that reads and
writes the files in `data/`, and `src/data/store.ts` is the only code that calls it. The
record shapes are in `src/data/types.ts`. The Claude skills are in `.claude/skills/`.

## Auto-run

By default a button adds a request and you paste one line into Claude. Switch on **Auto-run**
in the "For Claude" list and the dashboard starts Claude Code in the background by itself for
the requests it can do alone: suggesting hooks, drafting or tightening a script, editing and
refining a piece, finding formats and sorting the inbox.

- It needs [Claude Code](https://claude.com/claude-code) installed and signed in on this
  computer (`claude auth login`). Runs use that sign-in's usage.
- A background run has no chat, so it cannot ask you anything, and it has none of the chat's
  connectors (vidIQ, Chrome). Sync, connecting accounts, setup and watchlist checks still
  need the pasted line. So does anything a run could not finish; the list says why.
- It may read and edit files in this folder and run `ffmpeg` and `ffprobe`. Nothing else is
  allowed, and nothing is asked. To let it use more (your own editing scripts, for example),
  add them under `permissions.allow` in `.claude/settings.local.json`.
- **Sync and watchlist checks by themselves:** they need vidIQ. List the vidIQ tools a
  background run may use in `data/settings.json` under `"autoRunAllow"`, by their full names
  (they start with `mcp__` and contain `vidiq_`; ask Claude Code "what are the full names of
  your vidIQ tools?"). Allow only the ones that read numbers, such as the `…_my_account_analytics`
  and `…_my_post_analytics` tools, never ones that post, reply or generate. Accounts read
  through Chrome are skipped in a background run.
- **It only runs on a Claude subscription sign-in.** If Claude Code is signed in another way
  (an API key or a Console account), every run would be billed per use, so auto-run refuses to
  start and says so. Set `"autoRunPayPerUse": true` in `data/settings.json` if that is what
  you want.
- **What each run used** is shown in the "For Claude" list and kept in `data/runs.json`: how
  long it took, steps, tokens and what it would have cost at list prices.
- Each run's output is appended to `data/autorun.log`.

## License

MIT. See [LICENSE](LICENSE).
