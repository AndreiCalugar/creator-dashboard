---
name: setup
description: First-time setup of the creator dashboard, and any single step of it. Use when the user has just cloned the repo, says "set up my creator dashboard", "connect my accounts", "suggest content pillars", "fill my idea board", pastes a line copied from the "Finish setting up" list on the Overview page, or when data/ does not exist yet.
---

# Setup

Goal: the user ends with their own `data/` folder holding their accounts, their recent posts,
three to five pillars and a first set of ideas, with the dashboard open.

The Overview page shows these as a four-step list. A step is ticked when its file has
records, so the list updates by itself as you write the files. There is nothing else to mark.

## Where to start

Setup can be resumed. Read `data/` first and start at the first step that is not done:

| Step | Done when |
|---|---|
| 1. Accounts | `data/accounts.json` has at least one account |
| 2. Posts | `data/posts.json` has at least one post |
| 3. Pillars | `data/pillars.json` has at least one pillar |
| 4. Ideas | `data/ideas.json` has at least one idea |

If the user asked for one step by name ("suggest content pillars", "fill my idea board"), do
that step. If an earlier step it depends on is not done, say so and do that one first.

After each step, tell the user in one or two lines what was saved, then go on to the next
step unless they asked for only one.

## Before step 1

- If `node_modules/` is missing, run `npm install`.
- If `data/` is missing, run `npm run init-data`. It creates empty files and never overwrites.
- Start `npm run dev` if it is not running and give the user the local URL, so they can watch
  the list fill in.

## Step 1: accounts

Ask which accounts they want to monitor: platform plus handle or profile URL for each.
Supported platforms: instagram, tiktok, youtube, threads, x, facebook, linkedin, substack,
bluesky. If vidIQ tools are available (tool names contain `vidiq_`), list the accounts vidIQ
already has connected and offer those first, so the user only confirms.

Add each account the way the `connect-account` skill describes, including the source
(`vidiq`, `chrome` or `manual`) and the profile picture.

## Step 2: posts

Follow the `sync` skill for every account. For a first sync fetch about 30 recent posts per
account, not only the last 14 days: steps 3 and 4 need enough posts to see patterns.

Leave `pillarId` empty on posts for now. Pillars do not exist yet.

## Step 3: pillars

Do not ask the user to invent pillars on a blank page. Propose them from what they post.

1. Read the titles and captions in `data/posts.json`.
2. Group them into three to five recurring topics. A topic needs at least three posts to be a
   pillar. Posts that fit nowhere stay without a pillar; do not create a catch-all.
3. Show the proposal in chat: for each pillar a short name, one line describing it, two or
   three of their posts as examples, the platforms those posts went out on, and a weekly
   target taken from how often they posted it in the last four weeks (at least 1).
4. Ask the user to accept, rename, merge, drop or add. Write nothing until they answer.
5. Write `data/pillars.json` (shape in `src/data/types.ts`): `id`, `name`, `description`,
   `color`, `targetPerWeek`, `platforms`. Give each a distinct color from
   `#f59e0b #38bdf8 #a78bfa #34d399 #fb7185 #facc15`.
6. Set `pillarId` on the posts in `data/posts.json` that belong to a pillar.

With fewer than ten posts in total there is not enough to group. Say so and ask the user for
their pillars directly: name, one line, posts per week.

## Step 4: ideas

Draft up to five ideas per pillar from the user's own best posts.

1. For each pillar, rank its posts by views against the median views of the same account
   (the dashboard's "x your median"). Posts less than a day old do not count.
2. Take the top posts and work out what made each one work: the hook, the format, the topic.
3. Write ideas that reuse what worked with a new topic or angle. An idea is not a repeat of
   the post. Write in the language the user posts in.
4. Save them to `data/ideas.json` with `status: "idea"`, `origin: "research"`, the `pillarId`,
   a `title`, a one-line `hook`, `referenceUrl` set to the post it came from, and a line in
   `notes` saying what that post did (for example "from a reel at 3.2x your median").
5. A pillar with no post above its account median gets two or three ideas and a note to the
   user that there was little to go on.

Never add to a board that already has ideas without asking first.

## When everything is done

Tell the user the list on the Overview is complete and what to try next: dump a thought on
the idea board, or say "sync my creator dashboard" tomorrow to see the first growth numbers.

## Rules

- Never write into `data.example/`. It is sample data that ships with the repo.
- Never commit or push `data/`. It is ignored by git on purpose.
- Never ask for, type or store a password, API key or token. Sign-in is always done by the
  user, in their own browser or in the vidIQ connector.
- Never invent a number, a post or an account. Pillars and ideas are proposals and are
  presented as such.
