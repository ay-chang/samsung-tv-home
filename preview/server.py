"""Preview server for Home in a desktop browser (not used on the TV).

Serves the app folder and forwards widget data requests through /proxy?u=<url>,
because some data sources don't send the CORS headers a desktop browser needs.
The TV app reads them directly. Only the hosts the TV app may reach are forwarded.
Run from the app folder:  python3 preview/server.py 5178
"""
import os, sys, urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

ALLOWED = {'api.open-meteo.com', 'api-endpoint.mta.info',
           'site.api.espn.com', 'a.espncdn.com', 'query1.finance.yahoo.com', 'query2.finance.yahoo.com',
           'rss.nytimes.com'}
# Identify as the TV does: some sources turn away desktop-looking requests.
TV_AGENT = ('Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) '
            '76.0.3809.146/6.0 TV Safari/537.36')


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if 'spotify-key' in unquote(self.path):  # your sign-in: other sites in the browser could ask for it
            self.send_error(404)
            return
        if not self.path.startswith('/proxy?'):
            return super().do_GET()
        url = parse_qs(urlparse(self.path).query).get('u', [''])[0]
        u = urlparse(url)
        if u.scheme != 'https' or u.hostname not in ALLOWED:
            self.send_error(403, 'host not allowed')
            return
        try:
            req = urllib.request.Request(url, headers={'User-Agent': TV_AGENT})
            with urllib.request.urlopen(req, timeout=15) as r:
                body, ctype = r.read(), r.headers.get('Content-Type', 'application/octet-stream')
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:
            self.send_error(502, str(e)[:200])


if __name__ == '__main__':
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5178
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
