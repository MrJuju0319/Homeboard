/* Homeboard — service worker.
   Portée volontairement étroite : uniquement les ressources du plugin. Aucune
   donnée d'équipement n'est mise en cache.
   CacheStorage étant partagé par toute l'origine, on ne touche qu'aux caches
   nommés « homeboard-* » : jamais ceux de Jeedom ni d'une autre application. */
var CACHE = 'homeboard-shell-v8';
var PREFIX = 'homeboard-shell-';
var BASE = '/plugins/homeboard/pwa/';
var ASSETS = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].map(function (name) {
	return BASE + 'icons/' + name;
});

/* Identité logique d'une ressource : le paramètre « file » de getResource.php
   distingue le CSS du JS, qui partagent le même chemin. Sans lui, enregistrer
   le JS supprimait le CSS (et inversement) comme « ancienne version ». */
function logicalKey(u) {
	var url = new URL(u);
	return url.pathname + '|' + (url.searchParams.get('file') || '');
}

function putSafe(req, res, wantType) {
	if (!res || !res.ok || res.redirected || res.type === 'opaqueredirect') {
		return Promise.resolve(false);
	}
	/* Contrôle MIME : une page de connexion ou une erreur servie en 200 ne doit
	   pas entrer dans le cache sous l'URL d'un CSS, d'un JS ou du shell. */
	if (wantType) {
		var ct = (res.headers.get('content-type') || '').toLowerCase();
		if (ct.indexOf(wantType) === -1) {
			return Promise.resolve(false);
		}
	}
	var copy = res.clone();
	var logical = logicalKey(req.url);
	return caches.open(CACHE)
		.then(function (c) {
			return c.put(req, copy).then(function () {
				/* Ressources versionnées (?v=filemtime) : une seule version par
				   fichier logique est conservée, les anciennes sont retirées.
				   L'objet Cache reste dans la portée du callback. */
				if (wantType === 'image/png') {
					return null;
				}
				return c.keys().then(function (keys) {
					return Promise.all(keys.map(function (k) {
						if (k.url !== req.url && logicalKey(k.url) === logical) {
							return c.delete(k);
						}
						return null;
					}));
				});
			});
		})
		.then(function () { return true; })
		.catch(function () { return false; });
}

function matchOwn(req) {
	return caches.open(CACHE).then(function (c) { return c.match(req); }).catch(function () { return null; });
}

self.addEventListener('install', function (e) {
	e.waitUntil(Promise.all(ASSETS.map(function (path) {
		var req = new Request(new URL(path, self.location.origin));
		return fetch(req).then(function (res) {
			return putSafe(req, res, 'image/png');
		}).catch(function () { return false; });
	})).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
	e.waitUntil(
		caches.keys().then(function (keys) {
			return Promise.all(keys.map(function (k) {
				if (k.indexOf(PREFIX) === 0 && k !== CACHE) {
					return caches.delete(k);
				}
				return null;
			}));
		}).catch(function () { return null; }).then(function () { return self.clients.claim(); })
	);
});

self.addEventListener('fetch', function (e) {
	if (e.request.method !== 'GET') { return; }
	var url = new URL(e.request.url);
	if (url.origin !== self.location.origin) { return; }

	/* Le HTML contient un état de session et le nom du tableau : réseau uniquement. */
	if (url.pathname === BASE + 'index.php') {
		e.respondWith(fetch(e.request).catch(function () {
			return new Response('<!doctype html><html lang="fr"><meta charset="utf-8">' +
				'<meta name="viewport" content="width=device-width, initial-scale=1">' +
				'<title>Homeboard</title><h1>Hors ligne</h1><p>Vérifie ta connexion puis recharge la page.</p>' +
				'<a href="">Réessayer</a></html>', {
				status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
			});
		}));
		return;
	}
	var file = url.searchParams.get('file');
	var want;
	if (ASSETS.indexOf(url.pathname) !== -1 && !url.search) {
		want = 'image/png';
	} else if (url.pathname === '/core/php/getResource.php' &&
		url.searchParams.getAll('file').length === 1 && /^\d+$/.test(url.searchParams.get('v')) &&
		/^plugins\/homeboard\/desktop\/(css\/homeboard\.css|js\/homeboard\.js)$/.test(file)) {
		want = /\.css$/.test(file) ? 'text/css' : 'javascript';
	} else { return; }
	e.respondWith(matchOwn(e.request).then(function (cached) {
		if (cached) { return cached; }
		return fetch(e.request).then(function (r) {
			e.waitUntil(putSafe(e.request, r, want));
			return r;
		});
	}));
});
