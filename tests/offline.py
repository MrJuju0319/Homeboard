"""Vérifier le vrai service worker sur une origine locale éphémère, sans Jeedom."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright

BASE = '/plugins/homeboard/pwa/'
ASSETS = {BASE + 'icons/' + p.name: ('image/png', p.read_bytes())
          for p in Path('pwa/icons').glob('*.png')}
ASSETS[BASE + 'index.php'] = ('text/html', b'<title>Fixture</title>')
ASSETS[BASE + 'sw.js'] = ('application/javascript', Path('pwa/sw.js').read_bytes())


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        path = self.path.split('?')[0]
        if path not in ASSETS:
            return self.send_error(404)
        mime, data = ASSETS[path]
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.end_headers()
        self.wfile.write(data)


def verify(page, url):
    page.set_default_timeout(10000)
    page.goto(url)
    page.evaluate("""async () => {
        const previous = await caches.open('homeboard-shell-v7');
        await previous.put(location.href, new Response('ancien tableau'));
        await caches.open('other-app');
        await navigator.serviceWorker.register('./sw.js');
    }""")
    page.wait_for_function('!!navigator.serviceWorker.controller')
    page.reload()
    assert page.title() == 'Fixture'
    keys = page.evaluate('caches.keys()')
    assert 'other-app' in keys and 'homeboard-shell-v7' not in keys, keys
    files = page.evaluate("""async () => {
        const name = (await caches.keys()).find(k => k.startsWith('homeboard-shell-'));
        const cache = await caches.open(name);
        return (await cache.keys()).map(req => new URL(req.url).pathname);
    }""")
    assert sorted(files) == sorted(p for p in ASSETS if p.endswith('.png')), files
    page.context.set_offline(True)
    assert page.reload().status == 503
    assert page.locator('h1').inner_text() == 'Hors ligne'
    assert 'ancien tableau' not in page.content()
    page.context.set_offline(False)
    page.locator('a').click()
    page.wait_for_function('document.title === "Fixture"')
    assert page.url == url


with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=which('chromium'))
    try:
        for width, height in [(393, 852), (768, 1024), (1536, 960)]:
            page = browser.new_page(viewport={'width': width, 'height': height})
            verify(page, f'http://127.0.0.1:{server.server_port}{BASE}index.php?b=test')
            page.context.close()
            print(width, height, 'migration cache, hors ligne et reconnexion OK')
    finally:
        browser.close()
        server.shutdown()
