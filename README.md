# CouchMayne

[![CI](https://github.com/william-ricchiuti/couchmayne/actions/workflows/ci.yml/badge.svg)](https://github.com/william-ricchiuti/couchmayne/actions/workflows/ci.yml)

Free fake cable TV. Forty channels run around the clock, all of it old video
from the Internet Archive, behind a guide that looks like the one on your
parents' cable box. Flip to a channel and you land in the middle of whatever is
on, the same as everybody else watching it.

It runs in a web browser. There is a Roku version too, but nobody has run it on
a real Roku yet (see [roku/README.md](roku/README.md)).

## Try it

You need Node 22.18 or newer.

```bash
git clone https://github.com/william-ricchiuti/couchmayne.git
cd couchmayne
npm install
npm run dev          # then open http://localhost:5173
```

### The remote

| Key | What it does |
|---|---|
| `0`-`9` | go to a channel number |
| `↑` `↓`, Page Up, Page Down | surf |
| `f` | make this channel a favorite |
| `/` | search channels and programs |
| `i` | show what's on |
| `Esc` | clear the search |

## How it works

There is no broadcast. A channel is a list of videos with known lengths, played
in a loop from a fixed moment in the past. Your browser works out from its own
clock how far into the loop we are, finds the video that should be on, and
starts it at that point. Everyone does the same sum, so everyone gets the same
answer.

That makes it as good as your clock and your connection: two people are usually
seconds apart, not frames. If you pause or start a program over, the LIVE badge
turns into a GO LIVE button that takes you back.

The videos stream straight from archive.org. This repository holds the schedule
and the guide, never the videos.

## What's in here

- `schedule/`: the sums. No dependencies, so it can be ported (the Roku app has
  its own copy in BrightScript).
- `curator/`: command-line tools that search archive.org, build the schedule and
  check it for dead links. The line-up is in `curator/src/config.ts`.
- `web/`: the guide and the player (Vite, React, TypeScript).
- `roku/`: the Roku app.
- `web/public/data/channels.json` and `roku/data/channels.json`: the finished
  schedule, one program per line. Both are generated and committed, and they are
  identical.

## Commands

```bash
npm run dev                         # run it on this computer
npm test                            # all the tests
npm run build                       # type-check and build into web/dist

npm run curate                      # rebuild every channel from archive.org
npm run curate -- --only nasa       # rebuild one channel, leave the rest alone
npm run candidates -- nasa          # list what a channel's search finds
npm run monitor                     # look for dead links
npm run monitor -- --fix            # ...and replace them
```

`curate` keeps a channel's old line-up when archive.org can't be reached or a
rebuild would lose more than half of it, and says at the end what to do about
it. A clean channel turns down anything without a license that lets anyone show
it, unless its collection is trusted or the video was picked by hand, so some
clean channels may be kept every time. To take a shorter line-up anyway, add
`--allow-shrink` to `--only`.

Exit codes, for running these on a timer:

| Code | `curate` | `monitor` |
|---|---|---|
| 0 | every channel rebuilt | every link fine, or fixed |
| 1 | nothing written | dead links left |
| 2 | written, but some channels kept their old line-up | couldn't check |

## What it shows, and rights

Every channel is tagged `clean` or `grey`.

- **clean**: meant to be public domain or openly licensed. This comes from the
  license on the archive.org page, or from a collection or hand-picked list
  that is assumed to be fine. Nobody has checked each film against copyright
  records.
- **grey**: things people taped off the air and uploaded. The rights are
  unclear, and much of it is probably still under copyright.

The website shows both, and the "off-air tapes" box hides the grey channels. The
Roku app shows only clean channels unless you change a setting in the code.

**Is something of yours on here?** Open an
[issue](https://github.com/william-ricchiuti/couchmayne/issues) with the channel
and program name to ask for it to come off. (To take something off for good, add
its archive.org id to `exclude` in `curator/src/config.ts`, then rebuild its
channel with `npm run curate -- --only <channel>`. The id alone changes nothing
until then.)

CouchMayne isn't affiliated with the Internet Archive, or with any network,
studio or show named in the guide.

## Deploy

It's a static site. Build from the top of the repository, not from `web/`:

- Build command: `npm run build`
- Output folder: `web/dist`

The schedule is committed, so the host never needs to reach archive.org.

## Credits

The videos belong to whoever made and shared them; the "source" link under the
player goes to each one's page on archive.org. The lettering is
[Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) and
[Geist Mono](https://github.com/vercel/geist-font), both under the SIL Open Font
License (copies in `web/public/fonts/`).
