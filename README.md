# Home: a custom home screen for Samsung TVs

Home is a home screen you install on your own Samsung TV. It shows a greeting, a clock, live widgets, your favorite apps as big tiles, and everything else you have installed. It's a plain HTML/CSS/JavaScript app that runs on Tizen, the system Samsung TVs use.

## Features

- **Favorites and app launcher.** Your apps get sharp logos. You can reorder favorites or move apps in and out of them with the remote. Optional tiles for HDMI devices, like a game console, open the TV's input.
- **Widgets.** Pick them with the **Widgets** tile. Four spaces fit across the top, the aquarium and city street take two each, and the subway platform takes three:
  - **Weather:** now and the next few hours ([Open-Meteo](https://open-meteo.com)).
  - **7-day forecast** and **Sun & moon.**
  - **Subway:** live NYC subway arrivals for your stations (MTA's live feeds). NYC only.
  - **Scores:** your teams' live, finished and upcoming games (ESPN).
  - **Markets:** indexes, stocks or crypto with today's chart (Yahoo Finance).
  - **Top stories:** the latest headlines from The New York Times.
  - **Spotify:** the song playing on your account, on any of your devices, or your recent songs when nothing is. The square takes its color from the album cover, and each song gets one of five pixel animations: a record, a cassette, equalizer bars, a cat in headphones or a car at sunset (← → switches while it's highlighted). Favorite artists can have a look of their own, like a friendship bracelet that spells the song. Press ↑ from Favorites to reach it and OK to open Spotify. Needs Spotify Premium and a [one-time sign-in](AGENTS.md#spotify) on your computer.
  - **Aquarium:** a double-width pixel-art fish tank. The fish move in one-pixel steps eight times a second, so the TV stays fast. The lights dim at night.
  - **City street:** a double-width pixel-art block of prewar apartment houses and brownstones. Its light follows the real sun at your weather location, from dawn to night. Neighbors turn their lights on and off, trees change with the seasons, and the moon has its real phase. Set the street sign in `settings.js`, or have an agent draw your own block from photos (see [AGENTS.md](AGENTS.md#your-own-block)); it stays private on your computer.
  - **Subway platform:** a triple-width pixel-art station with a live arrivals board. A train pulls in when a real one is due at your station, and riders get on and off. NYC only.
- **Presets.** Save the whole layout (widgets and favorites) under a name and switch between layouts in a few presses.
- **Made for a budget TV.** It was built and measured on a 2020 Samsung TU7000. Key presses take about 40 ms at 60 fps. Widgets only redraw when you pause on the remote.

Apart from Spotify, none of the data sources need an account or an API key.

## Which TVs it works on

- **Tested:** a 2020 Samsung TU7000 (Tizen 6.0).
- **Should work:** other Samsung TVs from 2018 or later. The code avoids JavaScript newer than ES2015 because older TV browsers can't run it.
- **Other brands:** not as-is. The launcher depends on Samsung's Tizen app APIs, so LG (webOS), Google TV and Roku would need porting. The page itself does run in any desktop browser (see [Preview](#preview-in-a-browser)).

## Set it up with an AI agent (easiest)

Clone this repo, open it in a coding agent such as [Claude Code](https://claude.com/claude-code), and say:

> Set this up on my Samsung TV.

The agent follows [AGENTS.md](AGENTS.md): it installs Samsung's tools, finds your TV, fills in your settings, and builds and installs the app. You'll still do a few things yourself:
- turn on developer mode with the remote;
- sign in to your Samsung account to make the signing certificate;
- agree to the tools' licenses.

Expect about 30–60 minutes the first time.

## Install it on your TV yourself

You need a Mac, Windows or Linux computer on the same network as the TV, and a free Samsung account. [AGENTS.md](AGENTS.md) has more detail and troubleshooting for each step.

To find your TV and check developer mode at any point, run `python3 tools/find_tv.py`.

1. **Install the Tizen Studio CLI**, then use its Package Manager to add the **Samsung TV extension** and the **Samsung Certificate Extension**. On Apple Silicon Macs, Tizen Studio needs Rosetta.
2. **Turn on developer mode on the TV.** Open **Apps**, type `12345` on the remote, switch **Developer mode** on, and enter your computer's IP address. Then restart the TV by unplugging it for a few seconds.
3. **Make a Samsung certificate.** In Tizen Studio's **Certificate Manager**, create a **Samsung** certificate profile for a **TV** and sign in with your Samsung account. Connect to the TV first (`sdb connect <tv-ip>`) so the certificate includes the TV's ID. Samsung certificates last about a year, and the app stops installing after that.
4. **Add your settings.** Copy `settings.example.js` to `settings.js`. Fill in your name, weather location, starting widgets, teams, stocks, favorite apps, and any HDMI devices (like a game console). NYC subway stations are optional. `settings.js` is ignored by git, so it stays on your computer.
5. **Build and install:**

   ```bash
   ./build.sh <your-certificate-profile> <tv-ip>
   ```

   Leave out the TV address to only build `build/Home.wgt`.

### Make it open when the TV turns on

Samsung doesn't let apps replace the real home screen, but this gets close:

1. Turn on **Settings → General → Smart Features → Autorun Last App**, and turn off **Autorun Smart Hub**.
2. In the Samsung home bar, move **Home** to the first spot. Pressing **Home → OK** on the remote then opens it.

## Using it

- **Arrows** move between tiles, and **OK** opens an app.
- **Widgets tile:** choose widgets with **OK**, reorder them with **← →**, and save with **Back**.
- **Presets:** press **↑** from Favorites, or open the **Presets** tile. **OK** switches, **→** renames, updates or deletes a preset, and **+ Save this layout** makes a new one.
- **Customize tile:** add, move or remove favorites.

## Preview in a browser

```bash
python3 preview/server.py 5178
```

Then open http://localhost:5178. The preview uses a demo app list (`preview/demo-apps.js`). The server forwards the widgets' data requests to the same sites the TV app may reach, because some of them don't allow requests from a desktop page.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `style.css` | Page layout and look (1920×1080) |
| `app.js` | App list, favorites, remote navigation, clock |
| `widgets.js` | Widgets, their data sources and the widget picker |
| `presets.js` | Saved layouts and the panel that switches them |
| `aquarium.js`, `street.js`, `platform.js`, `pixels.js` | The animated scenes and their shared pixel-art helpers |
| `settings.example.js` | Personal settings template |
| `AGENTS.md`, `CLAUDE.md` | Step-by-step setup and coding notes for AI agents |
| `tools/find_tv.py` | Finds Samsung TVs on your network and checks developer mode |
| `config.xml` | Tizen app ID, permissions and the sites the app may reach |
| `art/` | App logos (sources in `art/SOURCES.txt`) |
| `build.sh` | Packages, signs and installs the app |
| `preview/` | Desktop preview server and demo app list |

## Privacy

The app only talks to the widgets' data sources. These are listed in `config.xml`, and the TV blocks everything else. The only personal data sent anywhere is the weather coordinates in your settings, which go to Open-Meteo.

## Notes

App logos come from Wikimedia Commons, where they are marked public domain. They are trademarks of their owners and are used here only to label app tiles. This project isn't affiliated with Samsung or any of the apps or data sources it uses.

## License

MIT. See [LICENSE](LICENSE).
