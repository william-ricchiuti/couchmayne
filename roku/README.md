# Roku app

CouchMayne as a Roku app (SceneGraph/BrightScript): the channel guide over a
full-screen picture, on the same clock as the web app.

**Not yet run on a real Roku.** It was written from Roku's documentation, and
only `check.mjs` (below) has tested it. Expect to fix something on the first
run; the checklist at the end says what to look at.

## Remote

| Key | Guide open | Guide hidden |
| --- | --- | --- |
| Up / Down | Move through the channels; the one you stop on is tuned | Next channel up / down, with a short banner |
| OK | Watch this channel and hide the guide; tries again if it had trouble | Open the guide |
| Back | Leave the app | Open the guide |
| `*` | - | Show what's on |
| Instant replay | - | Load the picture again |

The guide hides by itself a few seconds after the picture starts. There is no
pause or rewind: it's TV.

## Layout

- `manifest`: name, version, icons, splash screens.
- `source/main.brs`: entry point.
- `components/config.brs`: the two settings below.
- `components/schedule.brs`: the sync math, ported from
  `schedule/src/index.ts`. Change both together.
- `components/DataLoader.*`: background task that reads and tidies the schedule.
- `components/MainScene.*`: guide, banner, stand-by card and `Video` player.
- `data/channels.json`: the schedule, committed. `npm run curate` in the repo
  root rewrites it together with the web app's copy.
- `images/`, `fonts/`: icons, splash screens, Pixelify Sans and its
  licence (SIL Open Font License 1.1), which has to stay in the zip.
- `check.mjs`: checks, not part of the app.

## Settings

Both are functions in `components/config.brs`:

- `remoteDataUrl()`: address of a deployed `channels.json`. Empty by default,
  which uses the copy inside the app. If the address can't be read, the app
  falls back to that copy.
- `showOffAirTapes()`: `false` by default, which leaves out every channel with
  tier `grey` (off-air recordings, rights unclear). Set it to `true` only for
  your own TV.

The picture itself always streams from archive.org.

## Check

```bash
node roku/check.mjs    # from the repo root, Node 22.18 or newer
```

It looks for missing files, wrong image sizes, unknown functions, reserved words
and unbalanced blocks, brackets and tags, and compares `schedule.brs` with the web app's schedule. It does not
compile BrightScript or play anything.

## Install on your Roku (Developer Mode)

1. On the remote press Home 3x, Up 2x, Right, Left, Right, Left, Right. Follow
   the screens, set a password and note the address shown.
2. From the repo root, build the zip. The manifest has to be at the top of it,
   so run this inside `roku/`:

   ```bash
   cd roku
   rm -f ../couchmayne-roku.zip
   zip -9 -r ../couchmayne-roku.zip manifest source components images fonts data
   ```

3. Open `http://<roku-address>` in a browser on the same network, sign in as
   `rokudev` with your password, upload the zip and press Install. The app
   starts by itself.
4. Errors show in the debug console: `telnet <roku-address> 8085`.

## First run on a real Roku

- [ ] It installs, and the console shows no compile errors.
- [ ] The icon and splash screen look right.
- [ ] Channel 2 starts partway through a program, at the same point as the web
      app (a few seconds behind is normal while it loads).
- [ ] The text fits, on a 720p TV as well if you have one.
- [ ] Scrolling quickly past channels doesn't load each one.
- [ ] The guide hides by itself; every key in the table does what it says.
- [ ] Back with the guide open leaves the app.
- [ ] Wait for a program to end: the next one starts by itself. On Saturday
      Morning Cartoons a break shows a card.
- [ ] Unplug the network for a minute: "Technical difficulties" appears, and
      the picture comes back after the network does. It tries three times by
      itself; after that press OK on the channel in the guide.
- [ ] Leave it on for two hours.

## Channel Store

Not ready for the public store. Not done:

- deep linking (`contentId` / `mediaType` at launch and while running), which
  certification requires;
- the launch-complete and dialog beacons Roku measures start-up time with;
- store artwork, description, privacy policy and rating;
- evidence of the right to show every program, even in the clean channels;
- certification tests on Roku's slowest supported devices.

`showOffAirTapes()` must stay `false` in any store build.
