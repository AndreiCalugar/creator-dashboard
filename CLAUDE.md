# Creator Dashboard

A local-first dashboard for content creators. The React app only displays and edits JSON
files; Claude is what fetches analytics and researches ideas, through the skills in
`.claude/skills/`.

## Data rules

- The user's data is in `data/` (git-ignored). **Never commit it, never copy it elsewhere.**
- `data.example/` is fake sample data shown until `data/` exists. Do not put real data there.
- Five files, each a JSON array: `accounts`, `snapshots`, `posts`, `pillars`, `ideas`
  (the idea board, including tests such as trial reels). Record shapes are in `src/data/types.ts`; keep that file and the skills in step.
- Profile pictures are files in `data/avatars/`, served at `/api/avatars/<file>`.
- Never invent a metric. Unknown values are `null`.
- No passwords, API keys or tokens anywhere in this project.

## Code

- Vite + React + TypeScript, no other runtime dependencies.
- `vite.config.ts` contains the whole backend: `GET`/`PUT /api/data/<collection>` and a file
  watcher that refreshes open dashboards when a data file changes.
- `src/data/store.ts` is the only module that talks to storage.
- Buttons that need Claude go through `AskClaude` in `src/components.tsx`, which adds a record
  to `data/requests.json` (see `src/queue.tsx`). The `run-queue` skill works through them.
- Files of one piece live in `data/projects/<idea id>/{voiceover,footage,exports,work}/`, served by
  `/api/files` (`src/files.ts`). `data/editing.md`, if the user has one, describes their own editing setup.
- Check changes with `npm run typecheck`.

## Skills

- `setup`: first run in four steps (accounts, posts, pillars, ideas); resumable
- `run-queue`: work through the requests queued from dashboard buttons
- `connect-account`: add one more account, with its profile picture
- `sync`: refresh analytics (vidIQ first, Chrome as fallback, manual last)
- `process-inbox`: sort the idea board's Inbox column, and draft scripts on cards
- `scan-video`: break down a card's reference video from its frames
- `research-ideas`: find outlier posts and save them as ideas
- `focus`: Claude's part of a piece made in Focus mode: hooks, script, the edit from voiceover and footage, refining
- `inspire`: check the watchlist for outliers and extract reusable formats (the Inspire page)
