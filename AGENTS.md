# Setting up Home on someone's Samsung TV: guide for AI agents

These are instructions for a coding agent (Claude Code, Codex, Cursor and others) helping a person install Home on their own Samsung TV. The steps follow the setup that worked on a 2020 TU7000 with an Apple Silicon Mac. Read the whole file before starting.

## Who does what

The person must do these themselves. Never do them for the person:
- **Anything on the TV:** pressing remote buttons and turning on developer mode.
- **Their Samsung account:** signing in and typing passwords. Never ask for, type, or store their passwords.
- **Agreeing to licenses:** the Tizen Studio license, Samsung's Extension SDK license and Apple's Rosetta license. Summarize each license and get a clear yes before running a command that accepts it.
- **Approving macOS permission prompts**, such as Local Network.

You can do the rest: download the tools (say what and how big first), install them, find the TV, write `settings.js`, build, install, and fix problems.

Ask before each download. This setup needs about 270 MB from download.tizen.org.

## Requirements

- **A Samsung TV running Tizen**, roughly 2018 or newer. Run `python3 tools/find_tv.py`: it lists the Samsung TVs on the network with model and status.
- **A computer on the same network as the TV.** The steps were tested on macOS. Linux should work the same way. On Windows, run the commands from `build.sh` by hand (`tizen.bat`, `sdb.exe`), or use Git Bash.
- **A free Samsung account**, for the signing certificate.
- **Python 3**, for the finder script and the preview.

## Steps

### 1. Install the Tizen Studio CLI

Get the installer from https://download.tizen.org/sdk/Installer/. Use the newest `tizen-studio_X.Y/` folder, then the `web-cli_..._macos-64.bin`, `..._ubuntu-64.bin` or `..._windows-64.exe` file. Tested with 6.1.

```bash
mkdir -p ~/Downloads/tizen-installer && cd ~/Downloads/tizen-installer
curl -fLO https://download.tizen.org/sdk/Installer/tizen-studio_6.1/web-cli_Tizen_Studio_6.1_macos-64.bin
bash web-cli_Tizen_Studio_6.1_macos-64.bin --accept-license ~/tizen-studio   # after the person agrees to the license
```

**Apple Silicon Macs:** Samsung's tools, including their bundled Java and `sdb`, are Intel-only, so they need Rosetta. Check with `arch -x86_64 /usr/bin/true`. If that fails, Rosetta is missing. Install it only after the person agrees to Apple's license:

```bash
softwareupdate --install-rosetta --agree-to-license
```

Then add the Samsung TV packages:

```bash
cd ~/tizen-studio/package-manager
./package-manager-cli.bin install Certificate-Manager,TV-SAMSUNG-Extension-Tools
./package-manager-cli.bin install --accept-license cert-add-on   # Samsung Extension SDK license: get a yes first
```

Before the person agrees, summarize the `cert-add-on` license (`./package-manager-cli.bin show-license cert-add-on`). Compared with the Tizen license, it adds:
- keeping the extension confidential;
- Samsung may end the license on 30 days' notice;
- disputes go to arbitration in New York.

The tools end up at:
- `~/tizen-studio/tools/ide/bin/tizen` (the CLI)
- `~/tizen-studio/tools/sdb` (connects to the TV)

### 2. Developer mode on the TV (the person does this)

Give the person these steps, with the computer's IP address filled in. `tools/find_tv.py` prints it on its first line.

1. Press **Home** and go to **Apps**.
2. On the Apps screen, type **1 2 3 4 5** on the remote. On remotes without number keys, press **123** to show them on screen.
3. Switch **Developer mode** to **On**.
4. Enter the computer's IP address as **Host PC IP**, then **OK**.
5. Restart the TV: hold the power button until it turns off and back on. If it still doesn't connect, unplug it for 30 seconds.

Check with `python3 tools/find_tv.py`. It should say `ready: developer mode points at this computer`.

### 3. Connect and read the TV's device ID

```bash
~/tizen-studio/tools/sdb connect <tv-ip>
~/tizen-studio/tools/sdb devices          # should list <tv-ip>:26101  device
~/tizen-studio/tools/sdb shell 0 getduid  # the TV's device ID (DUID), needed for the certificate
```

If it won't connect, see [Troubleshooting](#troubleshooting).

### 4. Samsung certificate (the person does this, you guide them)

The certificate is tied to this TV's DUID. Keep sdb connected so Certificate Manager can fill in the DUID automatically. Open the app on macOS:

```bash
open ~/tizen-studio/tools/certificate-manager/certificate-manager.app
```

