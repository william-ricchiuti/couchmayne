# CouchMayne

A free "fake cable TV" network: 24/7 synchronized channels built from
Internet Archive video, presented in a retro guide. Web/PWA first; Roku and
mobile native later.

## How it works

A "channel" is a loop of videos with known durations. Every client shares a
single `epoch` (unix seconds) and independently computes the current playback
position from the wall clock, so everyone watching a channel is synchronized —
without any server-side transcoding. Video streams direct from `archive.org`
(we host only the schedule + UI).

## Structure

- `schedule/` — pure, dependency-free sync math (`@couchmayne/schedule`). The one
  file to port to BrightScript/Swift/Kotlin later.
- `curator/` — Node/TS CLI that queries archive.org, resolves metadata +
  durations, and emits `channels.json` (web + Roku copies). Includes the
  dead-link monitor (`monitor.ts`).
- `web/` — Vite + React + TS guide + player (PWA).
- `roku/` — SceneGraph/BrightScript channel (surf-the-guide + `Video` player).
- `data/channels.json` — generated, not committed.

## Commands

```bash
npm install          # install all workspaces
npm run curate       # build schedule + generate channels.json (web + roku)
npm run monitor      # probe every program for dead links
npm run monitor -- --fix   # ...and auto-replace dead links by re-curating
npm test             # run schedule engine tests
npm run dev          # run the web app (http://localhost:5173)
npm run build        # typecheck + build web for deploy
```

## Content tiers

Channels and programs are tagged `clean` (public domain / CC) or `grey`
(user-uploaded VHS rips with unclear rights). The app defaults to `clean`-only;
a "grey tier" toggle opts in. The Roku/Store path stays viable by keeping
grey content behind a flag.

## Deploy

`npm run build` produces `web/dist/`. Deploy to Vercel/Cloudflare Pages with the
`web/` directory as the project root and `npm run build` as the build command.
Note: `channels.json` is generated locally and must be committed or regenerated
on the host — run `npm run curate` before deploying.
