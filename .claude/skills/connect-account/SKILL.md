---
name: connect-account
description: Add a social account to the creator dashboard. Use when the user says "connect my LinkedIn/X/Facebook/Substack/… account", pastes the line copied from a Connect button on the Overview page, or asks to monitor another account.
---

# Connect an account

Goal: a new entry in `data/accounts.json` with a profile picture and a first snapshot, so the
account shows up on the Overview page. If `data/` does not exist, run the `setup` skill first.

Supported platforms: instagram, tiktok, youtube, threads, x, facebook, linkedin, substack,
bluesky. The list shown in the dashboard is in `src/platforms.ts`.

## Steps

1. **Find out which account.** Ask for the handle or profile URL unless the user gave it.
2. **Pick the source.**
   - If vidIQ tools are available, list the user's connected social accounts. If this account
     is there, use `"source": "vidiq"`.
   - If vidIQ supports the platform but the account is not connected, offer to start vidIQ's
     connect flow. The user approves and signs in themselves. If they decline, use Chrome.
   - Otherwise use `"source": "chrome"`: the user must be logged in to that platform in Chrome.
     LinkedIn, Substack and personal Facebook profiles always go this way.
   - With neither, use `"source": "manual"`.
3. **Add the account** to `data/accounts.json` (shape in `src/data/types.ts`): a short unique
   `id`, `platform`, `handle`, `displayName`, `url`, `source`.
4. **Save the profile picture.** Platform image links expire, so save the picture into
   `data/avatars/<account id>.jpg` (jpg, png or webp) and set `avatar` to that file name.
   Take the image link from the vidIQ account list or from the profile page. If you cannot
   get one, leave `avatar` out; the dashboard shows a letter instead.
5. **First sync** for this account only, following the `sync` skill.
6. Tell the user what was added and what could not be read.

## Rules

- Never ask for, type or store a password, API key or token. Sign-in is always done by the user.
- Only connect accounts the user says are theirs or that they manage.
- Never invent a number. A count the source does not show is left out.
- `data/` is never committed.
