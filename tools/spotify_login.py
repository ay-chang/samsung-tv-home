#!/usr/bin/env python3
"""Sign in to Spotify once, so the TV can show what you're playing.

Run from the app folder:  python3 tools/spotify_login.py [client-id]

Opens Spotify's own page in your browser, where you sign in and agree. This script never
sees your password. It asks only to read what is playing and what you played recently, and
saves the resulting key in spotify-key.js (not committed to git). Then build and install
the app again. Spotify ends the sign-in after six months; run this again when it does.
"""
import base64, hashlib, json, os, re, secrets, sys, time, urllib.error, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = 8888
REDIRECT = 'http://127.0.0.1:%d/callback' % PORT
SCOPES = 'user-read-playback-state user-read-recently-played'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'spotify-key.js')


def saved_client_id():
    try:
        found = re.search(r'"clientId": "([0-9a-f]{32})"', open(OUT).read())
        return found.group(1) if found else ''
    except OSError:
        return ''


def main():
    client = (sys.argv[1] if len(sys.argv) > 1 else saved_client_id() or input('Client ID: ')).strip()
    if not re.fullmatch(r'[0-9a-f]{32}', client):
        sys.exit("That doesn't look like a Client ID (32 letters and digits). Copy it from your app's page on\n"
                 'https://developer.spotify.com/dashboard. The Client Secret is not needed.')

    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    state = secrets.token_urlsafe(16)
    reply = {}

    class Callback(BaseHTTPRequestHandler):
        def do_GET(self):
            url = urllib.parse.urlparse(self.path)
            query = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
            ours = url.path == '/callback' and query.get('state') == state
            if ours:
                reply.update(query)
            text = 'Done. You can close this tab.' if ours and 'code' in query else 'Not signed in. Go back to the terminal.'
            self.send_response(200 if ours else 404)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.end_headers()
            self.wfile.write(text.encode())

        def log_message(self, *args):
            pass

    server = HTTPServer(('127.0.0.1', PORT), Callback)
    server.timeout = 5
    link = 'https://accounts.spotify.com/authorize?' + urllib.parse.urlencode({
        'client_id': client, 'response_type': 'code', 'redirect_uri': REDIRECT, 'scope': SCOPES,
        'state': state, 'code_challenge_method': 'S256', 'code_challenge': challenge})
    print('Opening Spotify in your browser. If it does not open, go to:\n\n' + link + '\n')
    webbrowser.open(link)
    give_up = time.time() + 300
    while not reply and time.time() < give_up:
        server.handle_request()
    server.server_close()
    if 'code' not in reply:
        sys.exit('Not signed in: ' + reply.get('error', 'no answer after 5 minutes') + '.')

    body = urllib.parse.urlencode({'grant_type': 'authorization_code', 'code': reply['code'],
                                   'redirect_uri': REDIRECT, 'client_id': client, 'code_verifier': verifier}).encode()
    try:
        with urllib.request.urlopen('https://accounts.spotify.com/api/token', data=body, timeout=20) as r:
            tokens = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit('Spotify said no (HTTP %d). Check that the app lists %s as a redirect URI.' % (e.code, REDIRECT))

    key = {'clientId': client, 'refreshToken': tokens['refresh_token'], 'made': int(time.time())}
    with os.fdopen(os.open(OUT, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
        f.write('/* Your Spotify sign-in. Keep it private; it is not committed to git. */\n'
                'window.HOME_SPOTIFY = ' + json.dumps(key) + ';\n')
    print('Signed in. Now build and install the app again.')


if __name__ == '__main__':
    main()
