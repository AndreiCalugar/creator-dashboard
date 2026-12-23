---
name: focus
description: Do Claude's part of a piece the user is making in Focus mode of the creator dashboard. Use when the user says "suggest hooks for my idea", "draft the script", "tighten the script", "rework the script", "clean the voiceover", "fetch the footage for my idea", "scan the footage", "reply to my message about my idea", "I am working on my idea … in Focus", "edit the piece for my idea", "refine the edit", pastes a line from a Focus button, or drops a voiceover and footage and asks for a cut.
---

# Focus

Focus mode takes one card from the idea board through: idea → script → voiceover → footage →
edit → publish → cross-post. The user does the creative part (the idea, the voice, the
filming). You do the hooks on request, the script draft, and the edit.

Prompts from Focus buttons name the card: `… my idea "<title>" (card <id>) …`. Find the
record with that `id` in `data/ideas.json` (shape `Idea` in `src/data/types.ts`). The card's
files are in `data/projects/<id>/`:

| Folder | What | Who writes it |
|---|---|---|
| `voiceover/` | The recorded voice (m4a, wav, mp3, mov) | The user, by dropping it in Focus |
| `footage/` | Raw clips, untouched originals | The user |
| `exports/` | Finished cuts, `cut-01.mp4`, `cut-02.mp4`, … | You |
| `work/` | Your intermediate files (transcripts, contact sheets, edit list) | You |

The dashboard refreshes by itself when you change the card or write a file into `exports/`.

## Suggest hooks

1. Read the card (title, notes, pillar, `formatId`), the format in `data/formats.json` if it
   has one, and the user's best posts in the same pillar for how they open.
2. Write five hooks into the card's `hookOptions`, in the language the user posts in. Vary
   the angle: a result, a question, a contrast, a number, a confession. Twelve words at most.
   If the card has a format, at least two follow its hook pattern.
3. Do not set `hook` yourself. The user picks one in Focus.

## Draft, tighten or rework the script

Follow "Drafting a script" in the `process-inbox` skill. In addition:

- Open with the card's `hook`, word for word, if it has one.
- If the card has a format, follow its beats in order.
- Aim for the length of the piece: a reel is 60 to 150 spoken words (about 2.5 words a second).
- Tightening keeps the user's own sentences. Cut and reorder; do not rewrite them in a
  different voice. Tell the user what you cut.