Then walk the person through it:
1. **+** (new certificate profile), then **Samsung**, then **TV**.
2. Name the profile, for example **HomeTV**. You'll pass this name to `build.sh`.
3. **Create a new author certificate.** Enter any author name and a password they choose.
4. **Sign in with a Samsung account.** A browser window opens; they sign in or create a free account there.
5. **Create a new distributor certificate.** Set privilege to **Public**, and check that the DUID from step 3 is in the device list (add it if not).
6. **Finish.** Samsung may ask them to sign in again.

The certificates are saved in `~/SamsungCertificate/<profile>/` and the profile in `~/tizen-studio-data/profile/profiles.xml`. They expire after about a year; after that, the app stops installing until they make new ones.

### 5. Personal settings

```bash
cp settings.example.js settings.js
```

Ask the person, then fill in `settings.js`:
- **Name:** for the greeting.
- **Weather location:** a neighborhood or city name plus coordinates. Look up the coordinates; only they are sent to Open-Meteo. Set `celsius: true` outside the US.
- **Widgets:** four spaces across the top; `aquarium` and `street` take two each, and `platform` (NYC only, uses the subway stations) takes three. `street: '...'` sets the name on the street scene's sign. `subway` is NYC only; leave it out elsewhere.
- **Subway stops**, NYC only: MTA GTFS stop ids from `stops.txt` in the MTA's static GTFS feed, with an `N` or `S` suffix for direction, and which feed carries the line (the feeds are listed in `settings.example.js`). Check a stop id by downloading the feed and confirming the id appears in it. If the line starts one stop before theirs, time the real ride and set `firstRide`; the timetable's can be a minute too long.
- **Presets:** whole layouts to start with, each with a name, `widgets` and optional `favorites`. Presets are saved on the TV; one added here later is offered once, at the next start.
- **Teams:** ESPN league path and team abbreviation. Check one with `curl https://site.api.espn.com/apis/site/v2/sports/<league>/teams/<abbr>`.
- **Markets:** Yahoo Finance symbols.
- **Favorites, More apps order, and device tiles** (`inputs`, e.g. `['PlayStation']`). App names must match the TV's names, which you can only see on the TV. Defaults are fine for a first install.

`settings.js` is git-ignored, so keep the person's details out of commits.

### 6. Build and install

```bash
./build.sh <profile-name> <tv-ip>
```

This copies only the app files into `build/`, signs them into `build/Home.wgt`, installs the package, and launches it. Success prints "Tizen application is successfully installed" and then "successfully launched".

You can't see the TV, so ask the person to confirm:
- the screen shows their apps;
- an app opens with OK;
- the widgets fill in within a few seconds.

### 7. Make it the first thing they see (the person does this)

1. Turn on **Settings → General → Smart Features → Autorun Last App**, and turn off **Autorun Smart Hub** if it's there.
2. In Samsung's app row, highlight **Home**, press **↓** (or hold OK), choose **Move**, and put it first. **Home → OK** then opens it.

Samsung doesn't let any app start at power-on or take over the Home button. This is as close as it gets.

## Troubleshooting

| Problem | Fix |
|---|---|
| `sdb connect` fails or says "connection reset" | The TV accepts only one sdb session at a time, and a stale one may block it. Run `sdb kill-server`, wait 15 s, then connect again. |
| sdb never reaches the TV (macOS) | **System Settings → Privacy & Security → Local Network**: the person must turn on access for sdb, or click Allow on the pop-up. |
| `find_tv.py` shows developer mode pointing at another IP | The computer's IP changed. Redo step 2 with the new IP. A DHCP reservation on the router stops this happening. |
| Developer mode turned itself off | This happens after some firmware updates. Redo step 2. The installed app usually still works. |
| Install fails with a certificate or signature error | The certificate is for another TV, or it expired. Make a new profile (step 4). |
| An app tile opens a page that won't load | There are probably two copies of the app. The code keeps the most recently installed one when names match. Check what's running with `tizen.application.getAppsContext()` in a test build. |
| An app tile shows a blurry icon | No bundled logo matched. Add an entry to `ARTWORK` in `app.js` (by app id), plus an SVG in `art/`. Logos are also matched by app name, as the longest file-name prefix. |
| Widgets say "shows up once the TV is online" | The data request failed. Each data source must be listed as an `<access>` origin in `config.xml`. The TV blocks every other site. |

## Spotify

The `spotify` widget reads what is playing straight from Spotify, with no server in between. It needs a sign-in, and the app's owner needs Spotify Premium.

