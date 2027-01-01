/* Personal settings for Home. Copy this file to settings.js and change it.
 * settings.js is not committed to git, so your name and location stay private.
 * Every setting is optional: leave one out to use the default shown here. */
window.HOME_SETTINGS = {
  // Shown in the greeting ("Good evening, Sam"). Leave empty for no name.
  name: '',

  // Widgets shown at first, in order: four spaces, aquarium and street take two, platform three. You can change
  // them later with the Widgets tile on the TV. Choices: weather, week, sun, subway (NYC only),
  // scores, markets, headlines, spotify (sign in first: see AGENTS.md), aquarium, street, platform (NYC only).
  widgets: ['weather', 'scores', 'markets', 'headlines'],

  // Name on the green sign in the street widget (letters, digits and spaces; about 9 fit).
  street: 'E 72 ST',

  // The Spotify widget's top line: the Spotify logo and the device that is playing. Spotify asks
  // for its logo wherever song details are shown, so it is on unless you turn it off.
  // looks: the animations beside the cover, a different one for each song.
  // artists: a look of their own for artists you love, e.g. { 'Artist Name': 'bracelet' }. Besides
  // the looks above there are bracelet (its beads spell the song), butterfly and letter.
  spotify: { header: true, looks: ['record', 'cassette', 'bars', 'cat', 'drive'], artists: {} },

  // Favorites row on first run: app names as the TV shows them, or app ids. Apps that
  // aren't installed are skipped. After that, favorites are edited on the TV (Customize).
  favorites: ['Netflix', 'HBO Max', 'YouTube', 'Prime Video', 'Disney+', 'Hulu', 'Apple TV',
    'Peacock TV', 'Paramount+', 'Spotify - Music and Podcasts'],

  // Presets (whole layouts) to start with; make more on the TV with the Presets tile. The one
  // marked current takes the layout on screen at first run. Leave out widgets or favorites to
  // keep the ones on screen, e.g. { name: 'Game day', widgets: ['weather', 'scores', 'markets'] }.
  presets: [{ name: 'Everyday', current: true }],

  // Devices plugged into the TV's HDMI ports, each shown as a tile. Samsung doesn't let
  // apps pick a specific input, so a tile opens the input that was used last.
  inputs: [],

  // Apps listed first in "More apps", in this order (names or ids). Others follow A to Z.
  moreAppsFirst: [],

  // Weather location. Only these coordinates are sent, to Open-Meteo.
  place: { name: 'Midtown', lat: 40.758, lon: -73.985 },
  celsius: false,

  // NYC subway arrivals (MTA live feeds). Stop ids come from the MTA's GTFS stops.txt;
  // the trailing N or S picks the direction. Feeds: nyct%2Fgtfs (1-7, S),
  // nyct%2Fgtfs-ace, nyct%2Fgtfs-bdfm, nyct%2Fgtfs-g, nyct%2Fgtfs-jz, nyct%2Fgtfs-l,
  // nyct%2Fgtfs-nqrw.
  // If the line starts one stop before yours, times can run a minute late, because the MTA's
  // timetable pads that ride. Add firstRide with the real ride in seconds, e.g. firstRide: 45.
  subway: {
    title: 'Downtown',
    stations: [
      { name: 'Times Sq · 42 St', stop: 'R16S', routes: ['N', 'Q'], feed: 'nyct%2Fgtfs-nqrw' },
      { name: 'Times Sq · 42 St', stop: '127S', routes: ['1', '2'], feed: 'nyct%2Fgtfs' }
    ]
  },

  // Teams for the Scores widget: ESPN league path and team abbreviation.
  teams: [
    { league: 'basketball/nba', abbr: 'ny', name: 'Knicks' },
    { league: 'hockey/nhl', abbr: 'nyr', name: 'Rangers' },
    { league: 'football/nfl', abbr: 'nyg', name: 'Giants' },
    { league: 'football/nfl', abbr: 'nyj', name: 'Jets' },
    { league: 'baseball/mlb', abbr: 'nyy', name: 'Yankees' },
    { league: 'baseball/mlb', abbr: 'nym', name: 'Mets' }
  ],

  // Markets widget: Yahoo Finance symbol and display name.
  markets: [['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^DJI', 'Dow'], ['BTC-USD', 'Bitcoin']]
};
