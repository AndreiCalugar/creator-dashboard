---
name: setup
description: First-time setup of the creator dashboard. Use when the user has just cloned the repo, says "set up", "connect my accounts", or when data/ does not exist yet.
---

# Setup

Goal: the user ends with their own `data/` folder, their accounts and pillars saved, a first
sync done, and the dashboard open.

## Steps

1. **Install.** If `node_modules/` is missing, run `npm install`.
2. **Ask which accounts to monitor.** For each one get the platform and the handle or URL.
   Supported platforms: instagram, tiktok, youtube, threads, x, facebook, linkedin, substack,
   bluesky. Add each one the way the `connect-account` skill describes, including its
   profile picture.
3. **Check what can reach each account.**
   - If vidIQ tools are available (tool names contain `vidiq_`), list the connected social
     accounts. An account that vidIQ has connected gets `"source": "vidiq"`.
   - Every other account gets `"source": "chrome"`. Tell the user they need to be logged in
     to that platform in Chrome and have the Claude in Chrome extension.
   - With neither available, use `"source": "manual"` and say that numbers will be typed in
     or pasted by the user.
4. **Ask for content pillars.** Three to five. For each: a name, one line describing it, and
   how many posts per week they aim for. Offer to suggest pillars from their recent posts if
   they are unsure.
5. **Create the data folder.** Run `npm run init-data`, then write `data/accounts.json` and
   `data/pillars.json`. Record shapes are in `src/data/types.ts`. Give each pillar a distinct
   color from: `#f59e0b #38bdf8 #a78bfa #34d399 #fb7185 #facc15`.
6. **First sync.** Follow the `sync` skill.
7. **Open the dashboard.** Start `npm run dev` and give the user the local URL.

## Rules

- Never write into `data.example/`. It is sample data that ships with the repo.
- Never commit or push `data/`. It is ignored by git on purpose.
- Never ask for, type or store a password, API key or token. Sign-in is always done by the
  user, in their own browser or in the vidIQ connector.