1. **The person** signs in at https://developer.spotify.com/dashboard, accepts the terms, and creates an app:
   - any name that doesn't contain "Spotify", such as "TV Home";
   - redirect URI `http://127.0.0.1:8888/callback` (exactly);
   - **Web API** ticked.
2. **The person** copies the **Client ID** from the app's page. The Client Secret is not needed; never ask for it.
3. **The person** runs `python3 tools/spotify_login.py` in a terminal, pastes the Client ID, and agrees in the browser. It can only read playback and recent songs.
4. Add `spotify` to `widgets` or a preset in `settings.js`, then build and install.

The sign-in is saved in `spotify-key.js`, which is git-ignored. Never print it, open it or commit it. The TV renews it by itself and keeps the newest version, so never use the same key anywhere else; the preview shows sample songs instead (`?spotify=playing`, `long`, `recent`, `empty` or `signin`; `&look=cat` picks an animation). `spotify.artists` in `settings.js` gives an artist their own look; the name must match Spotify's. Spotify ends each sign-in after six months: when the widget says so, repeat steps 3 and 4.

Keep Spotify's design rules: their logo with any song details, album covers whole with nothing over them. The logo and device name can be turned off with `spotify: { header: false }` in `settings.js`; tell the person about Spotify's logo rule if they ask for that.

## Your own block

The street widget can show the person's own street. Put the drawing in `block.js`; it is git-ignored, because a picture of someone's home is private. Keep it, and the street name in `settings.js`, out of commits.

1. Ask for photos of the building and its neighbors, which way traffic runs, and what must be recognizable (a door color, a tree, a fire escape).
2. Create `block.js` with `window.HOME_BLOCK = { draw: function (T) { ... } }`. The picture is 209 x 85 art pixels: the sidewalk starts at row `T.WALK` (66) and the road at `T.ROAD` (73).
3. Draw left to right with the tools passed as `T`: `wall`, `cornice`, `pane` (a window), `acUnit`, `fireEscape`, `fence`, `stoop`, `waterTower`, `bigTree`, `lampPost`, `rect` and `put`. Use `glowRect` for anything lit, only when `T.L.lamps` is true. Call `T.drawStreet()` after the buildings, then the trees, then `T.drawSign()`.
4. Set the other options as needed: `oneWay`, `doorman`, `parked`, `stopX`, `sun`, `clouds`, `pools`, `skyline`. They are described at `BLOCK` in `street.js`.
5. Aim for a good picture, not a measured copy. Use fewer, larger windows, uneven rooflines with sky between them, light window trim, slim ironwork and plain walls. Add soft light and shadow with `T.halo` and `T.blend`.
6. Check it at several times and seasons with the preview's `?at=`.

## Working on the code

- **Old browser engine.** The TV runs Chromium 56 to 76 depending on the year, so write ES2015 only: no `?.`, `??`, `async`/`await`, class fields, flex `gap` or `aspect-ratio`.
- **Slow hardware.** The TU7000 has a weak CPU, and every redraw costs 10–60 ms:
  - Widgets only redraw during a pause in key presses (`whenIdle` in `widgets.js`).
  - Avoid full-screen per-frame canvas drawing, blurred shadows, and large overlays.
- **Animated scenes** (`aquarium.js`, `street.js`, `platform.js`): each has `build(box, opts)` and `update(box)`, and is listed in `SCENES` and `CATALOG` in `widgets.js`. They are built once and never re-rendered.
- **Animation:** smooth CSS motion, canvases and 3D transforms each become a layer the TU7000 re-combines on every frame. On that TV, 10 smoothly swimming fish took it from 60 to ~30 fps. The aquarium instead:
  - uses images;
  - moves them with 2D transforms in one-pixel steps from a single 8-per-second timer;
  - stops while the page is scrolled past it.
- **Preview first.** Run `python3 preview/server.py 5178` and open http://localhost:5178:
  - Arrow keys, Enter and Backspace act as the remote.
  - `?widgets=a,b` picks widgets.
  - `?at=2026-12-23T17:30` shows the street scene at that time.
  - The preview proxy only forwards to hosts listed in `ALLOWED`. Keep that list in sync with `config.xml`.
- **Measuring on the TV.** The TV's web inspector is blocked. Make a test build that POSTs timings to a small HTTP server on the computer, adding that server's address as an `<access>` origin in the test build only.
- **Widgets that open an app:** give the widget's `CATALOG` entry an `opens` list of app names. ↑ from Favorites then highlights it, and OK opens the app.
- **New data sources:** add the origin to `config.xml` and to `ALLOWED` in `preview/server.py`. Prefer sources that need no account or API key.
