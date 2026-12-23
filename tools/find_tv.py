#!/usr/bin/env python3
"""Find Samsung TVs on this computer's local network and show whether developer mode is on.

Samsung TVs answer a read-only info request at http://<tv>:8001/api/v2/. This script asks
every address in this computer's /24 subnet and prints what each TV reports. It changes
nothing on the TV.

    python3 tools/find_tv.py            # scan this computer's subnet
    python3 tools/find_tv.py 10.0.0.42  # ask one address
"""
import json
import socket
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor


def local_ip():
    # Opening a UDP socket sends nothing; it only picks the interface used to reach that address.
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.0.2.1', 80))
        return s.getsockname()[0]
    finally:
        s.close()


def ask(ip):
    try:
        with urllib.request.urlopen('http://%s:8001/api/v2/' % ip, timeout=1.5) as r:
            d = json.load(r).get('device', {})
    except Exception:
        return None
    return {
        'ip': ip,
        'name': d.get('name'),
        'model': d.get('modelName'),
        'os': d.get('OS'),
        'power': d.get('PowerState'),
        'developerMode': d.get('developerMode') == '1',
        'developerIP': d.get('developerIP'),
    }


def main():
    me = local_ip()
    targets = sys.argv[1:] or ['%s.%d' % (me.rsplit('.', 1)[0], i) for i in range(1, 255)]
    with ThreadPoolExecutor(max_workers=64) as pool:
        tvs = [t for t in pool.map(ask, targets) if t]
    print('This computer: %s' % me)
    if not tvs:
        print('No Samsung TV answered. Is it on, and on the same network?')
        return 1
    for tv in tvs:
        print(json.dumps(tv))
        if not tv['developerMode']:
            print('  developer mode is off')
        elif tv['developerIP'] != me:
            print('  developer mode points at %s, not this computer (%s)' % (tv['developerIP'], me))
        else:
            print('  ready: developer mode points at this computer')
    return 0


if __name__ == '__main__':
    sys.exit(main())
