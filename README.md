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

## What you need

- **A paid Claude plan** (Pro or higher). It includes Claude Code, which is what reads your
  accounts, writes scripts and edits. The free plan does not.
- **Claude Code**, in the terminal or in the Claude desktop app.
- **Node.js** 20.19 or newer, and **Git**.
- **ffmpeg**, for editing in Focus. **yt-dlp** plus ffmpeg for scanning videos without vidIQ
  (see "Scanning a video"). Both are in the install commands below.
- For automatic numbers, at least one of these. Without either you can still use everything
  else and type numbers in by hand.
  - **vidIQ** connected to Claude at claude.ai (Customize, then Connectors), with your social
    accounts connected inside vidIQ. Sign in to Claude Code with the same Claude account and
    the connector is there. vidIQ's free credits cover a light daily sync, not a full one.
  - **Claude in Chrome**, the browser extension, with you logged in to the platforms you want
    read. It needs a paid Claude plan.

## Install on a Mac

With [Homebrew](https://brew.sh):

```bash
brew install node git ffmpeg yt-dlp
```

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

## Install on Windows

In PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS Git.Git Gyan.FFmpeg yt-dlp.yt-dlp
```

```powershell
irm https://claude.ai/install.ps1 | iex
```

Close and reopen PowerShell afterwards so the new programs are found. Git for Windows matters
here: it gives Claude Code the shell its skills use. WSL is not needed.

Windows has had less testing than the Mac. The dashboard and the skills use nothing
Mac-specific, but if something fails, please open an issue with the message you saw.

Other ways to install Claude Code are in its [setup guide](https://code.claude.com/docs/en/setup).

## Start

The same on both:

```bash
git clone https://github.com/AndreiCalugar/creator-dashboard.git
```

```bash
cd creator-dashboard
```

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints. You will see example data. To use your own, open the
`creator-dashboard` folder in Claude Code (run `claude` inside it, or pick the folder in the
desktop app's Code tab), sign in with your Claude account, and say:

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
| `/scan-video` | Breaks down a video: a card's reference, an Inspire find, or a link you pasted. See "Scanning a video" |
| `/research-ideas` | Finds posts that outperformed in your niche and saves them as ideas |
| "check my watchlist" | Reads the creators on your Inspire watchlist and keeps their outliers, at most 10 per check |
| "find formats in my best posts" | Extracts reusable formats from what already worked for you |
| "add an idea about X to the tutorials pillar" | Claude edits `data/ideas.json` directly |

Buttons in the dashboard such as **Sync now**, **Connect** or **Suggest ideas** do not reach
Claude by themselves unless you turn on auto-run (below). Each one adds a request to the **For Claude** list in the top bar and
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

## Language and tour

The top bar has an **EN / RO** switch and a **Tour** button. The interface is in English by
default; Romanian is a dictionary in `src/i18n/ro/`, keyed by the English text, so a string
without a translation simply shows in English. To add a language, copy that folder and
register it in `src/i18n/index.ts`. Your own data (titles, scripts, pillars) is never
translated, and the lines that buttons send to Claude stay in English.

The tour opens by itself the first time the dashboard is opened and walks the top bar, one
stop per page. It can be skipped, and replayed from the Tour button.

## Working with Claude from Focus

Focus is the guide; Claude is the editor beside it. There are three ways to reach it:

- **A step's own button** (Suggest hooks, Draft, Rework, Clean, Edit, Refine). With auto-run
  on, these start Claude in the background.
- **"Stuck at this step? Ask Claude"**, at the bottom of every step. Type or dictate a
  question or a request; the answer appears there, with Claude's earlier notes on the piece.
- **Your Claude chat**, for a real back and forth. "Or continue in your Claude chat" copies a
  line that tells Claude which piece and step you are on.

A background run does one request and stops; it cannot ask you anything. A chat can. Both
write to the same card and folder, so what either does shows up in Focus.

### Footage that is somewhere else

On the Footage step, write where the clips are and which ones you want: a Google Photos or
iCloud album, a Google Drive folder, a folder on your computer. "Fetch it with Claude"
queues it for your Claude chat, since Claude uses your own signed-in browser or your Drive
connector for this. It tells you what it found and asks before downloading. "Scan the
footage with Claude" then looks at every clip and writes one line per clip on the piece, so
you and the edit know what is there.

### Cleaning up a voiceover

A recording does not have to be one clean take. On the Voiceover step, "Clean it with
Claude" transcribes the recording with the time of every word (local Whisper, see
Dictation), and Claude proposes what to cut: retakes, false starts, talk that is not part of
the piece. You see every part with a play button, click to keep or cut, and "Make the clean
voiceover" writes `clean-01.wav` next to your recording, which is never changed. Claude also
lists lines that need recording again; it cannot fix a mispronounced word.

## Dictation

The script box, the "direction for Claude" boxes and the idea dump box have a mic button.
Click it, talk, click again: the words are added to the box.

- **Local Whisper (recommended).** The page records, and the dashboard's own server
  transcribes with [faster-whisper](https://github.com/SYSTRAN/faster-whisper), so the audio
  never leaves your computer. It needs Python 3.9+ and `ffmpeg`:

  ```bash
  pip install faster-whisper
  ```

  The first dictation downloads the model and loads it, which takes a while; after that the
  model stays in memory for ten minutes. Optional settings in `data/settings.json`:

  | Setting | What it does | Default |
  |---|---|---|
  | `whisperPython` | Path to the Python that has faster-whisper (a virtual env, for example) | `python3` (`python` on Windows) |
  | `whisperModel` | `small` is quick; `large-v3` is much better outside English and slower | `small` |
  | `dictateLanguage` | Two-letter code such as `ro`; leave out to detect it | detect |
  | `dictateHint` | Names and terms to expect, e.g. `"Claude Code, reel, hook"` | none |

- **Browser fallback.** Without faster-whisper, the button uses the browser's own speech
  recognition where it exists (Chrome, Edge). That sends the audio to the browser vendor.
- With neither, the button is not shown. System dictation tools still work in every box.

## Scanning a video

On Inspire you can paste any video link, or press **Scan video** on a find, and Claude writes
down the hook, the beats, the editing and what to borrow. There are two ways it can watch:

| | vidIQ watches it | Claude reads the frames |
|---|---|---|
| Needs | vidIQ connected, and credits | `yt-dlp` and `ffmpeg` installed |
| Cost | vidIQ credits (10 for a short video at the time of writing) | No vidIQ credits |
| Hears what is said | Yes | Only with burned-in captions or a transcription tool |
| Instagram | Works | Works until Instagram asks for a login |

Claude always tells you the vidIQ price and your balance first and asks which way to go. It
never spends credits without a yes. If you have no vidIQ, or say no, it reads the frames, and
if `yt-dlp` is missing it shows the install command and asks before running it:

- Mac: `brew install yt-dlp ffmpeg`
- Windows: `winget install yt-dlp.yt-dlp Gyan.FFmpeg`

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
