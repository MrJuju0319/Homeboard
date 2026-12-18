/* Homeboard — service worker.
   Portée volontairement étroite : uniquement les ressources du plugin. Aucune
   donnée d'équipement n'est mise en cache.
   CacheStorage étant partagé par toute l'origine, on ne touche qu'aux caches
   nommés « homeboard-* » : jamais ceux de Jeedom ni d'une autre application. */
var CACHE = 'homeboard-shell-v7';
var PREFIX = 'homeboard-';

/* Seules des ressources statiques sont précachées. Le shell PHP n'est jamais
   précaché : une réponse de page de connexion (session expirée) ou une erreur
   PHP se retrouverait sinon servie hors ligne à la place du tableau de bord. */
var ASSETS = [
	'./icons/icon-192.png',
	'./icons/icon-512.png'
];

/* Une réponse redirigée (session Jeedom expirée → page de login), en erreur, ou
   d'un autre type que celui attendu ne doit JAMAIS entrer dans le cache.
   La promesse est retournée : l'appelant la passe à waitUntil(), sinon le
   service worker peut être arrêté avant que l'écriture soit terminée. */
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
				if (!wantType || wantType === 'text/html') {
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
	return caches.open(CACHE).then(function (c) { return c.match(req); });
}

self.addEventListener('install', function (e) {
	e.waitUntil(
		caches.open(CACHE).then(function (c) {
			return Promise.all(ASSETS.map(function (u) {
				return c.add(u).catch(function () { return null; });
			}));
		}).then(function () { return self.skipWaiting(); })
	);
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
		}).then(function () { return self.clients.claim(); })
	);
});

self.addEventListener('fetch', function (e) {
	if (e.request.method !== 'GET') { return; }
	var url = new URL(e.request.url);
	if (url.origin !== self.location.origin) { return; }

	/* Données dynamiques : jamais de cache */
	if (url.pathname.indexOf('/core/ajax/') !== -1) { return; }

	var inPlugin = url.pathname.indexOf('/plugins/homeboard/') === 0;
	/* Seuls les deux fichiers de l'application sont mis en cache par cette
	   voie : un paramètre forgé ne peut pas y faire entrer autre chose. */
	var hbFile = url.searchParams.get('file') || '';
	var isPluginAsset = url.pathname.indexOf('/core/php/getResource.php') === 0 &&
		/^plugins\/homeboard\/desktop\/(css\/homeboard\.css|js\/homeboard\.js)$/.test(hbFile);

	/* Hors périmètre du plugin : on laisse passer sans intercepter. */
	if (!inPlugin && !isPluginAsset) { return; }

	/* CSS/JS du plugin, versionnés par ?v=filemtime : cache d'abord */
	if (isPluginAsset) {
		e.respondWith(
			matchOwn(e.request).then(function (m) {
				if (m) { return m; }
				return fetch(e.request).then(function (r) {
					var want = /\.css$/.test(hbFile) ? 'text/css' : 'javascript';
					e.waitUntil(putSafe(e.request, r, want));
					return r;
				});
			})
		);
		return;
	}

	/* Seule l'entrée de l'application (pwa/index.php) est conservée comme
	   secours hors ligne : les autres pages PHP du plugin ne sont pas mises
	   en cache. */
	if (/\.php$/.test(url.pathname)) {
		var shell = url.pathname === '/plugins/homeboard/pwa/index.php';
		e.respondWith(
			fetch(e.request).then(function (r) {
				if (shell) { e.waitUntil(putSafe(e.request, r, 'text/html')); }
				return r;
			}).catch(function () {
				return matchOwn(e.request).then(function (m) {
					return m || Response.error();
				});
			})
		);
		return;
	}

	/* Statique du plugin (icônes) : cache d'abord. */
	e.respondWith(
		matchOwn(e.request).then(function (m) {
			if (m) { return m; }
			return fetch(e.request).then(function (r) {
				var ct = (r.headers.get('content-type') || '').toLowerCase();
				if (ct.indexOf('image/') === 0) { e.waitUntil(putSafe(e.request, r, 'image/')); }
				return r;
			});
		})
	);
});