- **The card's `scriptBrief` is the user's direction** ("make it funnier", "start with the
  argument", "shorter"). Read it for every script request and follow it:
  - Draft: write the script in that direction.
  - "Rework the script of": rewrite the existing script the way the brief says. You may
    rewrite sentences here, but keep the user's facts, their voice and what they clearly
    want to say. Do not add stories or claims they did not give you.
  - Tighten (no brief): cut and reorder only, as above.
- Before changing an existing script, copy it into `scriptPrev`, so the user can go back.
- Write the result into `script`, then set `scriptBrief` to an empty string so the box is
  clear for the next round. Leave `focusStep` alone.
- Tell the user in the request's `result`, in one line, what you changed.

## Clean the voiceover

The user recorded a voiceover with mistakes and pressed "Clean it with Claude". The dashboard
has already transcribed it: `data/projects/<id>/work/voiceover-words.json` holds
`{ "source": "<file in voiceover/>", "duration": seconds, "words": [{ "i", "w", "s", "e" }] }`,
one entry per spoken word with its start and end in seconds. You decide what stays; the
dashboard cuts the audio itself when the user approves. Do not run ffmpeg here.

If that file is missing, the dashboard could not transcribe (no local Whisper). Transcribe
the newest non-`clean-` file in `voiceover/` yourself with word timestamps if you have a tool
for it and write the file in the shape above; otherwise say so in `result` and stop.

1. Read the words and the card's `script`.
2. Split the whole recording into parts, in order, so that every word belongs to exactly one
   part: a part is one sentence or one attempt at it. Parts are `{ "from": i, "to": i,
   "keep": true|false, "reason": "..." }` with word numbers, both ends included.
3. Cut (`"keep": false`), with a reason of a few words in the language of the script:
   - a retake: the same sentence said again. Keep the last complete, fluent attempt and cut
     the earlier ones, unless the last one is clearly worse
   - a false start or a stumble that is restarted
   - talk that is not part of the piece ("wait, again", coughing, counting in)
   Keep everything else, including sentences that differ from the script: the user may have
   improvised on purpose. Do not cut single filler words out of the middle of a sentence;
   cuts inside a sentence are audible.
4. Compare what is kept with the script. In the note, list any script sentence that is not
   in the recording, or that only exists in a bad take, as "needs recording again".
5. Write `voiceClean` on the card: `source` (from the words file), `segments`, `note` (two to
   four sentences: how many cuts, what kind, what needs recording again), `at` now. Leave
   `file` out: the user makes the clean file from the review screen.
6. `result`: one line, such as "5 cuts proposed (3 retakes, 2 false starts). Check them in Focus."

When a card has `voiceClean.file`, that file in `voiceover/` is the voiceover to use for the
edit. Otherwise use the newest file that is not named `clean-NN.wav`.

## Fetch the footage

The card's `footageSource` says, in the user's words, where the footage is and which clips
they want. Bring those clips into `data/projects/<id>/footage/`. This needs a chat: in an
unattended run, leave the request pending with `needsChat` and the reason.

Pick the route from what the source is:

- **A folder on this computer:** copy (never move) the matching video and image files.
- **Google Drive:** use the Drive connector if there is one: find the folder or files, then
  download them. Without it, use the browser route.
- **Google Photos, iCloud Photos, Dropbox or another site:** open it in the browser where the
  user is already signed in. Find the album or the dates they named, list what matches, and
  download the originals. Move the downloaded files from the browser's download folder into
  `footage/` (unzip an archive first). If the site asks for a sign-in, stop and ask the user
  to sign in themselves.

Rules:

- **Ask before downloading.** First tell the user what you found: how many clips, from which
  album or dates, and the total size if the source shows it. Download only after a yes, and
  only what they picked. A vague source ("my trip clips") gets a question, not a guess.
- Never type a password or a code, never change, share or delete anything at the source, and
  never download other people's albums the user did not name.
- Keep the original files and names. Do not convert them.
- Afterwards, scan what arrived (next section) and say what could not be brought.

## Scan the footage

Look at every clip in `footage/` so the user and the edit know what is there.

1. `ffprobe` each file for its length. Make a contact sheet per clip into `work/sheets/`
   (command under "Edit the piece") and read each one. A file that already has an entry in
   `footageLog` is skipped unless the user asked to scan again.
2. Write `footageLog` on the card: one entry per file, `{ "file", "seconds", "shows" }`,
   where `shows` is one plain line in the user's language: what is in the shot, whether
   someone talks to the camera, and anything that makes it unusable (dark, shaky, vertical
   or horizontal when the rest is not).
3. In the note on the piece, say what the footage covers of the script and what is missing
   ("nothing shows the bikes being packed").

The edit reads `footageLog` first and makes sheets only for files that are not in it.

## Notes and messages on the piece

The card's `thread` is the conversation about this piece that the user sees in Focus:
entries `{ "from": "you" | "claude", "step", "text", "at" }`, oldest first.

- **After every request in this skill**, append one `claude` entry with what you did, in the
  user's language, up to about 120 words: what changed, what you were unsure of, what the
  user should check or fill in. The request's `result` stays one line; this is the full note.
- **"Reply to my message about"**: read the `you` entries that come after the last `claude`
  entry. Answer them in one `claude` entry. Read whatever the question is about first (the
  script, the latest cut's note, `voiceClean`, the files). If the message asks you to change
  something and it is clear what, do it by the rules of the matching section and say what
  you did; if it is not clear, answer with what you would need to know.
- A message that starts in the chat ("I am working on my idea … at the voiceover step …") is
  the same conversation: answer in the chat, and add a short `claude` entry so Focus shows it.
- Keep at most the last 30 entries.

## Edit the piece

First check `data/editing.md`. If it exists, it describes this user's own editing setup
(their tools, their caption style, their rules). Follow it instead of the default below, and
still deliver the result as described under "Deliver".

Default, with `ffmpeg` and `ffprobe` on the machine (if they are missing, say so and stop):

1. **Check the material.** There must be at least one clip. A voiceover is optional: with one,
   follow steps 2 to 5. Without one, follow "Without a voiceover" below. `ffprobe` every
   file: duration, size, orientation, frame rate. Never modify or move anything in
   `footage/` or `voiceover/`.
2. **Know the voice.** Transcribe the voiceover with word timings if a speech-to-text tool is
   available on the machine (for example whisper). Without one, split the card's `script`
   into sentences and spread them over the voiceover's length by word count, and tell the
   user the timing is estimated.
3. **Look at every clip.** Make a contact sheet per clip into `work/sheets/` and read each
   one, so you know what every clip shows:
   `ffmpeg -i clip.mov -vf "fps=1,scale=320:-2,tile=5x4" -frames:v 1 -q:v 3 sheet.jpg`
4. **Write the edit list** to `work/edl.json`: for each stretch of the voiceover, which clip,
   its in and out point, and why. Rules:
   - The first two seconds get the most striking frame that matches the first spoken line.
   - Each phrase gets the clip that shows what is being said.
   - Shots of one to three seconds, hard cuts on the rhythm of the voice, no transitions.
   - Do not reuse a shot unless there is nothing else.
5. **Render** a vertical 1080×1920, 30 fps, H.264 MP4 with the voiceover as its audio:
   scale and centre-crop each shot to fill the frame, concatenate, mux the voice. HDR footage
   (`color_transfer` `arib-std-b67` or `smpte2084`) needs tonemapping to SDR or it looks
   washed out; if your ffmpeg cannot do that, say so in the cut's note.
6. **Captions** only if the user asked for them or `data/editing.md` says so.

### Without a voiceover

The user talked to the camera, or dropped a rough cut. The footage's own sound is the audio.
Never refuse the edit for a missing voiceover.

1. Find where there is speech: transcribe each clip if a speech-to-text tool is on the
   machine; otherwise use `ffmpeg -af silencedetect=noise=-35dB:d=0.4` to find the pauses.
2. Look at every clip with a contact sheet, as in step 3 above.
3. Write `work/edl.json`: put the clips in the order of the card's `script` (by what is said,
   or by file name when you cannot tell), keep the best take of a repeated line, and cut dead
   air at the start and end of each clip and pauses longer than about half a second.
4. Render 1080×1920, 30 fps, H.264 with each shot's own audio, hard cuts, no music.
5. Say in the cut's note that it was cut on the footage's sound, and whether the order came
   from speech or from file names.

### Deliver

- Write the file as `data/projects/<id>/exports/cut-NN.mp4`, numbering up from the last cut.
  Never overwrite an earlier cut.
- Add `{ "file": "cut-NN.mp4", "note": "…", "at": "<ISO datetime>" }` to the card's `cuts`.
  Add it only after the render has finished: the dashboard shows a cut once it is in `cuts`.
  The note is two or three sentences for the user: what the cut does, and what you were
  unsure about (a line with no matching clip, estimated timing, a clip you left out).
- Watch your own render before reporting: make a contact sheet of it and check the cuts land
  where you meant and nothing is black, stretched or sideways.
- Leave the card's `status` alone. The user moves on with "This cut is good".

## Refine the edit

1. Read the card's `refine` text: that is what the user wants changed in the latest cut.
   If it is empty, ask what should change.
2. Change `work/edl.json` accordingly and render the next `cut-NN.mp4`. Change only what was
   asked; keep the rest of the cut the same.
3. Add the new cut to `cuts` with a note listing what changed, and set `refine` to an empty
   string so the box is clear for the next round.

## Rules

- Never post, publish or schedule anything. Publishing is the user's step.
- Originals are never edited, moved or deleted. Everything you make goes in `exports/` or
  `work/`.
- Do not invent a line of voiceover or put words in the user's mouth: the audio is theirs.
- A render that takes minutes runs in the background; tell the user it has started.
- `data/` is never committed.
