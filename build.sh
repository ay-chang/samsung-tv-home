#!/bin/bash
# Build and sign Home, and install it on your TV if you give its IP address.
# Usage: ./build.sh <certificate-profile> [tv-ip]
# Needs the Tizen Studio CLI (set TIZEN_HOME if it isn't in ~/tizen-studio).
set -e
PROFILE="$1"
TV="$2"
if [ -z "$PROFILE" ]; then
  echo "Usage: ./build.sh <certificate-profile> [tv-ip]"
  exit 1
fi

TIZEN_HOME="${TIZEN_HOME:-$HOME/tizen-studio}"
TIZEN="$TIZEN_HOME/tools/ide/bin/tizen"
SDB="$TIZEN_HOME/tools/sdb"
cd "$(dirname "$0")"

# Only the files the TV needs go into the package.
rm -rf build
mkdir build
cp config.xml index.html style.css app.js widgets.js pixels.js aquarium.js street.js platform.js spotify.js presets.js icon.png build/
cp -R art build/art
if [ -f settings.js ]; then
  cp settings.js build/
else
  echo "No settings.js, so the defaults are used (see settings.example.js)."
  echo "/* No personal settings: defaults are used. */" > build/settings.js
fi

if [ -f block.js ]; then cp block.js build/; else echo "/* No block of your own: the built-in street is used. */" > build/block.js; fi
if [ -f spotify-key.js ]; then cp spotify-key.js build/; else echo "/* Not signed in to Spotify (tools/spotify_login.py). */" > build/spotify-key.js; fi

cd build
"$TIZEN" package -t wgt -s "$PROFILE" -- "$PWD"
echo "Built build/Home.wgt"

if [ -n "$TV" ]; then
  "$SDB" connect "$TV"
  "$TIZEN" install -n Home.wgt -s "$TV:26101"
  "$TIZEN" run -p HmBase0001.HomeBase -s "$TV:26101"
fi
