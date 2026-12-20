/* =========================================================================
   Homeboard — application (vanilla JS, aucun build, aucune dépendance)
   ========================================================================= */
(function () {
	'use strict';

	var root = null;
	var API = null;
	var CFG_URL = '';
	var EXIT_URL = '';
	/* Comme l'administration, une nouvelle exécution du script doit pouvoir
	   détruire celle qui l'a précédée : sans cela deux vues attachées au même
	   document continuaient d'écrire dans le DOM (résumé, tuiles) après le
	   remplacement de #hb-root. */
	var INSTANCE_KEY = '__homeboardInstance';
	/* Propriétaire des classes plein écran posées par homeboard.live.js :
	   l'ancienne instance encore détruite ne doit pas retirer celles de la
	   vue qui vient de s'installer. */
	var LIVE_KEY = '__homeboardLiveRoot';

	/* ------------------------------------------------------------------ */
	/*  Icônes (viewBox 24x24, trait unique => alignement constant)        */
	/* ------------------------------------------------------------------ */

	var ICONS = {
		home: '<path d="M3 10.2 12 3l9 7.2V21a1 1 0 0 1-1 1h-5.5v-6.5h-5V22H4a1 1 0 0 1-1-1z"/>',
		sofa: '<path d="M5 11V7.5A1.5 1.5 0 0 1 6.5 6h11A1.5 1.5 0 0 1 19 7.5V11"/><path d="M3 11.5a2 2 0 0 1 2 2V15h14v-1.5a2 2 0 1 1 4 0V18a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-4.5a2 2 0 0 1 2-2z"/>',
		bed: '<path d="M3 20V8"/><path d="M3 12h18v8"/><path d="M21 20v-4"/><path d="M7 12V9.5h5V12"/>',
		kitchen: '<path d="M6 3v8a2 2 0 0 0 4 0V3"/><path d="M8 11v10"/><path d="M17 3c-1.4 2-2 4-2 6s.6 3.5 2 3.5 2-1.5 2-3.5-.6-4-2-6z"/><path d="M17 12.5V21"/>',
		bath: '<path d="M3 12h18v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M6 12V6.5A2.5 2.5 0 0 1 11 6.5"/><path d="M7 19.5 6 22"/><path d="M17 19.5 18 22"/>',
		garage: '<path d="M3 21V9.5L12 3l9 6.5V21"/><path d="M7 21v-7h10v7"/><path d="M7 17.5h10"/>',
		garden: '<path d="M12 21v-7"/><path d="M12 14c-4.4 0-8-3.6-8-8 4.4 0 8 3.6 8 8z"/><path d="M12 14c0-4.4 3.6-8 8-8 0 4.4-3.6 8-8 8z"/>',
		light: '<path d="M9 17h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3z"/>',
		lamp: '<path d="M8 3h8l3 8H5z"/><path d="M12 11v7"/><path d="M9 21h6"/>',
		plug: '<path d="M9 2v5"/><path d="M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-6 6 6 6 0 0 1-6-6z"/><path d="M12 17v5"/>',
		thermometer: '<path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z"/>',
		shutter: '<path d="M3 4h18"/><path d="M4 4v16"/><path d="M20 4v16"/><path d="M4 9h16"/><path d="M4 14h16"/>',
		camera: '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h3L9.5 4h5L16.5 7h3A1.5 1.5 0 0 1 21 8.5v10A1.5 1.5 0 0 1 19.5 20h-15A1.5 1.5 0 0 1 3 18.5z"/><circle cx="12" cy="13" r="3.6"/>',
		sensor: '<path d="M20.5 16.5a9 9 0 1 0-17 0"/><path d="M12 14l3.8-3.8"/>',
		power: '<path d="M18.4 7.2a8.5 8.5 0 1 1-12.8 0"/><path d="M12 3v8"/>',
		water: '<path d="M12 3s6 6.4 6 10.5a6 6 0 0 1-12 0C6 9.4 12 3 12 3z"/>',
		tv: '<rect x="2" y="7" width="20" height="12" rx="2"/><path d="M8 3l4 4 4-4"/>',
		office: '<path d="M3 8h18"/><path d="M6 8v13"/><path d="M18 8v13"/><path d="M3 13h18"/>',
		child: '<circle cx="12" cy="11" r="8"/><path d="M9 10h.01"/><path d="M15 10h.01"/><path d="M9.5 14.5s1 1.3 2.5 1.3 2.5-1.3 2.5-1.3"/>',
		stairs: '<path d="M3 20h4v-4h4v-4h4V8h4V4"/>',
		pool: '<path d="M2 15c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 20c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M8 11V6a2 2 0 0 1 4 0"/><path d="M16 11V6a2 2 0 0 1 4 0"/>',
		scene: '<path d="M12 3l1.9 4.7L18.6 9.6l-4.7 1.9L12 16.2l-1.9-4.7L5.4 9.6l4.7-1.9z"/><path d="M18 16l.9 2.2 2.1.8-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.8z"/>',
		fan: '<circle cx="12" cy="12" r="2"/><path d="M12 10c0-3 1-7 4-7 2 0 3 2 3 4 0 2-2 3-5 3z"/><path d="M14 12c3 0 7 1 7 4 0 2-2 3-4 3-2 0-3-2-3-5z"/><path d="M12 14c0 3-1 7-4 7-2 0-3-2-3-4 0-2 2-3 5-3z"/><path d="M10 12c-3 0-7-1-7-4 0-2 2-3 4-3 2 0 3 2 3 5z"/>',
		car: '<path d="M5 17h14"/><path d="M6.5 17V13l1.8-4.2A2 2 0 0 1 10.1 7.5h3.8a2 2 0 0 1 1.8 1.3L17.5 13v4"/><path d="M4 13h16"/><circle cx="8" cy="17.5" r="1.5"/><circle cx="16" cy="17.5" r="1.5"/>',
		chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
		play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
		search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
		sliders: '<path d="M4 7h9"/><path d="M17 7h3"/><circle cx="15" cy="7" r="2"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="9" cy="17" r="2"/>',
		gear: '<path d="M4 7h9M17 7h3M4 17h4M12 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
		shrink: '<path d="M9 3v6H3"/><path d="M3 9l6-6"/><path d="M15 21v-6h6"/><path d="M21 15l-6 6"/>',
		close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
		install: '<path d="M12 3v11"/><path d="M8 10l4 4 4-4"/><path d="M4 17v3h16v-3"/>',
		sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
	};

	var MODE_LABELS = {
		heat: 'Chauffage', cool: 'Clim', arret: 'Arrêt', off: 'Arrêt', auto: 'Auto',
		eco: 'Éco', comfort: 'Confort', confort: 'Confort', absence: 'Absence',
		frost: 'Hors gel', boost: 'Boost', dry: 'Déshumidifier', fan: 'Ventilation'
	};

	/* ------------------------------------------------------------------ */
	/*  État local                                                         */
	/* ------------------------------------------------------------------ */

	var S = {
		rooms: [],
		favorites: [],
		charts: [],
		home: { homeName: 'Maison', showClock: 1, refresh: 3 },
		active: 'all',
		values: {},
		tiles: {},
		pending: {},
		dragging: false,
		polling: false,
		timer: null,
		installEvent: null,
		sheet: null,
		sparks: {},
		sparkTs: {},
		detailCharts: {},
		favById: {},
		locked: false,
		abort: null,
		wakeTimer: null,
		listeners: [],
		/* Racine montée par cette instance, voile de verrou qu'elle a créé et
		   observateur de retrait : chacun reste local à l'instance. */
		root: null,
		lockEl: null,
		guard: null
	};

	/* Préférences d'affichage : conservées dans le navigateur, donc propres à
	   chaque appareil. La tablette du salon et le téléphone peuvent avoir des
	   réglages différents sans rien stocker côté Jeedom. */
	var PREF_KEY = 'hb:prefs';
	var PREFS = { density: 'normal', widgets: 1, sections: 1, screen: 0 };
	/* Un seul objet de verrou d'écran (préférence « Écran allumé » ou mode
	   mural) avec une demande en cours partagée : deux requêtes simultanées
	   ne peuvent plus se marcher dessus. */
	var wake = { lock: null, pending: false };

	/* ------------------------------------------------------------------ */
	/*  Utilitaires                                                        */
	/* ------------------------------------------------------------------ */

	function esc(s) {
		return String(s === null || s === undefined ? '' : s)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
	}

	function svg(name, cls) {
		var d = ICONS[name] || ICONS.sensor;
		return '<svg class="hb-i ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
			'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
	}

	/* Écouteurs globaux et de racine suivis pour être retirés à la
	   destruction de la vue (navigation Jeedom sans rechargement). */
	function listen(target, type, fn, opts) {
		if (!target) { return; }
		target.addEventListener(type, fn, opts);
		S.listeners.push({ target: target, type: type, fn: fn, opts: opts });
	}

	function api(params, method) {
		if (!alive()) {
			return Promise.reject(new Error(S.locked ? 'Session verrouillée' : 'Application fermée'));
		}
		var qs = Object.keys(params).map(function (k) {
			return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
		}).join('&');
		var opts = { credentials: 'same-origin', cache: 'no-store' };
		var ctrl = ('AbortController' in window) ? new AbortController() : null;
		var timer = null;
		var abortSignal = S.abort && S.abort.signal ? S.abort.signal : null;
		var onAbort = null;
		if (abortSignal) {
			if (abortSignal.aborted) {
				return Promise.reject(new Error('Application fermée'));
			}
			if (ctrl) {
				onAbort = function () { try { ctrl.abort(); } catch (e) {} };
				abortSignal.addEventListener('abort', onAbort);
			}
		}
		if (ctrl) {
			opts.signal = ctrl.signal;
			/* Une requête qui ne revient jamais laissait S.polling à true :
			   plus aucun rafraîchissement ensuite. 12 s, puis on abandonne. */
			timer = setTimeout(function () { ctrl.abort(); }, 12000);
		}
		var url = API;
		if ((method || 'GET').toUpperCase() === 'POST') {
			/* Les actions d'écriture passent en POST : Jeedom (ajax::init)
			   refuse une mutation demandée en GET. */
			opts.method = 'POST';
			opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
			opts.body = qs;
		} else {
			url = API + (API.indexOf('?') >= 0 ? '&' : '?') + qs;
		}
		var done = function () {
			if (timer) { clearTimeout(timer); timer = null; }
			if (onAbort && abortSignal) { abortSignal.removeEventListener('abort', onAbort); }
			onAbort = null;
		};
		return fetch(url, opts)
			.then(function (r) {
				/* Aucune réponse d'une instance remplacée ne doit être traitée,
				   y compris les erreurs HTTP : ni verrouillage, ni purge, ni
				   voile sur la vue qui l'a remplacée. */
				if (!alive()) {
					throw new Error(S.locked ? 'Session verrouillée' : 'Application fermée');
				}
				if (r.status === 401 || r.status === 403 || r.status === 503) {
					var e1 = new Error(r.status === 503
						? 'Service indisponible (503) — migration en cours, réessaie plus tard'
						: 'Session expirée ou droits insuffisants — recharge la page');
					e1.session = true;
					lockSession(e1.message);
					throw e1;
				}
				if (!r.ok) { throw new Error('Erreur HTTP ' + r.status); }
				var ct = r.headers.get('Content-Type') || '';
				if (ct.indexOf('json') === -1) {
					/* Jeedom renvoie la page de login en HTML quand la session
					   a expiré : le dire clairement plutôt qu'une erreur JSON. */
					var e2 = new Error('Réponse inattendue (session expirée ?) — recharge la page');
					e2.session = true;
					lockSession(e2.message);
					throw e2;
				}
				return r.json().then(null, function (e) { done(); throw e; });
			})
			.then(function (j) {
				done();
				/* Réponse arrivée après le verrouillage (session expirée ou
				   droits retirés pendant la requête) : elle ne doit jamais
				   réinjecter de mesure dans les modèles. */
				if (S.locked || S.dead || !alive()) {
					/* Réponse tardive d'une instance remplacée : elle est
					   rejetée avant de toucher au moindre modèle ou au DOM. */
					throw new Error(S.locked ? 'Session verrouillée' : 'Application fermée');
				}
				if (!j || j.state !== 'ok') {
					var jm = (j && j.result) ? String(j.result) : 'Erreur API';
					var je = new Error(jm);
					/* 401/403 mais aussi 503 : un refus de migration est un
					   refus métier, pas une panne passagère. Il suspend
					   l'interface et purge les mesures comme les droits
					   retirés, sinon l'écran continue d'afficher des
					   rattachements partiels derrière une interface active. */
					if (/^(401|403|503)/.test(jm)) {
						je.session = true;
						lockSession(jm);
					}
					throw je;
				}
				return j.result;
			}, function (e) {
				done();
				if (e && e.name === 'AbortError') {
					throw new Error('Délai dépassé — le tableau de bord ne répond pas');
				}
				throw e;
			});
	}

	/* Instance encore à l'écran : non détruite, non verrouillée et toujours
	   propriétaire de la racine #hb-root. Une racine différemment identifiée
	   (même identifiant, nouveau nœud) invalide l'instance et la détruit. */
	function alive() {
		if (S.dead || S.locked) { return false; }
		if (S.root && document.getElementById('hb-root') !== S.root) {
			destroy();
			return false;
		}
		return true;
	}

	/* Session expirée ou droits retirés : plus de polling, plus de valeurs à
	   l'écran (tablette partagée), un voile qui invite à se reconnecter. */
	function lockSession(msg) {
		if (S.locked) { return; }
		/* Une instance détrônée refuse de verrouiller : le voile et la purge
		   appartiennent à la vue active, jamais à celle qui l'a précédée. */
		if (!alive()) { return; }
		S.locked = true;
		/* Le maintien d'écran n'a plus lieu d'être : on relâche le verrou
		   d'écran déjà accordé (mode mural ou préférence « Écran allumé »). */
		syncAwake();
		clearInterval(S.timer);
		S.timer = null;
		clearInterval(S.clockTimer);
		S.clockTimer = null;
		clearInterval(wall.clockTimer);
		wall.clockTimer = null;
		clearInterval(wall.driftTimer);
		wall.driftTimer = null;
		clearTimeout(wall.timer);
		wall.timer = null;
		if (S.wakeTimer) { clearTimeout(S.wakeTimer); S.wakeTimer = null; }
		if (S.press && S.press.timer) { clearTimeout(S.press.timer); S.press.timer = null; }
		if (typeof flashTimers !== 'undefined' && flashTimers) {
			Object.keys(flashTimers).forEach(function (k) { clearTimeout(flashTimers[k]); delete flashTimers[k]; });
		}
		/* Annule les requêtes en vol. Les réponses tardives sont en plus
		   rejetées par api() car certains navigateurs peuvent résoudre une
		   requête déjà partie malgré l'abandon. */
		if (S.abort) { try { S.abort.abort(); } catch (e) {} S.abort = null; }
		/* Purge tous les modèles qui contiennent une mesure : valeurs,
		   tuiles, pièces, favoris, graphiques et historiques secondaires. */
		S.values = {};
		S.pending = {};
		S.detailCharts = {};
		S.sparks = {};
		S.sparkTs = {};
		S.tiles = {};
		S.rooms = [];
		S.favorites = [];
		S.favById = {};
		S.charts = [];
		S.active = 'all';
		S.dragging = false;
		S.polling = false;
		if (wall.el && wall.el.parentNode) { wall.el.parentNode.removeChild(wall.el); }
		wall.el = null;
		wall.asleep = false;
		document.body.classList.remove('hb-asleep', 'hb-noscroll');
		if (S.sheet) { closeSheet(); }
		closeSearch();
		closePrefs();
		/* Le DOM ne doit garder aucune ancienne mesure lisible derrière le
		   voile (tablette partagée, lecteur d'écran, inspection). */
		if (sectionsEl) { sectionsEl.innerHTML = ''; }
		var sum = document.getElementById('hb-summary');
		if (sum) { sum.textContent = ''; }
		/* L'interface sous-jacente devient inerte : plus de focus, de clic
		   ni de raccourci sur les tuiles derrière le voile. */
		if (root) {
			root.setAttribute('inert', '');
			root.setAttribute('aria-hidden', 'true');
		}
		if (document.getElementById('hb-locked')) { return; }
		var ov = document.createElement('div');
		ov.id = 'hb-locked';
		S.lockEl = ov;
		ov.className = 'hb-locked';
		ov.setAttribute('role', 'alert');
		ov.innerHTML = '<div class="hb-locked__box">' + esc(msg || 'Session expirée — reconnecte-toi à Jeedom') +
			'<br><button type="button" class="hb-locked__btn">Se reconnecter</button></div>';
		document.body.appendChild(ov);
		var btn = ov.querySelector('.hb-locked__btn');
		if (btn) { btn.addEventListener('click', function () { location.reload(); }); }
		if (btn) { try { btn.focus(); } catch (e) {} }
	}

	function toast(msg) {
		var t = document.createElement('div');
		t.className = 'hb-toast';
		t.textContent = msg;
		document.body.appendChild(t);
		setTimeout(function () { t.classList.add('is-out'); }, 2200);
		setTimeout(function () { if (t.parentNode) { t.parentNode.removeChild(t); } }, 2700);
	}

	function val(id) { return id && S.values[id] ? S.values[id] : null; }

	/* Une valeur absente n'est pas un zéro : tant qu'aucune mesure n'est
	   arrivée, la tuile ne doit pas annoncer « Éteinte ». */
	function isUnknown(id) {
		var v = val(id);
		return !v || v.value === null || v.value === undefined || v.value === '';
	}

	/* Âge de la dernière mesure. Affiché seulement sur les mesures, et
	   seulement au-delà de dix minutes pour ne pas encombrer. Une mesure
	   d'ambiance (température, humidité) est censée remonter régulièrement :
	   passé deux heures, elle est marquée comme périmée. Une puissance ou un
	   état ne changent que si l'appareil change, donc leur âge reste
	   informatif et n'est jamais signalé comme anormal. */
	function ageLabel(v) {
		if (!v || !v.ts) { return ''; }
		var s = Math.floor(Date.now() / 1000) - Number(v.ts);
		if (!isFinite(s) || s < 600) { return ''; }
		var txt;
		if (s < 3600) {
			txt = 'il y a ' + Math.round(s / 60) + ' min';
		} else if (s < 86400) {
			txt = 'il y a ' + Math.floor(s / 3600) + ' h';
		} else {
			txt = 'il y a ' + Math.floor(s / 86400) + ' j';
		}
		return isStale(v) ? 'périmé · ' + txt : txt;
	}

	function isStale(v) {
		if (!v || !v.ts || !Number(v.periodic)) { return false; }
		var s = Math.floor(Date.now() / 1000) - Number(v.ts);
		return isFinite(s) && s > 7200;
	}

	function num(v) {
		if (v === null || v === undefined || v === '') { return null; }
		var n = parseFloat(String(v).replace(',', '.'));
		return isNaN(n) ? null : n;
	}

	function fmt(n, dec) {
		if (n === null || n === undefined) { return '—'; }
		var d = (dec === undefined) ? ((Math.abs(n - Math.round(n)) < 0.05) ? 0 : 1) : dec;
		return Number(n).toFixed(d).replace('.', ',');
	}

	/* Dernier cran réellement atteignable pour un pas donné — même règle que
	   homeboardPure::alignMax() côté serveur. Sans elle, la légende du curseur
	   annonce une borne que le doigt ne peut jamais atteindre. */
	function alignedMax(min, max, step) {
		if (!(step > 0) || !(max > min)) { return max; }
		/* +1e-9 comme côté PHP : 20..20,2 pas 0,1 donne 1,999999999999993 en
		   virgule flottante, et sans tolérance la borne perdait un cran. */
		return Math.round((min + Math.floor((max - min) / step + 1e-9) * step) * 10000) / 10000;
	}

	/* Nombre de décimales utiles d'un pas (0,5 → 1 ; 0,25 → 2 ; 1 → 0). */
	function stepDec(step) {
		var t = String(step);
		if (t.indexOf('e-') >= 0) { return Math.min(4, Number(t.split('e-')[1]) || 0); }
		var pt = t.split('.')[1] || '';
		return Math.min(4, pt.length);
	}

	/* Précision d'une consigne : au moins une décimale, davantage si le
	   minimum ou le pas en exigent (min 5,25 + pas 0,5 → deux décimales,
	   sinon 20,25 s'affichait 20,3). */
	function setpointDec(min, step) {
		var m = Number(min);
		return Math.max(1, stepDec(isFinite(m) ? m : 0), stepDec(Number(step) || 0.5));
	}

	function tileState(t) {
		var c = t.caps || {};
		var id = c.state || (t.state && t.state.id);
		var v = val(id);
		return v || t.state || null;
	}

	/* Pourcentage de luminosité sur la plage réelle de la commande (0–254 sur
	   certains variateurs) : la tuile et la feuille affichent le même chiffre. */
	function briPct(t, value) {
		var c = (t && t.caps) || {};
		var bmin = num(c.briMin); if (bmin === null) { bmin = 0; }
		var bmax = num(c.briMax); if (bmax === null) { bmax = 100; }
		if (bmax <= bmin) { return 0; }
		return Math.max(0, Math.min(100, Math.round((Number(value) - bmin) / (bmax - bmin) * 100)));
	}

	function isOn(t) {
		if (t.kind === 'light' || t.kind === 'switch' || t.kind === 'shutter') {
			var st = tileState(t);
			/* Booléen normalisé par le serveur (true, « on », 1, 0.3…) : même
			   lecture que le libellé affiché. */
			if (st && typeof st.on === 'boolean') { return st.on; }
			var n = num(st ? st.value : null);
			return n !== null && n > 0;
		}
		return false;
	}

	function modeLabel(name) {
		var n = String(name || '').trim();
		if (!n) { return ''; }
		/* On essaie le nom complet avant de couper : « Mode Hors Gel » ne doit
		   pas devenir « Gel ». */
		var full = MODE_LABELS[n.toLowerCase()];
		if (full) { return full; }
		var w = n.split(/\s+/);
		var k = w[w.length - 1].toLowerCase();
		/* Libellé inconnu : garder le nom complet plutôt que le dernier mot. */
		return MODE_LABELS[k] || n;
	}

	/* Comparaison tolérante des libellés de mode (accents, casse, préfixes
	   « Mode » / « État ») : la commande peut s'appeler « Mode Hors Gel » alors
	   que l'état affiché est « Hors gel ». */
	function normTxt(s) {
		return String(s === null || s === undefined ? '' : s)
			.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
			.replace(/[^a-z0-9]+/g, ' ')
			.trim();
	}

	/* Normalisation réservée à la comparaison des modes de thermostat : là
	   seulement on retire « mode » / « état » du libellé. La recherche garde
	   ces mots (une requête « Mode » ne doit pas devenir une chaîne vide). */
	function normMode(s) {
		return normTxt(s).replace(/\b(mode|state|etat)\b/g, '').replace(/\s+/g, ' ').trim();
	}

	function hhmm(ts) {
		return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
	}

	/* Retour haptique léger (Android ; ignoré silencieusement ailleurs) */
	function haptic(ms) {
		if (navigator.vibrate) {
			try { navigator.vibrate(ms || 10); } catch (e) { /* noop */ }
		}
	}

	/* ------------------------------------------------------------------ */
	/*  Interface : structure                                              */
	/* ------------------------------------------------------------------ */

	var navEl, navList, headEl, sectionsEl;

	function loadPrefs() {
		try {
			var raw = window.localStorage.getItem(PREF_KEY);
			var p = raw ? JSON.parse(raw) : null;
			if (p && typeof p === 'object') {
				if (p.density === 'compact' || p.density === 'normal' || p.density === 'large') {
					PREFS.density = p.density;
				}
				['widgets', 'sections', 'screen'].forEach(function (k) {
					if (p[k] !== undefined) { PREFS[k] = Number(p[k]) ? 1 : 0; }
				});
			}
		} catch (e) {
			/* Stockage refusé (navigation privée) : on garde les valeurs par défaut. */
		}
	}

	function savePrefs() {
		try { window.localStorage.setItem(PREF_KEY, JSON.stringify(PREFS)); } catch (e) {}
		applyPrefs();
	}

	function applyPrefs() {
		var b = document.body;
		b.classList.toggle('hb-d-compact', PREFS.density === 'compact');
		b.classList.toggle('hb-d-large', PREFS.density === 'large');
		b.classList.toggle('hb-no-widgets', !Number(PREFS.widgets));
		b.classList.toggle('hb-no-sections', !Number(PREFS.sections));
		syncAwake();
	}

	/* Écran maintenu allumé : le navigateur n'accorde le verrou qu'après un geste
	   de l'utilisateur, d'où l'appel depuis le premier appui. Sur une tablette
	   murale, c'est la différence entre un tableau vivant et un écran noir. */
	function awakeNeeded() {
		if (document.hidden || S.dead || S.locked) { return false; }
		return !!Number(PREFS.screen) || !!(S.home && Number(S.home.wallMode));
	}

	/* Point d'entrée unique du verrou d'écran. */
	function syncAwake() {
		if (!('wakeLock' in navigator)) { return; }
		if (!awakeNeeded()) {
			if (wake.lock && wake.lock.release) { try { wake.lock.release(); } catch (e) {} }
			wake.lock = null;
			return;
		}
		if (wake.lock || wake.pending) { return; }
		wake.pending = true;
		navigator.wakeLock.request('screen').then(function (l) {
			wake.pending = false;
			if (!awakeNeeded()) { try { l.release(); } catch (e) {} return; }
			wake.lock = l;
			l.addEventListener('release', function () { if (wake.lock === l) { wake.lock = null; } });
		}).catch(function () { wake.pending = false; });
	}

	function keepAwake() { syncAwake(); }

	function buildShell() {
		root.innerHTML = '<div class="hb-app">' +
			'<aside class="hb-nav" id="hb-nav" role="tablist"></aside>' +
			'<main class="hb-main">' +
			'<div class="hb-head" id="hb-head"></div>' +
			'<div id="hb-sections"></div>' +
			'<div class="hb-foot"><span class="hb-dot" id="hb-dot"></span><span id="hb-foot-txt">Synchronisé</span></div>' +
			'</main></div>';
		navEl = document.getElementById('hb-nav');
		headEl = document.getElementById('hb-head');
		sectionsEl = document.getElementById('hb-sections');
	}

	function paintNav() {
		var html = '<button class="hb-nav__item hb-nav__item--all" data-room="all" role="tab">' +
			svg('home') + '<span>Tout</span></button>' +
			'<div class="hb-nav__list" id="hb-nav-list">';
		S.rooms.forEach(function (r) {
			html += '<button class="hb-nav__item" data-room="' + r.id + '" role="tab">' +
				svg(r.icon || 'home') + '<span>' + esc(r.name) + '</span></button>';
		});
		html += '</div><button class="hb-nav__item hb-nav__item--charts" data-room="charts" role="tab">' +
			svg('chart') + '<span>Graphiques</span></button>';
		navEl.innerHTML = html;
		navList = document.getElementById('hb-nav-list');
		markActive();
	}

	function markActive() {
		var items = navEl.querySelectorAll('.hb-nav__item');
		for (var i = 0; i < items.length; i++) {
			var isActive = String(items[i].getAttribute('data-room')) === String(S.active);
			items[i].classList.toggle('is-active', isActive);
			items[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
		}
	}

	function summary() {
		if (S.locked || S.dead) { return ''; }
		var lightsOn = 0, lights = 0, others = 0, temps = [], seenTemp = {};
		var addTemp = function (id, v) {
			var n = num(v);
			if (n === null) { return; }
			/* Une sonde peut alimenter deux tuiles (thermostat + température) :
			   elle ne compte qu'une fois dans la moyenne. */
			var key = id ? 'c' + id : 'v' + n;
			if (seenTemp[key]) { return; }
			seenTemp[key] = 1;
			temps.push(n);
		};
		S.rooms.forEach(function (r) {
			r.tiles.forEach(function (t) {
				var c = t.caps || {};
				if (t.kind === 'light') {
					lights++;
					if (isOn(t)) { lightsOn++; }
				} else if (t.kind === 'switch' && isOn(t)) {
					others++;
				} else if (t.kind === 'sensor' && /°\s*c/i.test(String(t.state.unit || ''))) {
					var st = tileState(t);
					addTemp(c.state || (t.state && t.state.id), st ? st.value : null);
				} else if (t.kind === 'thermostat' && (c.temp || t.extra)) {
					/* La valeur courante d'abord : t.extra.temp n'est que la
					   photographie du chargement initial, le polling ne la met pas
					   à jour. */
					var cur = val(c.temp) || (t.extra && t.extra.temp);
					addTemp(c.temp || (cur && cur.id), cur ? cur.value : null);
				}
			});
		});
		var parts = [];
		if (temps.length) {
			var sum = 0;
			temps.forEach(function (v) { sum += v; });
			parts.push(fmt(sum / temps.length, 1) + ' °C de moyenne');
		}
		if (lights) {
			parts.push(lightsOn === 0 ? 'aucune lumière allumée' :
				lightsOn + (lightsOn > 1 ? ' lumières allumées' : ' lumière allumée'));
		}
		if (others) {
			parts.push(others + (others > 1 ? ' appareils actifs' : ' appareil actif'));
		}
		/* Espaces insécables à l'intérieur des groupes, espaces normales entre eux :
		   « 4 lumières allumées » se coupe entre deux statistiques, jamais au
		   milieu. */
		return parts.map(function (s) { return s.replace(/ /g, '\u00a0'); }).join(' · ');
	}

	/* ------------------------------------------------------------------ */
	/*  Mode mur                                                           */
	/* ------------------------------------------------------------------ */

	var wall = { timer: null, clockTimer: null, driftTimer: null, asleep: false, lock: null, el: null, bound: false, delay: 120000 };

	/* Widgets du voile : conso, température, météo… n'importe quelle commande
	   d'information choisie dans la configuration. Les valeurs viennent du
	   cache de polling (elles sont ajoutées aux identifiants interrogés). */
	/* Un seul rendu de widget pour les deux usages : le bandeau du tableau de
	   bord et le voile du mode mur. La valeur vient du même poll, donc un widget
	   ajouté une fois s'affiche partout. */
	function widgetCardHtml(w) {
		var v = val(w.cmd);
		var unit = (v && v.unit) ? v.unit : (w.unit || '');
		return '<div class="hb-widget"><span class="hb-widget__v">' + esc(v ? v.display : '—') +
			(unit ? '<span class="hb-widget__u">' + esc(unit) + '</span>' : '') + '</span>' +
			'<span class="hb-widget__l">' + esc(w.label) + '</span></div>';
	}

	function widgetsStrip() {
		var list = (S.home && S.home.wallWidgets) || [];
		if (!list.length || !Number(PREFS.widgets)) { return ''; }
		var html = '';
		list.forEach(function (w) { html += widgetCardHtml(w); });
		return '<div class="hb-widgets' + (list.length === 1 ? ' hb-widgets--single' : '') +
			'" id="hb-widgets">' + html + '</div>';
	}

	function refreshWidgets() {
		if (S.locked || S.dead) { return; }
		var el = document.getElementById('hb-widgets');
		if (!el) { return; }
		var list = (S.home && S.home.wallWidgets) || [];
		var html = '';
		list.forEach(function (w) { html += widgetCardHtml(w); });
		el.innerHTML = html;
	}

	function wallWidgetsInner() {
		var list = (S.home && S.home.wallWidgets) || [];
		var html = '';
		list.forEach(function (w) {
			var v = val(w.cmd);
			var unit = (v && v.unit) ? v.unit : (w.unit || '');
			html += '<div class="hb-sleep__w"><span class="hb-sleep__wv">' +
				esc(v ? v.display : '—') +
				(unit ? '<span class="hb-sleep__wu">' + esc(unit) + '</span>' : '') + '</span>' +
				'<span class="hb-sleep__wl">' + esc(w.label) + '</span></div>';
		});
		return html;
	}

	function wallPaint() {
		if (S.locked || S.dead || !wall.el) { return; }
		var d = new Date();
		var c = wall.el.querySelector('.hb-sleep__clock');
		var dd = wall.el.querySelector('.hb-sleep__date');
		var ww = wall.el.querySelector('.hb-sleep__widgets');
		if (c) {
			c.textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
		}
		if (dd) {
			dd.textContent = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
		}
		if (ww) { ww.innerHTML = wallWidgetsInner(); }
	}

	/* Anti-marquage : le bloc se décale de quelques pixels à intervalle
	   régulier, comme un économiseur d'écran. Amplitude faible et bornée en
	   pixels pour rester discret sur un grand écran comme sur une tablette. */
	function wallDrift() {
		if (!wall.el) { return; }
		var inner = wall.el.querySelector('.hb-sleep__inner');
		if (!inner) { return; }
		/* Sur dalle OLED, un décalage de quelques pixels ne sort pas les
		   caractères de leur zone : l'amplitude est nettement plus large. */
		var oled = !!(S.home && Number(S.home.wallOled));
		var maxX = Math.min(oled ? 140 : 56, Math.round(window.innerWidth * (oled ? 0.12 : 0.06)));
		var maxY = Math.min(oled ? 80 : 34, Math.round(window.innerHeight * (oled ? 0.09 : 0.05)));
		var x = Math.round((Math.random() * 2 - 1) * maxX);
		var y = Math.round((Math.random() * 2 - 1) * maxY);
		inner.style.setProperty('--hb-dx', x + 'px');
		inner.style.setProperty('--hb-dy', y + 'px');
	}

	function wallSleep() {
		if (S.locked || S.dead) { return; }
		/* Les interfaces transitoires passent au-dessus du voile : on les ferme
		   avant de dormir (seul un toast éventuel reste, et disparaît seul). */
		if (S.sheet) { closeSheet(); }
		closeSearch();
		if (!wall.el) {
			wall.el = document.createElement('div');
			wall.el.className = 'hb-sleep';
			wall.el.setAttribute('aria-hidden', 'true');
			wall.el.innerHTML = '<div class="hb-sleep__inner">' +
				'<div class="hb-sleep__clock"></div>' +
				'<div class="hb-sleep__date"></div>' +
				'<div class="hb-sleep__widgets"></div></div>';
			document.body.appendChild(wall.el);
		}
		wall.asleep = true;
		document.body.classList.add('hb-asleep');
		wallPaint();
		wallDrift();
		/* Si une valeur de widget n'est pas encore connue (veille déclenchée
		   juste après le chargement), on interroge tout de suite. */
		var missing = false;
		((S.home && S.home.wallWidgets) || []).forEach(function (w) {
			if (!val(w.cmd)) { missing = true; }
		});
		if (missing) { poll(); }
		clearInterval(wall.clockTimer);
		wall.clockTimer = setInterval(wallPaint, 20000);
		clearInterval(wall.driftTimer);
		wall.driftTimer = setInterval(wallDrift, (S.home && Number(S.home.wallOled)) ? 45000 : 60000);
	}

	function wallDelayMs() {
		var m = Number(S.home && S.home.wallDelay);
		if (!(m > 0)) { m = 2; }
		return Math.max(1, Math.min(60, m)) * 60000;
	}

	function wallIdle() {
		if (S.locked || S.dead) { return; }
		if (!S.home || !Number(S.home.wallMode)) { return; }
		clearTimeout(wall.timer);
		wall.timer = setTimeout(wallSleep, wallDelayMs());
	}

	/* Empêche la mise en veille de l'écran mural quand le navigateur l'autorise
	   (Wake Lock : HTTPS + geste utilisateur). Silencieux sinon. */
	function wallLock() { syncAwake(); }

	function wallWake() {
		if (S.locked || S.dead) { return; }
		if (!S.home || !Number(S.home.wallMode)) { return; }
		if (wall.asleep) {
			wall.asleep = false;
			document.body.classList.remove('hb-asleep');
			clearInterval(wall.clockTimer);
			clearInterval(wall.driftTimer);
			if (wall.el) {
				var inner = wall.el.querySelector('.hb-sleep__inner');
				if (inner) {
					inner.style.setProperty('--hb-dx', '0px');
					inner.style.setProperty('--hb-dy', '0px');
				}
			}
			/* Le voile vient d'être retiré : le clic de réveil ne doit pas
			   atteindre la tuile située dessous. */
			/* Le clic qui réveille ne doit pas atteindre la tuile dessous. Ce
			   garde-fou expire au bout d'un instant : sans cela, un réveil venu
			   d'un visibilitychange ou d'une touche avalait le clic suivant. */
			var wakeGuard = function (e) { e.stopPropagation(); e.preventDefault(); };
			document.addEventListener('click', wakeGuard, { capture: true });
			setTimeout(function () {
				document.removeEventListener('click', wakeGuard, { capture: true });
			}, 700);
		}
		wallLock();
		wallIdle();
	}

	function wallOnVisible() {
		if (document.visibilityState === 'visible') { wallWake(); }
	}

	function applyWallMode() {
		var on = !!(S.home && Number(S.home.wallMode));
		document.body.classList.toggle('hb-wall', on);
		document.body.classList.toggle('hb-wall-oled', on && !!(S.home && Number(S.home.wallOled)));
		if (wall.bound) {
			if (!on) {
				document.body.classList.remove('hb-asleep');
				wall.asleep = false;
				clearTimeout(wall.timer);
				clearInterval(wall.clockTimer);
				clearInterval(wall.driftTimer);
				['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
					document.removeEventListener(ev, wallWake);
				});
				document.removeEventListener('visibilitychange', wallOnVisible);
				wall.bound = false;
				syncAwake();
			} else {
				wallIdle();
			}
			return;
		}
		if (!on) { return; }
		wall.bound = true;
		['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
			listen(document, ev, wallWake, { passive: true });
		});
		listen(document, 'visibilitychange', wallOnVisible);
		wallIdle();
	}

	function paintHead() {
		var now = new Date();
		var clock = '';
		if (Number(S.home.showClock)) {
			clock = '<div class="hb-clock" id="hb-clock">' +
				now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '</div>' +
				'<div class="hb-date" id="hb-date">' +
				now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</div>';
		}
		var install = '';
		if (S.installEvent) {
			install = '<button class="hb-installbtn" id="hb-install">' + svg('install') + '<span>Installer</span></button>';
		}
		var exit = '';
		if (EXIT_URL) {
			exit = '<a class="hb-exitbtn" href="' + esc(EXIT_URL) + '" title="Quitter le plein écran" ' +
				'aria-label="Quitter le plein écran">' + svg('shrink') + '</a>';
		}
		/* Accès permanent à la configuration : en plein écran, la barre Jeedom
		   est masquée et il n'y avait plus aucun chemin vers les réglages. */
		var cfg = '';
		if (CFG_URL) {
			cfg = '<a class="hb-exitbtn" href="' + esc(CFG_URL) + '" title="Configurer le tableau de bord" ' +
				'aria-label="Configurer le tableau de bord">' + svg('gear') + '</a>';
		}
		/* Outils de consultation, disponibles partout, y compris en plein écran
		   où la barre Jeedom est masquée. */
		var tools = '<button type="button" class="hb-exitbtn hb-icobtn" id="hb-searchbtn" ' +
			'title="Rechercher (touche /)" aria-label="Rechercher">' + svg('search') + '</button>' +
			'<button type="button" class="hb-exitbtn hb-icobtn" id="hb-prefbtn" ' +
			'title="Affichage" aria-label="Réglages d\'affichage">' + svg('sliders') + '</button>';
		/* Horloge d'abord, puis une seule rangée de boutons : sans ce regroupement
		   les outils atterrissaient sur une ligne séparée sous la date. */
		headEl.innerHTML = '<div class="hb-head__left"><h1 class="hb-head__title">' + esc(S.home.homeName) + '</h1>' +
			'<p class="hb-head__sub" id="hb-summary">' + esc(summary()) + '</p></div>' +
			'<div class="hb-head__right">' + clock +
			'<div class="hb-head__tools">' + tools + install + cfg + exit + '</div></div>';
		var sbtn = document.getElementById('hb-searchbtn');
		if (sbtn) { sbtn.addEventListener('click', openSearch); }
		var pbtn = document.getElementById('hb-prefbtn');
		if (pbtn) { pbtn.addEventListener('click', openPrefs); }
		var btn = document.getElementById('hb-install');
		if (btn) {
			btn.addEventListener('click', function () {
				if (!S.installEvent) { return; }
				S.installEvent.prompt();
				S.installEvent = null;
				paintHead();
			});
		}
	}

	/* ------------------------------------------------------------------ */
	/*  Tuiles                                                             */
	/* ------------------------------------------------------------------ */

	function tileSig(t) {
		var c = t.caps || {};
		var ids = [c.state, c.bri, c.temp, c.setpoint];
		var parts = [];
		ids.forEach(function (id) {
			var v = val(id);
			/* Sur les mesures, l'âge affiché change même quand la valeur ne
			   bouge pas — y compris le passage à « périmé » : les deux entrent
			   dans la signature, sinon une sonde muette ne se met jamais à jour. */
			var age = (id && v && t.kind === 'sensor') ? '@' + ageLabel(v) + (isStale(v) ? '!' : '') : '';
			parts.push(id ? (v ? String(v.value) + age : '') : '');
		});
		return t.kind + '|' + (isOn(t) ? 1 : 0) + '|' + parts.join('/');
	}

	function tileHtml(t, showRoom) {
		var on = isOn(t);
		/* Le type vient du serveur mais il est écrit dans un attribut class :
		   on n'accepte qu'une valeur alphabétique connue. */
		var kind = /^(light|thermostat|sensor|switch|shutter|camera|button|scene)$/.test(t.kind) ? t.kind : 'switch';
		var isAction = (kind === 'scene' || kind === 'button');
		var mainId = (t.caps && t.caps.state) || (t.state && t.state.id);
		/* Le thermostat affiche plusieurs valeurs : sa tuile a son propre rendu
		   et ne reçoit pas la marque « inconnu » (le mode n'est pas la mesure). */
		var unknown = !isAction && kind !== 'thermostat' && !!mainId && isUnknown(mainId);
		var vMain = mainId ? val(mainId) : null;
		var stale = !unknown && kind === 'sensor' && isStale(vMain);
		var cls = 'hb-tile hb-tile--' + kind;
		if (unknown) { cls += ' is-unknown'; }
		if (stale) { cls += ' is-stale'; }
		if (t.caps && t.caps.canExec === false) { cls += ' is-locked'; }
		if (t.size === 'wide') { cls += ' hb-tile--wide'; }
		if (t.size === 'tall') { cls += ' hb-tile--tall'; }
		if (!isAction) { cls += on ? ' is-on' : ' is-off'; }

		var html = '<div class="' + cls + '" data-tile="' + t.id + '" data-sig="' + esc(tileSig(t)) + '" ' +
			(showRoom ? 'data-fav="1" ' : '') +
			'role="button" tabindex="0" aria-label="' + esc(t.label) + '">';

		if (isAction) {
			/* Scénario ou bouton poussoir : une action à déclencher, aucun état
			   à afficher (le retour est un accusé temporaire). */
			var subA = (showRoom && t.room_name) ? t.room_name : (t.sub || (kind === 'scene' ? 'Scénario' : 'Action'));
			html += '<div class="hb-tile__top"><span class="hb-tile__icon">' + svg(t.icon) + '</span>' +
				'<span class="hb-tile__run">' + svg('play') + '</span></div>' +
				'<div class="hb-tile__body"><div class="hb-tile__name">' + esc(t.label) + '</div>' +
				'<div class="hb-tile__sub">' + esc(subA) + '</div></div>';
			return html + '</div>';
		}

		if (t.kind === 'thermostat') {
			html += thermostatHtml(t, showRoom);
		} else if (t.kind === 'sensor') {
			var st = tileState(t);
			var age = unknown ? '' : ageLabel(vMain);
			html += '<div class="hb-tile__top"><span class="hb-tile__icon">' + svg(t.icon) + '</span>' +
				(t.chart ? '<span class="hb-tile__hint">' + svg('chart') + '</span>' : '') + '</div>' +
				'<div class="hb-tile__body">' +
				'<div class="hb-value">' + esc(unknown ? '—' : (st ? st.display : '—')) +
				(!unknown && st && st.unit ? '<span class="hb-value__unit">' + esc(st.unit) + '</span>' : '') + '</div>' +
				'<div class="hb-tile__name">' + esc(t.label) + '</div>' +
				(age ? '<div class="hb-tile__age">' + esc(age) + '</div>' : '') +
				'</div>';
		} else {
			var st2 = tileState(t);
			var badge = '';
			var sub = '';
			if (t.kind === 'light') {
				var bri = val(t.caps && t.caps.bri);
				if (bri && num(bri.value) !== null && on) { badge = briPct(t, num(bri.value)) + ' %'; }
				sub = on ? 'Allumée' : 'Éteinte';
			} else if (t.kind === 'shutter') {
				var n = num(st2 ? st2.value : null);
				sub = (n === null) ? '' : (n <= 0 ? 'Fermé' : (n >= 100 ? 'Ouvert' : fmt(n, 0) + ' %'));
			} else {
				/* Libellé venu du serveur quand il existe : « Présence »,
				   « Absence », « Ouvert »… plutôt qu'un « Éteint » générique
				   qui n'a aucun sens pour un capteur. */
				sub = (st2 && st2.display) ? String(st2.display) : (on ? 'Allumé' : 'Éteint');
			}
			if (unknown) { sub = 'Aucune valeur'; badge = ''; }
			/* Vue « Tout » : la pièce ne doit pas remplacer l'état, sinon la
			   tuile ne dit plus rien sur l'appareil. Les deux tiennent sur la
			   ligne secondaire. */
			if (showRoom && t.room_name) { sub = t.room_name + (sub ? ' · ' + sub : ''); }
			html += '<div class="hb-tile__top"><span class="hb-tile__icon">' + svg(t.icon) + '</span>' +
				'<span class="hb-tile__badge">' + esc(badge) + '</span></div>' +
				'<div class="hb-tile__body"><div class="hb-tile__name">' + esc(t.label) + '</div>' +
				'<div class="hb-tile__sub">' + esc(sub) + '</div></div>';

		}
		return html + '</div>';
	}

	function modeIsActive(t, m) {
		var c = t.caps || {};
		var st = c.state ? (val(c.state) || t.state) : t.state;
		var b = normMode(st && st.display);
		if (!b) { return false; }
		var modes = c.modes || [];
		/* Égalité exacte après normalisation : elle doit désigner un seul
		   mode. Deux libellés homonymes (« Confort jour » et
		   « Confort-jour ») ne doivent pas s'allumer ensemble. */
		var exact = null, exactCount = 0;
		modes.forEach(function (x) {
			var n = normMode(x.name);
			if (!n) { return; }
			if (n === b) { exact = x; exactCount++; }
		});
		if (exactCount > 0) {
			return exactCount === 1 && (exact === m || !!(m.id && exact.id === m.id));
		}
		/* Le rapprochement par préfixe ne vaut que pour le mode candidat
		   lui-même, et seulement s'il est le seul concerné. Sinon tous les
		   modes se retrouvaient actifs dès qu'un état ressemblait à l'un
		   d'eux. */
		var selfName = normMode(m.name);
		if (!selfName) { return false; }
		var pref = 0, selfMatch = false;
		modes.forEach(function (x) {
			var n = normMode(x.name);
			if (!n) { return; }
			if (n.length >= 4 && b.length >= 4 && (n.indexOf(b) === 0 || b.indexOf(n) === 0)) {
				pref++;
				if (x === m || (m.id && x.id === m.id)) { selfMatch = true; }
			}
		});
		return selfMatch && pref === 1;
	}

	function thermostatHtml(t, showRoom) {
		var c = t.caps || {};
		var temp = val(c.temp);
		var setp = val(c.setpoint);
		var stateName = c.state ? (val(c.state) || t.state) : t.state;
		var modes = c.modes || [];

		var modesHtml = '';
		if (modes.length) {
			modes.forEach(function (m) {
				modesHtml += '<button class="hb-mode' + (modeIsActive(t, m) ? ' is-active' : '') +
					'" data-act="mode" data-cmd="' + m.id + '">' + esc(modeLabel(m.name)) + '</button>';
			});
		}

		return '<div class="hb-thermo__head">' +
			'<div><div class="hb-thermo__cur">' + esc(temp ? temp.display : '—') +
			'<small>' + esc((temp && temp.unit) || '°C') + '</small></div>' +
			'<div class="hb-thermo__state">' + esc(stateName ? stateName.display : '') + '</div></div>' +
			(modesHtml ? '<div class="hb-thermo__modes">' + modesHtml + '</div>' : '') +
			'</div>' +
			'<div class="hb-thermo__foot">' +
			(c.setSetpoint ? thermostatSetpointHtml(t) : '<div></div>') +
			'<div class="hb-thermo__name">' + esc(showRoom && t.room_name ? t.room_name : t.label) + '</div>' +
			'</div>';
	}

	/* Consigne réglable d'un geste : un curseur dans la tuile, borné et pas-à-pas
	   selon la configuration de la commande Jeedom (spMin / spMax / spStep). */
	function thermostatSetpointHtml(t) {
		var c = t.caps || {};
		var cur = num(val(c.setpoint) ? val(c.setpoint).value : null);
		var min = num(c.spMin), max = num(c.spMax), step = num(c.spStep);
		if (min === null) { min = 5; }
		if (max === null || max <= min) { max = min + 25; }
		if (step === null || step <= 0) { step = 0.5; }
		max = alignedMax(min, max, step);
		var shown = (cur === null) ? min : Math.min(max, Math.max(min, cur));
		var pct = Math.round((shown - min) / (max - min) * 100);
		return '<div class="hb-thermo__target">' +
			'<div class="hb-thermo__set" data-setpoint>' + fmt(cur, setpointDec(min, step)) + '<small>°C</small></div>' +
			'<input class="hb-steprange" type="range" data-range="setpoint" min="' + min + '" max="' + max +
			'" step="' + step + '" value="' + shown + '" data-fill="' + pct + '"' +
			(cur === null ? ' data-unknown="1"' : '') + ' aria-label="Consigne de température">' +
			'</div>';
	}

	function roomSection(room, withTitle) {
		var html = '<section class="hb-section" data-room="' + room.id + '">';
		if (withTitle) {
			html += '<h2 class="hb-section__title">' + svg(room.icon || 'home') +
				'<span>' + esc(room.name) + '</span>' +
				'<span class="hb-section__count">' + room.tiles.length + '</span></h2>';
		}
		html += '<div class="hb-grid">';
		if (!room.tiles.length) {
			html += '<div class="hb-empty">Aucune tuile dans cette pièce.' +
				(CFG_URL ? '<br><a href="' + esc(CFG_URL) + '">Ajouter des commandes</a>' : '') + '</div>';
		} else {
			room.tiles.forEach(function (t) { html += tileHtml(t); });
		}
		return html + '</div></section>';
	}

	/* ------------------------------------------------------------------ */
	/*  Graphiques                                                         */
	/* ------------------------------------------------------------------ */

	function chartCardHtml(ch) {
		var live = val(ch.cmd_id);
		var v = num(live ? live.value : ch.value);
		return '<button class="hb-chartcard" data-chart="' + ch.cmd_id + '" data-tile="' + ch.tile_id + '">' +
			'<div class="hb-chartcard__head">' +
			'<span class="hb-chartcard__icon">' + svg(ch.icon || 'sensor') + '</span>' +
			'<span class="hb-chartcard__meta"><span class="hb-chartcard__label">' + esc(ch.label) + '</span>' +
			'<span class="hb-chartcard__room">' + esc(ch.room) + '</span></span>' +
			'<span class="hb-chartcard__value">' + (v === null ? '—' : esc(fmt(v, undefined))) +
			(ch.unit ? ' <small>' + esc(ch.unit) + '</small>' : '') + '</span>' +
			'</div>' +
			'<div class="hb-chartcard__spark" data-spark="' + ch.cmd_id + '"></div>' +
			'<div class="hb-chartcard__stats" data-stats="' + ch.cmd_id + '"></div>' +
			'</button>';
	}

	function chartsView() {
		var html = '<section class="hb-section"><h2 class="hb-section__title">' + svg('chart') +
			'<span>Graphiques</span></h2>';
		if (!S.charts.length) {
			return html + '<div class="hb-grid"><div class="hb-empty">Aucune commande historisée pour le moment.' +
				'<br>Activez « Historiser » sur une commande dans Jeedom, puis ajoutez-la comme tuile.</div></div></section>';
		}
		html += '<div class="hb-charts">';
		S.charts.forEach(function (ch) { html += chartCardHtml(ch); });
		return html + '</div></section>';
	}

	function sparkline(points) {
		if (!points || points.length < 2) { return '<div class="hb-spark-empty">Pas d\'historique</div>'; }
		var W = 300, H = 64, pad = 3;
		var min = Infinity, max = -Infinity;
		points.forEach(function (p) { min = Math.min(min, p[1]); max = Math.max(max, p[1]); });
		if (max - min < 0.001) { max = min + 1; }
		var span = max - min;
		var x0 = points[0][0], x1 = points[points.length - 1][0];
		var dx = (x1 - x0) || 1;
		var d = '';
		points.forEach(function (p, i) {
			var x = ((p[0] - x0) / dx) * (W - pad * 2) + pad;
			var y = H - pad - ((p[1] - min) / span) * (H - pad * 2);
			d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
		});
		var area = d + 'L' + (W - pad) + ' ' + (H - pad) + ' L' + pad + ' ' + (H - pad) + ' Z';
		return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="hb-spark">' +
			'<path d="' + area + '" fill="rgba(245,158,11,0.10)"/>' +
			'<path d="' + d + '" fill="none" stroke="#f59e0b" stroke-width="1.6" stroke-linejoin="round" ' +
			'stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
	}

	function bigChart(points) {
		if (!points || points.length < 2) {
			return '<div class="hb-chart-empty">Pas encore d\'historique sur cette période.</div>';
		}
		var W = 600, H = 200, padT = 10, padB = 10;
		var min = Infinity, max = -Infinity;
		points.forEach(function (p) { min = Math.min(min, p[1]); max = Math.max(max, p[1]); });
		if (max - min < 0.001) { max = min + 1; }
		var span = max - min;
		var x0 = points[0][0], x1 = points[points.length - 1][0];
		var dx = (x1 - x0) || 1;
		var d = '';
		points.forEach(function (p, i) {
			var x = ((p[0] - x0) / dx) * W;
			var y = H - padB - ((p[1] - min) / span) * (H - padT - padB);
			d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
		});
		var area = d + 'L' + W + ' ' + (H - padB) + ' L0 ' + (H - padB) + ' Z';
		var grid = '';
		for (var i = 0; i <= 3; i++) {
			var y = padT + (i * (H - padT - padB) / 3);
			grid += '<line x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>';
		}
		/* Étiquettes d'axe adaptées à la durée couverte : en heures sur 24 h,
		   en dates au-delà (7 j / 30 j ne doivent pas afficher « 20:15 »). */
		var lbl = function (ts) {
			if (Math.abs(x1 - x0) > 26 * 3600 * 1000) {
				var d = new Date(ts);
				return (d.getDate() < 10 ? '0' : '') + d.getDate() + '/' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1);
			}
			return hhmm(ts);
		};
		return '<div class="hb-bigchart">' +
			'<div class="hb-bigchart__ylabels"><span>' + esc(fmt(max, undefined)) + '</span>' +
			'<span>' + esc(fmt(min, undefined)) + '</span></div>' +
			'<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="hb-bigchart__svg">' +
			grid +
			'<path d="' + area + '" fill="rgba(245,158,11,0.10)"/>' +
			'<path d="' + d + '" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linejoin="round" ' +
			'stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>' +
			'<div class="hb-bigchart__xlabels"><span>' + esc(lbl(x0)) + '</span><span>' + esc(lbl(x1)) + '</span></div>' +
			'</div>';
	}

	function sortChartCards() {
		var wrap = sectionsEl.querySelector('.hb-charts');
		if (!wrap) { return; }
		var cards = Array.prototype.slice.call(wrap.children);
		cards.sort(function (a, b) {
			var da = S.sparks[a.getAttribute('data-chart')];
			var db = S.sparks[b.getAttribute('data-chart')];
			var na = (da && da.points && da.points.length > 1) ? 0 : 1;
			var nb = (db && db.points && db.points.length > 1) ? 0 : 1;
			return na - nb;
		});
		cards.forEach(function (c) { wrap.appendChild(c); });
	}

	/* Valeur affichée en tête de carte : relue dans S.values à chaque polling,
	   sinon la vue Graphiques restait sur la valeur du chargement initial. */
	function updateChartCards() {
		if (S.locked || S.dead) { return; }
		S.charts.forEach(function (ch) {
			var card = sectionsEl.querySelector('.hb-chartcard[data-chart="' + ch.cmd_id + '"]');
			if (!card) { return; }
			var el = card.querySelector('.hb-chartcard__value');
			if (!el) { return; }
			var live = val(ch.cmd_id);
			if (live && live.unavailable) {
				el.textContent = 'Indisponible';
				return;
			}
			var v = num(live ? live.value : ch.value);
			el.innerHTML = (v === null ? '—' : esc(fmt(v, undefined))) +
				(ch.unit ? ' <small>' + esc(ch.unit) + '</small>' : '');
		});
	}

	function paintSpark(ch, h) {
		var box = sectionsEl.querySelector('[data-spark="' + ch.cmd_id + '"]');
		if (box) { box.innerHTML = sparkline(h.points); }
		var st = sectionsEl.querySelector('[data-stats="' + ch.cmd_id + '"]');
		if (st && h.min !== null) {
			st.textContent = 'min ' + fmt(h.min, undefined) + ' · moy ' + fmt(h.avg, undefined) +
				' · max ' + fmt(h.max, undefined) + (ch.unit ? ' ' + ch.unit : '');
		}
	}

	function loadSparks() {
		if (S.locked || S.dead) { return Promise.resolve(); }
		var pending = [];
		S.charts.forEach(function (ch) {
			/* Le cache survit à la reconstruction de la vue Graphiques : on
			   redessine donc toujours depuis lui, au lieu de sortir dès qu'il
			   existe (les mini-courbes disparaissaient à la 2e ouverture). */
			/* Les mini-courbes sont rafraîchies au bout de dix minutes. */
			if (S.sparks[ch.cmd_id] && (Date.now() - (S.sparkTs[ch.cmd_id] || 0)) < 600000) {
				paintSpark(ch, S.sparks[ch.cmd_id]);
				return;
			}
			var req = api({ action: 'history', cmd_id: ch.cmd_id, period: 'day' }).then(function (h) {
				if (S.locked || S.dead) { return; }
				S.sparks[ch.cmd_id] = h;
				S.sparkTs[ch.cmd_id] = Date.now();
				paintSpark(ch, h);
				sortChartCards();
			}).catch(function () {});
			pending.push(req);
		});
		return pending.length ? Promise.all(pending) : Promise.resolve();
	}

	/* ------------------------------------------------------------------ */
	/*  Feuille de détail (graphique)                                      */
	/* ------------------------------------------------------------------ */

	/* ------------------------------------------------------------------ */
	/*  Recherche globale                                                  */
	/* ------------------------------------------------------------------ */

	var searchState = [];

	function searchIndex() {
		var out = [];
		var seen = {};
		S.rooms.forEach(function (r) {
			r.tiles.forEach(function (t) {
				var key = String(t.id);
				if (seen[key]) { return; }
				seen[key] = 1;
				/* Le libellé d'une tuile est `label` : `name` n'existe pas et vaut
				   null, ce qui rendait la recherche muette sur les tuiles. */
				var lbl = t.label || t.name || '';
				out.push({
					kind: 'tile', id: key, label: lbl, sub: r.name, tile: t,
					text: normTxt(lbl + ' ' + r.name)
				});
			});
		});
		S.rooms.forEach(function (r) {
			if (!r.tiles.length) { return; }
			out.push({
				kind: 'room', id: 'room:' + r.id, label: r.name,
				sub: r.tiles.length + ' tuile' + (r.tiles.length > 1 ? 's' : ''),
				text: normTxt(r.name)
			});
		});
		/* Un graphique suit toujours une tuile : le proposer en plus de la tuile
		   du même nom donnait deux résultats identiques dans la liste. Seuls les
		   graphiques sans tuile correspondante ont leur propre entrée. */
		S.charts.forEach(function (ch) {
			if (ch.tile_id && S.tiles[String(ch.tile_id)]) { return; }
			out.push({
				kind: 'chart', id: 'chart:' + ch.cmd_id, label: ch.label,
				sub: ch.room || 'Graphique',
				text: normTxt((ch.label || '') + ' ' + (ch.room || '') + ' graphique')
			});
		});
		return out;
	}

	function searchResultsHtml(list) {
		if (!list.length) {
			return '<div class="hb-search__empty">Aucun résultat.</div>';
		}
		var html = '';
		list.forEach(function (it, i) {
			var icon = it.kind === 'room' ? 'home' : (it.kind === 'chart' ? 'chart' : ((it.tile && it.tile.icon) || 'sensor'));
			html += '<button type="button" class="hb-res" data-i="' + i + '">' + svg(icon) +
				'<span class="hb-res__txt"><span class="hb-res__l">' + esc(it.label) + '</span>' +
				'<span class="hb-res__s">' + esc(it.sub) + '</span></span></button>';
		});
		return html;
	}

	/* ------------------------------------------------------------------ */
	/*  Dialogues : focus, piège de Tab, retour                           */
	/* ------------------------------------------------------------------ */

	var lastFocus = null;

	/* Retient le contrôle qui a ouvert le dialogue (premier appel seulement :
	   une feuille qui en remplace une autre ne perd pas l'origine). */
	function rememberFocus() {
		if (lastFocus && document.contains(lastFocus)) { return; }
		var a = document.activeElement;
		if (a && a !== document.body && a !== document.documentElement) { lastFocus = a; }
	}

	function restoreFocus() {
		var a = lastFocus;
		lastFocus = null;
		if (a && document.contains(a) && typeof a.focus === 'function') {
			try { a.focus({ preventScroll: true }); } catch (e) { try { a.focus(); } catch (e2) {} }
		}
	}

	function focusDialog(panel, preferred) {
		if (!panel) { return; }
		var target = preferred ? panel.querySelector(preferred) : null;
		if (!target) { target = panel.querySelector('button:not([disabled]), input:not([disabled]), [href], select, textarea'); }
		if (target) {
			try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) {} }
		}
	}

	function dialogPanel() {
		var sels = ['#hb-search .hb-search__panel', '#hb-prefs .hb-sheet__panel', '.hb-sheet .hb-sheet__panel'];
		for (var i = 0; i < sels.length; i++) {
			var p = document.querySelector(sels[i]);
			if (p) { return p; }
		}
		return null;
	}

	/* Tab ne sort pas du panneau ouvert : sans cela, le focus passait derrière
	   le dialogue (tuiles, barre de navigation) tout en gardant le voile. */
	function trapTab(e) {
		if (S.locked || S.dead) { return; }
		if (e.key !== 'Tab') { return; }
		var panel = dialogPanel();
		if (!panel) { return; }
		var f = Array.prototype.filter.call(
			panel.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
			function (el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); });
		if (!f.length) { return; }
		var first = f[0], last = f[f.length - 1];
		if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
			e.preventDefault(); last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault(); first.focus();
		}
	}

	function closeSearch() {
		var el = document.getElementById('hb-search');
		if (el && el.parentNode) { el.parentNode.removeChild(el); }
		document.body.classList.remove('hb-noscroll');
		searchState = [];
		restoreFocus();
	}

	function openSearch() {
		if (S.locked || S.dead) { return; }
		closePrefs();
		closeSearch();
		rememberFocus();
		var el = document.createElement('div');
		el.className = 'hb-search';
		el.id = 'hb-search';
		el.innerHTML = '<div class="hb-search__backdrop" data-close="1"></div>' +
			'<div class="hb-search__panel" role="dialog" aria-modal="true" aria-label="Rechercher">' +
			'<div class="hb-search__field">' + svg('search') +
			'<input type="search" id="hb-search-input" placeholder="Tuile, pièce, graphique…" ' +
			'autocomplete="off" spellcheck="false" aria-label="Rechercher dans le tableau de bord">' +
			'<button type="button" class="hb-search__close" data-close="1" aria-label="Fermer">' + svg('close') + '</button>' +
			'</div><div class="hb-search__results" id="hb-search-results"></div></div>';
		document.body.appendChild(el);
		document.body.classList.add('hb-noscroll');
		var input = document.getElementById('hb-search-input');
		var results = document.getElementById('hb-search-results');
		var all = searchIndex();
		var order = { tile: 0, room: 1, chart: 2 };

		function paint() {
			var q = normTxt(input.value);
			var list = [];
			all.forEach(function (it) {
				if (!q || it.text.indexOf(q) >= 0) { list.push(it); }
			});
			list.sort(function (a, b) {
				return (order[a.kind] - order[b.kind]) || String(a.label).localeCompare(String(b.label), 'fr');
			});
			list = list.slice(0, 40);
			searchState = list;
			results.innerHTML = searchResultsHtml(list);
		}

		function pick(i) {
			var it = searchState[i];
			if (!it) { return; }
			closeSearch();
			if (it.kind === 'room') {
				S.active = String(it.id).replace('room:', '');
				markActive();
				paintSections();
				return;
			}
			if (it.kind === 'chart') {
				S.active = 'charts';
				markActive();
				paintSections();
				return;
			}
			if (it.tile && it.tile.kind === 'scene') {
				runScene(it.tile);
				return;
			}
			scrollToTile(it.id);
		}

		input.addEventListener('input', paint);
		input.addEventListener('keydown', function (e) {
			if (e.key !== 'Enter') { return; }
			e.preventDefault();
			var q = normTxt(input.value);
			if (!q || !searchState.length) { return; }
			/* Entrée sur un premier résultat « scène » : uniquement si la
			   recherche ne laisse qu'une seule possibilité. */
			if (searchState[0].tile && searchState[0].tile.kind === 'scene' && searchState.length > 1) { return; }
			pick(0);
		});
		results.addEventListener('click', function (e) {
			var btn = e.target.closest ? e.target.closest('.hb-res') : null;
			if (!btn) { return; }
			pick(Number(btn.getAttribute('data-i')));
		});
		el.addEventListener('click', function (e) {
			if (e.target.closest && e.target.closest('[data-close]')) { closeSearch(); }
		});
		paint();
		setTimeout(function () {
			if (!S.locked && !S.dead && document.contains(input)) { input.focus(); }
		}, 30);
	}

	/* Amène une tuile sous les yeux : si elle est dans une autre pièce que la
	   vue courante, on repasse d'abord sur « Tout », sinon on ne l'afficherait
	   pas et le survol n'aurait aucun effet visible. */
	function scrollToTile(id) {
		if (!S.tiles[id]) { return; }
		var visible = (S.active === 'all');
		if (!visible) {
			S.rooms.forEach(function (r) {
				if (String(r.id) !== String(S.active)) { return; }
				r.tiles.forEach(function (t) { if (String(t.id) === String(id)) { visible = true; } });
			});
		}
		if (!visible) {
			S.active = 'all';
			markActive();
			paintSections();
		}
		requestAnimationFrame(function () {
			var el = sectionsEl.querySelector('[data-tile="' + id + '"]');
			if (!el) { return; }
			el.scrollIntoView({ block: 'center', behavior: 'smooth' });
			el.classList.add('is-found');
			setTimeout(function () { el.classList.remove('is-found'); }, 2400);
		});
	}

	/* ------------------------------------------------------------------ */
	/*  Réglages d'affichage (par appareil)                                */
	/* ------------------------------------------------------------------ */

	function closePrefs() {
		var el = document.getElementById('hb-prefs');
		if (el && el.parentNode) { el.parentNode.removeChild(el); }
		document.body.classList.remove('hb-noscroll');
		restoreFocus();
	}

	function prefToggleHtml(key, label, hint, on) {
		var lid = 'hb-pref-l-' + key;
		return '<div class="hb-pref"><div class="hb-pref__t"><span id="' + lid + '">' + esc(label) + '</span>' +
			'<span class="hb-pref__h">' + esc(hint) + '</span></div>' +
			'<button type="button" class="hb-switch" data-pref="' + key + '" role="switch" aria-labelledby="' + lid +
			'" aria-checked="' + (on ? 'true' : 'false') + '"><span></span></button></div>';
	}

	function openPrefs() {
		if (S.locked || S.dead) { return; }
		closeSearch();
		closePrefs();
		rememberFocus();
		var hasWidgets = ((S.home && S.home.wallWidgets) || []).length > 0;
		var dens = '';
		[['compact', 'Compact'], ['normal', 'Normal'], ['large', 'Large']].forEach(function (d) {
			dens += '<button type="button" class="hb-seg__b' + (PREFS.density === d[0] ? ' is-on' : '') +
				'" data-density="' + d[0] + '">' + esc(d[1]) + '</button>';
		});
		var html = '<div class="hb-sheet" id="hb-prefs">' +
			'<div class="hb-sheet__backdrop" data-close="1"></div>' +
			'<div class="hb-sheet__panel hb-sheet__panel--prefs" role="dialog" aria-modal="true" aria-label="Affichage">' +
			'<div class="hb-sheet__head"><div><div class="hb-sheet__title">Affichage</div>' +
			'<div class="hb-sheet__sub">Réglages de cet appareil</div></div>' +
			'<button type="button" class="hb-sheet__close" data-close="1" aria-label="Fermer">' + svg('close') + '</button></div>' +
			'<div class="hb-pref"><div class="hb-pref__t"><span>Densité</span>' +
			'<span class="hb-pref__h">Taille des tuiles</span></div><div class="hb-seg hb-seg--prefs">' + dens + '</div></div>' +
			(hasWidgets ? prefToggleHtml('widgets', 'Widgets', 'Consommation, température, météo…', Number(PREFS.widgets)) : '') +
			prefToggleHtml('sections', 'Titres de pièces', 'Nom de la pièce au-dessus de ses tuiles', Number(PREFS.sections)) +
			prefToggleHtml('screen', 'Écran allumé', 'Empêche la tablette de se mettre en veille', Number(PREFS.screen)) +
			'</div></div>';
		var wrap = document.createElement('div');
		wrap.innerHTML = html;
		document.body.appendChild(wrap.firstChild);
		document.body.classList.add('hb-noscroll');
		var panel = document.getElementById('hb-prefs');
		panel.addEventListener('click', function (e) {
			var t = e.target;
			if (t.closest && t.closest('[data-close]')) { closePrefs(); return; }
			var seg = t.closest ? t.closest('[data-density]') : null;
			if (seg) {
				PREFS.density = seg.getAttribute('data-density');
				savePrefs();
				var all = panel.querySelectorAll('[data-density]');
				Array.prototype.forEach.call(all, function (b) { b.classList.toggle('is-on', b === seg); });
				return;
			}
			var sw = t.closest ? t.closest('[data-pref]') : null;
			if (sw) {
				var k = sw.getAttribute('data-pref');
				PREFS[k] = Number(PREFS[k]) ? 0 : 1;
				sw.setAttribute('aria-checked', Number(PREFS[k]) ? 'true' : 'false');
				savePrefs();
				if (k === 'widgets' || k === 'sections') { paintSections(); }
			}
		});
		/* Le focus entre dans la feuille : premier choix de densité. */
		focusDialog(panel, '.hb-seg--prefs button');
	}

	function markPeriod(el, attr, period) {
		Array.prototype.forEach.call(el.querySelectorAll('[' + attr + ']'), function (b) {
			var active = b.getAttribute(attr) === period;
			b.classList.toggle('is-active', active);
			b.setAttribute('aria-pressed', String(active));
		});
	}

	function openSheet(ch, initialPeriod) {
		if (S.locked || S.dead) { return; }
		closeSheet();
		rememberFocus();
		var el = document.createElement('div');
		el.className = 'hb-sheet';
		el.innerHTML = '<div class="hb-sheet__backdrop" data-close="1"></div>' +
			'<div class="hb-sheet__panel" role="dialog" aria-modal="true" aria-label="' + esc(ch.label) + '">' +
			'<div class="hb-sheet__head">' +
			'<div><div class="hb-sheet__title">' + esc(ch.label) + '</div>' +
			'<div class="hb-sheet__sub">' + esc(ch.room) + ' · ' + esc(ch.chart_label) + '</div></div>' +
			'<button class="hb-sheet__close" data-close="1" aria-label="Fermer">' + svg('close') + '</button>' +
			'</div>' +
			'<div class="hb-sheet__value" data-value>—</div>' +
			'<div class="hb-periods" data-periods>' +
			'<button data-period="day" class="is-active">24 h</button>' +
			'<button data-period="week">7 jours</button>' +
			'<button data-period="month">30 jours</button>' +
			'</div>' +
			'<div class="hb-sheet__chart" data-chart></div>' +
			'<div class="hb-sheet__stats" data-stats></div>' +
			'</div>';
		document.body.appendChild(el);
		var period = initialPeriod === 'week' || initialPeriod === 'month' ? initialPeriod : 'day';
		S.sheet = { el: el, ch: ch, period: period };
		document.body.classList.add('hb-noscroll');
		focusDialog(el, '.hb-sheet__close');

		el.addEventListener('click', function (e) {
			if (e.target.closest('[data-close]')) { closeSheet(); return; }
			var p = e.target.closest('[data-period]');
			if (p) {
				S.sheet.period = p.getAttribute('data-period');
				renderSheetChart();
			}
		});
		renderSheetChart();
	}

	var HISTORY_TTL = 300000;

	function chartHistory(id, period) {
		var cache = S.detailCharts;
		var key = id + '|' + period;
		var entry = cache[key];
		if (entry && entry.pending) { return entry.pending; }
		if (entry && Date.now() - entry.ts < HISTORY_TTL) { return Promise.resolve(entry.data); }
		var slot = cache[key] = {};
		slot.pending = api({ action: 'history', cmd_id: id, period: period }).then(function (h) {
			if (cache[key] === slot) { cache[key] = { ts: Date.now(), data: h }; }
			return h;
		}, function (err) {
			if (cache[key] === slot) { delete cache[key]; }
			throw err;
		});
		return slot.pending;
	}

	function renderSheetChart() {
		if (!S.sheet) { return; }
		var sheet = S.sheet;
		var ch = sheet.ch;
		markPeriod(sheet.el, 'data-period', sheet.period);
		var box = sheet.el.querySelector('[data-chart]');
		/* Chaque demande porte un numéro : une réponse tardive d'une période
		   ou d'une autre feuille ne doit pas écraser l'affichage courant. */
		var seq = (sheet.reqSeq = (sheet.reqSeq || 0) + 1);
		sheet.el.querySelector('[data-stats]').textContent = '';
		sheet.el.querySelector('[data-value]').textContent = '—';
		box.innerHTML = '<div class="hb-chart-empty">Chargement…</div>';
		chartHistory(ch.cmd_id, sheet.period).then(function (h) {
			if (S.sheet !== sheet || sheet.reqSeq !== seq) { return; }
			box.innerHTML = bigChart(h.points);
			var st = sheet.el.querySelector('[data-stats]');
			if (h.min === null) {
				st.textContent = 'Aucune donnée sur cette période.';
			} else {
				st.innerHTML = '<span><b>' + fmt(h.min, undefined) + '</b> min</span>' +
					'<span><b>' + fmt(h.avg, undefined) + '</b> moy</span>' +
					'<span><b>' + fmt(h.max, undefined) + '</b> max</span>' +
					'<span><b>' + fmt(h.last, undefined) + '</b> dernier</span>';
			}
			var v = sheet.el.querySelector('[data-value]');
			/* Plus de repli sur la valeur de la tuile principale : la
			   courbe peut porter une autre commande (appareil composite),
			   afficher la mesure principale au-dessus d'un historique vide
			   annonçait une valeur qui n'appartient pas à ce graphique. */
			var last = (h.last === undefined) ? null : h.last;
			v.innerHTML = (last === null ? '—' : fmt(last, undefined)) +
				(h.unit ? '<small>' + esc(h.unit) + '</small>' : '');
		}).catch(function (e) {
			if (S.sheet !== sheet || sheet.reqSeq !== seq) { return; }
			box.innerHTML = '<div class="hb-chart-empty">' + esc(e.message) + '</div>';
		});
	}

	function closeSheet() {
		if (!S.sheet) { return; }
		if (S.sheet.el.parentNode) { S.sheet.el.parentNode.removeChild(S.sheet.el); }
		S.sheet = null;
		document.body.classList.remove('hb-noscroll');
		restoreFocus();
	}

	/* ------------------------------------------------------------------ */
	/*  Feuille de détail (appui long sur une tuile)                       */
	/* ------------------------------------------------------------------ */

	function detailHtml(t) {
		var c = t.caps || {};
		var on = isOn(t);
		var html = '<div class="hb-detail">' +
			'<div class="hb-detail__head">' +
			'<span class="hb-detail__icon">' + svg(t.icon) + '</span>' +
			'<div><div class="hb-detail__title">' + esc(t.label) + '</div>' +
			'<div class="hb-detail__sub">' + esc(t.sub || '') + '</div></div>' +
			'<button class="hb-sheet__close" data-close="1" aria-label="Fermer">' + svg('close') + '</button>' +
			'</div>';
		if (t.kind === 'light') {
			html += detailLightHtml(t, c, on);
		} else if (t.kind === 'thermostat') {
			html += detailThermostatHtml(t, c);
		} else {
			html += detailOtherHtml(t, c, on);
		}
		/* Graphique en plus des options : dès que la tuile a une commande
		   historisée (prise, thermostat, sonde…). Dessiné dans la feuille,
		   sans quitter les commandes. */
		if (t.chart) {
			html += '<div class="hb-detail__chart" data-dchart>' +
				'<div class="hb-detail__charthead">' +
				'<div class="hb-periods">' +
				'<button type="button" data-dperiod="day" class="is-active">24 h</button>' +
				'<button type="button" data-dperiod="week">7 jours</button>' +
				'<button type="button" data-dperiod="month">30 jours</button>' +
				'</div>' +
				'<button type="button" class="hb-detail__expand" data-act="chart">Agrandir</button>' +
				'</div>' +
				'<div data-dchart-body><div class="hb-chart-empty">Chargement…</div></div>' +
				'<div class="hb-sheet__stats" data-dchart-stats></div>' +
				'</div>';
		}
		return html + '</div>';
	}

	/* Feuille de détail — lumière : interrupteur et curseur de luminosité. */
	function detailLightHtml(t, c, on) {
		var bri = c.bri ? num(val(c.bri) ? val(c.bri).value : null) : null;
		/* État inconnu (valeur absente ou équipement désactivé) : la feuille ne
		   doit pas annoncer « Éteinte » à la place de l'utilisateur. */
		var unknown = isUnknown(c.state || (t.state && t.state.id));
		var html = '<div class="hb-detail__row"><button class="hb-bigbtn' + (on && !unknown ? ' is-primary' : '') +
			'" data-act="toggle">' + svg('power') + '<span>' + (unknown ? 'État inconnu' : (on ? 'Allumée' : 'Éteinte')) +
			'</span></button></div>';
		if (c.briSet && c.bri) {
			var bmin = num(c.briMin); if (bmin === null) { bmin = 0; }
			var bmax = num(c.briMax); if (bmax === null) { bmax = 100; }
			var bstep = num(c.briStep) || 1;
			/* Quantifié sur le pas réel : un variateur 0..254 ou un pas 0,25
			   affichait un entier qui ne correspondait pas à la commande. */
			var b = (bri === null) ? Math.max(bmin, Math.round((0 - bmin) / bstep) * bstep + bmin)
				: Math.min(bmax, Math.max(bmin, Math.round((bri - bmin) / bstep) * bstep + bmin));
			b = Math.round(b * 1000) / 1000;
			var bpct = briPct(t, b);
			html += '<div class="hb-slider">' +
				'<input type="range" min="' + bmin + '" max="' + bmax + '" step="' + bstep +
				'" value="' + b + '" data-fill="' + bpct + '" aria-label="Luminosité">' +
				'<span class="hb-slider__pct">' + bpct + ' %</span></div>' +
				'<div class="hb-presets">' +
				[20, 50, 75, 100].map(function (p) {
					var v = Math.round(bmin + (bmax - bmin) * p / 100);
					return '<button data-act="preset" data-value="' + v + '">' + p + ' %</button>';
				}).join('') + '</div>';
		}
		return html;
	}

	/* Feuille de détail — thermostat : température, consigne, modes. */
	function detailThermostatHtml(t, c) {
		var temp = val(c.temp);
		var setp = num(val(c.setpoint) ? val(c.setpoint).value : null);
		var html = '<div class="hb-detail__value">' + esc(temp ? temp.display : '—') +
			'<small>' + esc((temp && temp.unit) || '°C') + '</small></div>';
		if (c.setSetpoint) {
			/* Consigne au curseur : la plage et le pas viennent de la
			   configuration de la commande Jeedom, donc le serveur et
			   l'interface parlent de la même grille. */
			var smin = num(c.spMin), smax = num(c.spMax), sstep = num(c.spStep);
			if (smin === null) { smin = 5; }
			if (smax === null || smax <= smin) { smax = smin + 25; }
			if (sstep === null || sstep <= 0) { sstep = 0.5; }
			smax = alignedMax(smin, smax, sstep);
			/* Consigne inconnue : le curseur se pose au minimum (position
			   technique) mais l'affichage reste « — » — sinon on annonçait
			   « 5 °C » comme une vraie consigne. */
			var cur = (setp === null) ? smin : Math.min(smax, Math.max(smin, setp));
			var spct = Math.round((cur - smin) / (smax - smin) * 100);
			/* Précision déduite du pas : un thermostat au pas de 0,25 affiche
			   la valeur réellement commandée, pas une décimale tronquée. */
			var sdec = setpointDec(smin, sstep);
			html += '<div class="hb-setp">' +
				'<div class="hb-setp__target" data-target>' + (setp === null ? '—' : fmt(cur, sdec)) + '<small>°C</small></div>' +
				'<input class="hb-setp__range" type="range" data-range="setpoint" min="' + smin +
				'" max="' + smax + '" step="' + sstep + '" value="' + cur + '" data-fill="' + spct +
				'" aria-label="Consigne de température">' +
				'<div class="hb-setp__ends"><span>' + fmt(smin, sdec) + '°</span><span>' + fmt(smax, sdec) + '°</span></div>' +
				'</div>';
		}
		if (c.modes && c.modes.length) {
			html += '<div class="hb-seg">' + c.modes.map(function (m) {
				return '<button class="hb-seg__btn' + (modeIsActive(t, m) ? ' is-active' : '') +
					'" data-act="mode" data-cmd="' + m.id + '">' + esc(modeLabel(m.name)) + '</button>';
			}).join('') + '</div>';
		}
		return html;
	}

	/* Feuille de détail — volet, sonde, caméra, état sans On/Off, autre. */
	function detailOtherHtml(t, c, on) {
		var html = '';
		if (t.kind === 'shutter') {
			var st = tileState(t);
			var pos = num(st ? st.value : null);
			html += '<div class="hb-detail__value">' + (pos === null ? '—' : fmt(pos, 0)) +
				'<small>%</small></div><div class="hb-detail__row">' +
				(c.up ? '<button class="hb-bigbtn" data-act="up">Ouvrir</button>' : '') +
				(c.stop ? '<button class="hb-bigbtn" data-act="stop">Stop</button>' : '') +
				(c.down ? '<button class="hb-bigbtn" data-act="down">Fermer</button>' : '') + '</div>';
		} else if (t.kind === 'sensor' || t.kind === 'camera') {
			var s2 = tileState(t);
			html += '<div class="hb-detail__value">' + esc(s2 ? s2.display : '—') +
				(s2 && s2.unit ? '<small>' + esc(s2.unit) + '</small>' : '') + '</div>';
		} else if (!canToggle(t)) {
			/* Tuile d'état sans commande On/Off (présence, statut réseau) : la
			   feuille affiche l'état, pas un bouton qui échouerait. */
			var s3 = tileState(t);
			html += '<div class="hb-detail__value">' + esc((s3 && (s3.display || s3.value)) || '—') + '</div>';
		} else {
			html += '<div class="hb-detail__row"><button class="hb-bigbtn' + (on ? ' is-primary' : '') +
				'" data-act="toggle">' + svg('power') + '<span>' + (on ? 'Allumé' : 'Éteint') +
				'</span></button></div>';
		}
		return html;
	}
	/* Graphique intégré à la feuille de détail. Le cache (5 min) permet au
	   rafraîchissement automatique du panneau de redessiner sans requête ni
	   clignotement. */
	function detailChartData(el, t, period) {
		var box = el ? el.querySelector('[data-dchart-body]') : null;
		var st = S.sheet;
		if (!box || !t || !t.chart || !st) { return; }
		markPeriod(el, 'data-dperiod', period);
		var seq = (st.dseq = (st.dseq || 0) + 1);
		var render = function (h) {
			box.innerHTML = bigChart(h.points);
			var stats = el.querySelector('[data-dchart-stats]');
			if (!stats) { return; }
			if (h.min === null || h.min === undefined) {
				stats.textContent = 'Aucune donnée sur cette période.';
			} else {
				stats.innerHTML = '<span><b>' + fmt(h.min, undefined) + '</b> min</span>' +
					'<span><b>' + fmt(h.avg, undefined) + '</b> moy</span>' +
					'<span><b>' + fmt(h.max, undefined) + '</b> max</span>' +
					'<span><b>' + fmt(h.last, undefined) + '</b> dernier</span>';
			}
		};
		el.querySelector('[data-dchart-stats]').textContent = '';
		box.innerHTML = '<div class="hb-chart-empty">Chargement…</div>';
		chartHistory(t.chart.cmd_id, period).then(function (h) {
			if (S.sheet !== st || st.dseq !== seq || st.kind !== 'detail') { return; }
			render(h);
		}).catch(function (e) {
			if (S.sheet !== st || st.dseq !== seq || st.kind !== 'detail') { return; }
			box.innerHTML = '<div class="hb-chart-empty">' + esc(e.message) + '</div>';
		});
	}

	function openDetail(t) {
		if (S.locked || S.dead) { return; }
		closeSheet();
		rememberFocus();
		var markup = detailHtml(t);
		var el = document.createElement('div');
		el.className = 'hb-sheet';
		el.innerHTML = '<div class="hb-sheet__backdrop" data-close="1"></div>' +
			'<div class="hb-sheet__panel" role="dialog" aria-modal="true" aria-label="' + esc(t.label) + '">' +
			markup + '</div>';
		document.body.appendChild(el);
		applyFillVars(el);
		S.sheet = { el: el, tile: t, kind: 'detail', dperiod: 'day' };
		S.sheet.markup = markup;
		S.sheet.chartId = t.chart && t.chart.cmd_id;
		document.body.classList.add('hb-noscroll');
		focusDialog(el, '.hb-sheet__close');
		detailChartData(el, t, 'day');
		el.addEventListener('click', detailClick);
		el.addEventListener('input', detailInput);
		el.addEventListener('change', detailChange);
		/* Marque l'appui en cours pour que le rafraîchissement automatique ne
		   reconstruise pas le panneau sous le doigt. */
		el.addEventListener('pointerdown', function (e) {
			if (!S.sheet) { return; }
			S.sheet.pressing = true;
			/* Sur quelle commande le doigt s'est posé : un bouton (fermer,
			agrandir, période, action) doit recevoir son clic avant toute
			reconstruction du panneau. */
			S.sheet.downBtn = (e.target && e.target.closest)
				? e.target.closest('[data-close],[data-act],[data-dperiod]') : null;
		});
		var release = function () {
			if (!S.sheet) { return; }
			var hadBtn = !!S.sheet.downBtn;
			S.sheet.pressing = false;
			S.sheet.downBtn = null;
			/* Un geste annulé (pointercancel) ne déclenche pas change : sans
			   cette remise à zéro, S.dragging resterait vrai et la feuille
			   comme les tuiles cesseraient de se rafraîchir. */
			setDragging(false);
			if (S.sheet.retry) {
				S.sheet.retry = false;
				/* 120 ms suffisait à dépasser le clic sur mobile : le panneau
				   était reconstruit entre le lever du doigt et le clic, le
				   bouton Fermer disparaissait et la feuille restait bloquée
				   ouverte. On laisse au clic le temps d'arriver. */
				setTimeout(refreshDetail, hadBtn ? 700 : 120);
			}
		};
		el.addEventListener('pointerup', release);
		el.addEventListener('pointercancel', release);
	}

	function cssAttr(v) {
		return String(v === null || v === undefined ? '' : v)
			.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
	}

	/* Identifie le contrôle focalisé dans le panneau avant reconstruction :
	 * le focus clavier (ou lecteur d'écran) revient ensuite sur le même
	 * bouton / curseur sans attendre une interaction. */
	function panelFocusSelector(panel) {
		var a = document.activeElement;
		if (!panel || !a || a === panel || !panel.contains(a)) { return ''; }
		if (a.hasAttribute && a.hasAttribute('data-close')) { return '.hb-sheet__close'; }
		if (a.hasAttribute && a.hasAttribute('data-dperiod')) {
			return '[data-dperiod="' + cssAttr(a.getAttribute('data-dperiod')) + '"]';
		}
		if (a.hasAttribute && a.hasAttribute('data-act')) {
			var sel = '[data-act="' + cssAttr(a.getAttribute('data-act')) + '"]';
			if (a.hasAttribute('data-cmd')) {
				sel += '[data-cmd="' + cssAttr(a.getAttribute('data-cmd')) + '"]';
			}
			if (a.hasAttribute('data-value')) {
				sel += '[data-value="' + cssAttr(a.getAttribute('data-value')) + '"]';
			}
			return sel;
		}
		if (a.matches && a.matches('input[type="range"]')) {
			var dr = a.getAttribute('data-range');
			return dr ? 'input[type="range"][data-range="' + cssAttr(dr) + '"]' : 'input[type="range"]';
		}
		return '';
	}

	function refocusPanel(panel, selector) {
		if (!panel || !selector) { return; }
		var el = panel.querySelector(selector);
		if (!el) { return; }
		try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
	}

	function refreshDetail() {
		if (S.locked || S.dead || !S.sheet || S.sheet.kind !== 'detail' || S.dragging) { return; }
		/* Ne jamais reconstruire le panneau pendant un appui : le bouton serait
		   détruit avant que son click ne parte. */
		if (S.sheet.pressing) {
			S.sheet.retry = true;
			return;
		}
		var t = S.tiles[String(S.sheet.tile.id)];
		if (!t) { return; }
		S.sheet.tile = t;
		var panel = S.sheet.el.querySelector('.hb-sheet__panel');
		if (panel) {
			var markup = detailHtml(t);
			var id = t.chart && t.chart.cmd_id;
			if (markup === S.sheet.markup && id === S.sheet.chartId) {
				if (t.chart) {
					var period = S.sheet.dperiod || 'day';
					var entry = S.detailCharts[id + '|' + period];
					if (!entry || (!entry.pending && Date.now() - entry.ts >= HISTORY_TTL)) {
						detailChartData(panel, t, period);
					}
				}
				return;
			}
			/* Les valeurs ont changé, mais le panneau se reconstruit sans
			   figer le rafraîchissement : on mémorise le contrôle focalisé
			   (clavier, lecteur d'écran) et on le refocalise après rendu. */
			var focusSel = panelFocusSelector(panel);
			S.sheet.markup = markup;
			S.sheet.chartId = id;
			panel.innerHTML = markup;
			applyFillVars(panel);
			refocusPanel(panel, focusSel);
			var cur = S.sheet.dperiod || 'day';
			detailChartData(panel, t, cur);
		}
	}

	/* Les valeurs de style sont posées via CSSOM et non en attribut inline :
	   la CSP de la PWA n'autorise pas les styles inline. */
	function applyFillVars(scope) {
		if (!scope) { return; }
		Array.prototype.forEach.call(scope.querySelectorAll('[data-fill]'), function (el) {
			el.style.setProperty('--hb-fill', el.getAttribute('data-fill') + '%');
		});
	}

	function detailClick(e) {
		if (S.locked || S.dead) { return; }
		if (e.target.closest('[data-close]')) { closeSheet(); return; }
		/* Période du graphique : n'agit pas sur la domotique, donc traitée
		   avant le contrôle des droits d'action (une sonde n'en a aucun). */
		var dp = e.target.closest('[data-dperiod]');
		if (dp && S.sheet) {
			var per = dp.getAttribute('data-dperiod');
			S.sheet.dperiod = per;
			detailChartData(S.sheet.el, S.sheet.tile, per);
			return;
		}
		var ab = e.target.closest('[data-act="chart"]');
		if (ab && S.sheet && S.sheet.tile && S.sheet.tile.chart) {
			var tc = S.sheet.tile;
			var ch = tc.chart;
			var selectedPeriod = S.sheet.dperiod;
			closeSheet();
			openSheet({
				cmd_id: ch.cmd_id, label: tc.label, room: tc.sub, chart_label: ch.label,
				unit: ch.unit, value: (val(ch.cmd_id) || {}).value, tile_id: tc.id, icon: tc.icon
			}, selectedPeriod);
			return;
		}
		var b = e.target.closest('[data-act]');
		if (!b || !S.sheet) { return; }
		var t = S.sheet.tile;
		var c = t.caps || {};
		if (!canAct(t)) { return; }
		var act = b.getAttribute('data-act');
		if (act === 'toggle') {
			toggle(t);
			setTimeout(refreshDetail, 600);
		} else if (act === 'mode') {
			Array.prototype.forEach.call(S.sheet.el.querySelectorAll('.hb-seg__btn'), function (p) {
				p.classList.toggle('is-active', p === b);
			});
			haptic();
			exec(b.getAttribute('data-cmd'), '');
		} else if (act === 'up' || act === 'down' || act === 'stop') {
			haptic();
			exec(c[act], '');
		} else if (act === 'preset') {
			var v = b.getAttribute('data-value');
			var inp = S.sheet.el.querySelector('input[type="range"]');
			if (inp) {
				inp.value = v;
				inp.style.setProperty('--hb-fill', fillPct(inp) + '%');
			}
			var pct = S.sheet.el.querySelector('.hb-slider__pct');
			if (pct) { pct.textContent = fillPct(inp) + ' %'; }
			haptic();
			exec(c.briSet, v, { id: c.bri, value: v });
			setTimeout(refreshDetail, 600);
		} else if (act === 'chart' && t.chart) {
			var ch = t.chart;
			closeSheet();
			openSheet({
				cmd_id: ch.cmd_id, label: t.label, room: t.sub, chart_label: ch.label,
				unit: ch.unit, value: (val(ch.cmd_id) || {}).value, tile_id: t.id, icon: t.icon
			});
		}
	}

	function detailInput(e) {
		if (S.locked || S.dead) { return; }
		if (!e.target.matches || !e.target.matches('input[type="range"]')) { return; }
		/* Le curseur vient de déplacer sa valeur dans le DOM sans modifier le
		   modèle : la signature ne correspond plus, le prochain rendu doit
		   repartir du modèle (annulation ou refus de la commande). */
		if (S.sheet) { S.sheet.markup = ''; }
		setDragging(true);
		e.target.style.setProperty('--hb-fill', fillPct(e.target) + '%');
		if (e.target.getAttribute('data-range') === 'setpoint') {
			var tgt = S.sheet.el.querySelector('[data-target]');
			if (tgt) {
				tgt.innerHTML = fmt(Number(e.target.value), setpointDec(e.target.min, e.target.step)) + '<small>°C</small>';
			}
			return;
		}
		var pct = S.sheet.el.querySelector('.hb-slider__pct');
		if (pct) { pct.textContent = fillPct(e.target) + '%'; }
	}

	/* Position relative du curseur dans sa plage réelle (min/max lus côté
	   serveur) : afficher la valeur brute serait faux pour un 0-254. */
	function fillPct(inp) {
		var min = Number(inp.min || 0);
		var max = Number(inp.max || 100);
		var v = Number(inp.value);
		if (!(max > min)) { return 0; }
		return Math.round((v - min) / (max - min) * 100);
	}

	function detailChange(e) {
		if (S.locked || S.dead) { return; }
		if (!e.target.matches || !e.target.matches('input[type="range"]')) { return; }
		setDragging(false);
		var t = S.sheet && S.sheet.tile;
		if (!t || !t.caps) { return; }
		if (e.target.getAttribute('data-range') === 'setpoint') {
			/* Une seule requête, au relâchement du curseur. */
			if (!t.caps.setSetpoint || !canAct(t)) { return; }
			haptic();
			exec(t.caps.setSetpoint, e.target.value, { id: t.caps.setpoint, value: e.target.value });
			setTimeout(refreshDetail, 600);
			return;
		}
		if (!t.caps.briSet || !canAct(t)) { return; }
		haptic();
		exec(t.caps.briSet, e.target.value, { id: t.caps.bri, value: e.target.value });
		setTimeout(refreshDetail, 600);
	}

	/* ------------------------------------------------------------------ */
	/*  Navigation : suit la pièce visible au défilement                   */
	/* ------------------------------------------------------------------ */

	var navFollow = { frame: null, current: null };

	function navItems() {
		var box = navList || navEl;
		return box ? box.querySelectorAll('.hb-nav__item[data-room]') : [];
	}

	function centerNavItem(el) {
		var box = navList || navEl;
		if (!box || !el) { return; }
		var r = el.getBoundingClientRect();
		var b = box.getBoundingClientRect();
		var vertical = getComputedStyle(box).flexDirection === 'column';
		if (vertical) {
			box.scrollTop += (r.top - b.top) - (b.height - r.height) / 2;
		} else {
			box.scrollLeft += (r.left - b.left) - (b.width - r.width) / 2;
		}
	}

	function updateNavFromScroll() {
		navFollow.frame = null;
		if (!sectionsEl || S.active !== 'all') { return; }
		var secs = sectionsEl.querySelectorAll('.hb-section[data-room]');
		if (!secs.length) { return; }
		var limit = 120;
		var current = null;
		Array.prototype.forEach.call(secs, function (sec) {
			if (sec.getBoundingClientRect().top <= limit) {
				current = sec.getAttribute('data-room');
			}
		});
		if (current === navFollow.current) { return; }
		navFollow.current = current;
		Array.prototype.forEach.call(navItems(), function (it) {
			var on = current !== null && it.getAttribute('data-room') === current;
			it.classList.toggle('is-current', on);
			if (on) { centerNavItem(it); }
		});
	}

	function scheduleNavFollow() {
		if (navFollow.frame) { return; }
		navFollow.frame = requestAnimationFrame(updateNavFromScroll);
	}

	function resetNavFollow() {
		navFollow.current = null;
		Array.prototype.forEach.call(navItems(), function (it) {
			it.classList.remove('is-current');
		});
	}

	function paintSections() {
		if (S.locked || S.dead) { return; }
		if (S.active === 'charts') {
			sectionsEl.innerHTML = chartsView();
			loadSparks();
			return;
		}
		var html = (S.active === 'all') ? widgetsStrip() : '';
		var emptyAll = true;
		S.rooms.forEach(function (r) { if (r.tiles.length) { emptyAll = false; } });

		if (S.favorites.length && S.active === 'all') {
			html += '<section class="hb-section"><h2 class="hb-section__title">' +
				svg('scene') + '<span>Favoris</span></h2><div class="hb-grid">';
			S.favorites.forEach(function (t) { html += tileHtml(t, true); });
			html += '</div></section>';
		}

		if (S.active === 'all') {
			S.rooms.forEach(function (r) {
				if (r.tiles.length) { html += roomSection(r, true); }
			});
		} else {
			var room = null;
			S.rooms.forEach(function (r) { if (String(r.id) === String(S.active)) { room = r; } });
			if (room) { html += roomSection(room, true); }
		}

		if (emptyAll) {
			html = '<div class="hb-grid"><div class="hb-empty">Aucune commande configurée pour le moment.' +
				(CFG_URL ? '<br><a href="' + esc(CFG_URL) + '">Configurer le tableau de bord</a>' : '') +
				'</div></div>';
		}
		sectionsEl.innerHTML = html;
		applyFillVars(sectionsEl);
		scheduleNavFollow();
	}

	/* Pendant un glissement, les rendus sont différés puis rattrapés dès que le
	   geste se termine : sinon une valeur reçue entre-temps restait affichée
	   dans son ancien état jusqu'au prochain changement réel. */
	function setDragging(v) {
		if (S.locked || S.dead) { return; }
		var was = S.dragging;
		S.dragging = !!v;
		if (S.dragging) { return; }
		if (S.renderDeferred) {
			S.renderDeferred = false;
			refreshTiles();
		}
		/* Ne reconstruire la feuille que si un glissement vient réellement de
		   finir : release() appelle setDragging(false) à chaque lever de
		   doigt, même sans glissement. Avec un appel systématique, le panneau
		   était reconstruit entre pointerup et click, le bouton qui venait
		   d'être touché (Fermer, Agrandir, période) disparaissait avant son
		   clic et la feuille restait bloquée ouverte. */
		if (was && S.sheet && S.sheet.kind === 'detail') {
			setTimeout(refreshDetail, 0);
		}
	}

	/* Rafraîchissement ciblé : ne remplace que les tuiles dont la valeur change */
	function refreshTiles() {
		if (S.dead || S.locked) { return; }
		if (S.dragging) { S.renderDeferred = true; return; }
		if (S.active === 'charts') {
			/* Vue Graphiques ouverte : les mini-courbes et statistiques
			   expiraient (10 min) sans jamais être rechargées tant que la vue
			   restait affichée. */
			var nowS = Date.now();
			var hasExpired = S.charts.some(function (ch) {
				return !S.sparkTs[ch.cmd_id] || (nowS - S.sparkTs[ch.cmd_id]) > 600000;
			});
			if (hasExpired && !S.sparkBusy) {
				S.sparkBusy = true;
				loadSparks().then(function () { S.sparkBusy = false; }, function () { S.sparkBusy = false; });
			}
			return;
		}
		Object.keys(S.tiles).forEach(function (id) {
			var t = S.tiles[id];
			var sig = tileSig(t);
			var els = sectionsEl.querySelectorAll('[data-tile="' + id + '"]');
			if (!els.length) { return; }
			var needs = false;
			Array.prototype.forEach.call(els, function (el) {
				if (el.getAttribute('data-sig') !== sig) { needs = true; }
			});
			if (!needs) { return; }
			Array.prototype.forEach.call(els, function (el) {
				var fav = el.getAttribute('data-fav') === '1';
				var src = fav && S.favById[id] ? S.favById[id] : t;
				var wrap = document.createElement('div');
				wrap.innerHTML = tileHtml(src, fav);
				applyFillVars(wrap);
				if (el.parentNode) { el.parentNode.replaceChild(wrap.firstChild, el); }
			});
		});
	}

	/* ------------------------------------------------------------------ */
	/*  Actions                                                            */
	/* ------------------------------------------------------------------ */

	function setLocal(cmdId, value) {
		if (!cmdId) { return; }
		var prev = S.values[cmdId] || {};
		S.values[cmdId] = { id: cmdId, value: value, display: optimisticDisplay(prev.display, value), unit: prev.unit || '', ts: prev.ts || 0 };
		S.pending[cmdId] = { value: String(value), until: Date.now() + 8000 };
		if (!S.dragging) { refreshTiles(); }
	}

	/* Libellé d'état pendant l'attente de la confirmation : l'ancien libellé
	   restait affiché (« Allumé » alors que l'appareil venait de passer à 0). */
	function optimisticDisplay(prev, value) {
		var v = String(value);
		var on = (value === true || value === 1 || v === '1' || v.toLowerCase() === 'on');
		var pairs = [['Allumé', 'Éteint'], ['Ouvert', 'Fermé'], ['Présence', 'Absence'],
			['Fuite', 'Sec'], ['Fumée', 'Pas de fumée'], ['Actif', 'Inactif']];
		for (var i = 0; i < pairs.length; i++) {
			if (prev === pairs[i][0] || prev === pairs[i][1]) {
				return on ? pairs[i][0] : pairs[i][1];
			}
		}
		return v;
	}

	function exec(cmdId, value, optimistic) {
		if (!cmdId) { return Promise.resolve(); }
		if (S.locked || S.dead) { return Promise.resolve(); }
		if (optimistic) { setLocal(optimistic.id, optimistic.value); }
		return api({ action: 'exec', cmd_id: cmdId, value: value === null || value === undefined ? '' : value }, 'POST')
			.then(function () { setTimeout(poll, 250); })
			.catch(function (e) {
				if (S.locked || S.dead) { return; }
				/* La valeur optimiste ne doit pas rester affichée huit secondes :
				   on retire l'attente et la relecture remet l'état réel. */
				if (optimistic && S.pending[optimistic.id]) { delete S.pending[optimistic.id]; }
				toast('Échec : ' + e.message);
				poll();
			});
	}

	/* Une tuile d'état sans commande On/Off (présence, statut réseau, contact) :
	   il n'y a rien à basculer. */
	function canToggle(t) {
		var c = (t && t.caps) || {};
		return !!(c.on || c.off || c.toggle);
	}

	function toggle(t) {
		var c = t.caps || {};
		var on = isOn(t);
		var cmdId = on ? c.off : c.on;
		if (!cmdId) { cmdId = c.toggle; }
		if (!cmdId) { toast('Aucune commande On/Off trouvée'); return; }
		if (!canAct(t)) { return; }
		var stateId = c.state || (t.state && t.state.id);
		haptic();
		exec(cmdId, '', { id: stateId, value: on ? 0 : 1 });
	}

	/* Tuile visible mais équipement non exécutable (profil restreint) : la
	   commande ne part pas et l'utilisateur est prévenu. */
	function canAct(t) {
		if (t && t.caps && t.caps.canExec === false) {
			toast('Droits insuffisants sur cet équipement');
			return false;
		}
		return true;
	}

	/* ------------------------------------------------------------------ */
	/*  Scénarios et boutons poussoirs                                     */
	/* ------------------------------------------------------------------ */

	var flashTimers = {};

	/* Accusé temporaire dans la sous-ligne de la tuile. Le texte d'origine est
	   mémorisé pour être restauré sans redessiner toute la grille. */
	function flashTile(id, text) {
		if (S.locked || S.dead) { return; }
		var els = sectionsEl.querySelectorAll('[data-tile="' + id + '"]');
		if (!els.length) { return; }
		Array.prototype.forEach.call(els, function (el) {
			el.classList.add('is-flash');
			var sub = el.querySelector('.hb-tile__sub');
			if (sub) {
				if (!sub.hasAttribute('data-orig')) { sub.setAttribute('data-orig', sub.textContent); }
				sub.textContent = text;
			}
		});
		clearTimeout(flashTimers[id]);
		flashTimers[id] = setTimeout(function () {
			if (S.locked || S.dead) { return; }
			Array.prototype.forEach.call(els, function (el) {
				el.classList.remove('is-flash');
				var sub = el.querySelector('.hb-tile__sub');
				if (sub && sub.hasAttribute('data-orig')) {
					sub.textContent = sub.getAttribute('data-orig');
					sub.removeAttribute('data-orig');
				}
			});
		}, 3200);
	}

	function runScene(t) {
		if (S.locked || S.dead || !t.scenario_id || !canAct(t)) { return; }
		haptic();
		flashTile(t.id, 'Envoi…');
		api({ action: 'runScenario', id: t.scenario_id }, 'POST').then(function (r) {
			if (!r || !r.launched) {
				flashTile(t.id, 'Non lancé');
				toast('Scénario non lancé (désactivé ou droits insuffisants)');
				return;
			}
			flashTile(t.id, 'En cours…');
			pollScenario(t, 0);
		}).catch(function (e) {
			if (S.locked || S.dead) { return; }
			flashTile(t.id, 'Échec');
			toast(e.message);
		});
	}

	/* Retour d'exécution réel : on interroge l'état du scénario jusqu'à ce
	   qu'il quitte « starting » / « in progress ». */
	function pollScenario(t, n) {
		if (S.locked || S.dead) { return; }
		if (n > 15) { flashTile(t.id, 'Lancé'); return; }
		setTimeout(function () {
			if (S.locked || S.dead) { return; }
			api({ action: 'scenarioState', ids: t.scenario_id }).then(function (r) {
				if (S.locked || S.dead) { return; }
				var s = r ? r[t.scenario_id] : null;
				if (!s) { flashTile(t.id, 'Lancé'); return; }
				if (s.state === 'starting' || s.state === 'in progress') { pollScenario(t, n + 1); return; }
				flashTile(t.id, 'Terminé');
			}).catch(function () { if (!S.locked && !S.dead) { pollScenario(t, n + 1); } });
		}, 700);
	}

	function pressButton(t) {
		if (!t.cmd_id || !canAct(t)) { return; }
		haptic();
		flashTile(t.id, 'Envoyé');
		exec(t.cmd_id, '');
	}

	function onAct(t, el) {
		var act = el.getAttribute('data-act');
		var c = t.caps || {};
		if (!canAct(t)) { return; }
		if (act === 'mode') {
			var siblings = el.parentNode ? el.parentNode.querySelectorAll('.hb-mode') : [];
			Array.prototype.forEach.call(siblings, function (p) {
				p.classList.toggle('is-active', p === el);
			});
			haptic();
			exec(el.getAttribute('data-cmd'), '');
		} else if (act === 'up' || act === 'down' || act === 'stop') {
			haptic();
			exec(c[act], '');
		}
	}

	function bind() {
		root = document.getElementById('hb-root');
		if (!root) { return false; }
		S.root = root;
		API = root.getAttribute('data-api');
		/* Tableau de bord : la référence résolue vient du shell (identifiant
		   du tableau, ou à défaut paramètre ?b= transmis tel quel). Il est
		   ajouté à chaque appel, donc lecture et écriture visent le même
		   tableau — c'est le serveur qui vérifie ensuite l'appartenance. */
		var boardRef = root.getAttribute('data-board') || '';
		if (boardRef) {
			API += (API.indexOf('?') >= 0 ? '&' : '?') + 'b=' + encodeURIComponent(boardRef);
		}
		CFG_URL = root.getAttribute('data-config') || '';
		EXIT_URL = root.getAttribute('data-exit') || '';

		listen(root, 'click', function (e) {
			if (S.locked || S.dead) { return; }
			var nav = e.target.closest ? e.target.closest('.hb-nav__item') : null;
			if (nav && nav.getAttribute('data-room')) {
				var r = nav.getAttribute('data-room');
				S.active = (r === 'all' || r === 'charts') ? r : Number(r);
				markActive();
				resetNavFollow();
				paintSections();
				window.scrollTo({ top: 0, behavior: 'smooth' });
				scheduleNavFollow();
				return;
			}
			var card = e.target.closest ? e.target.closest('.hb-chartcard') : null;
			if (card) {
				var ch = null;
				S.charts.forEach(function (c) {
					if (String(c.cmd_id) === card.getAttribute('data-chart')) { ch = c; }
				});
				if (ch) { openSheet(ch); }
				return;
			}
			var el = e.target.closest ? e.target.closest('[data-tile]') : null;
			if (!el) { return; }
			/* Le curseur de consigne gère son propre geste. */
			if (e.target.closest && e.target.closest('input[type="range"]')) { return; }
			if (press.fired) { press.fired = false; return; }
			var t = S.tiles[el.getAttribute('data-tile')];
			if (!t) { return; }
			var actEl = e.target.closest('[data-act]');
			if (actEl) { e.preventDefault(); onAct(t, actEl); return; }
			if (t.kind === 'scene') { runScene(t); return; }
			if (t.kind === 'button') { pressButton(t); return; }
			if (t.kind === 'sensor') {
				if (t.chart) {
					openSheet({
						cmd_id: t.chart.cmd_id, label: t.label, room: t.sub,
						chart_label: t.chart.label, unit: t.chart.unit,
						value: (val(t.chart.cmd_id) || {}).value,
						tile_id: t.id, icon: t.icon
					});
				} else {
					openDetail(t);
				}
				return;
			}
			if (t.kind === 'thermostat' || t.kind === 'camera' || t.kind === 'shutter' || !canToggle(t)) {
				openDetail(t);
				return;
			}
			toggle(t);
		});

		listen(root, 'keydown', function (e) {
			if (S.locked || S.dead) { return; }
			if (e.key !== 'Enter' && e.key !== ' ') { return; }
			var el = e.target.closest ? e.target.closest('[data-tile]') : null;
			if (!el) { return; }
			/* Carte graphique : elle porte data-chart ET data-tile ; Entrée ou
			   Espace doit ouvrir l'historique (clic natif du bouton), pas
			   basculer l'appareil. */
			if (el.hasAttribute('data-chart')) { return; }
			/* Un bouton ou curseur à l'intérieur de la tuile garde son propre
			   comportement clavier. */
			if (e.target !== el && e.target.closest('button, input, select, textarea, a')) { return; }
			e.preventDefault();
			var t = S.tiles[el.getAttribute('data-tile')];
			if (!t) { return; }
			if (t.kind === 'scene') { runScene(t); return; }
			if (t.kind === 'button') { pressButton(t); return; }
			if (t.kind === 'sensor') {
				if (t.chart) {
					openSheet({
						cmd_id: t.chart.cmd_id, label: t.label, room: t.sub,
						chart_label: t.chart.label, unit: t.chart.unit,
						value: (val(t.chart.cmd_id) || {}).value,
						tile_id: t.id, icon: t.icon
					});
				} else {
					openDetail(t);
				}
				return;
			}
			if (t.kind === 'thermostat' || t.kind === 'camera' || t.kind === 'shutter' || !canToggle(t)) {
				openDetail(t);
				return;
			}
			toggle(t);
		});

		listen(window, 'scroll', scheduleNavFollow, { passive: true });
		listen(window, 'resize', scheduleNavFollow, { passive: true });

		listen(document, 'keydown', function (e) {
			if (S.locked || S.dead) { return; }
			if (e.key === 'Escape') { closeSheet(); }
		});
		listen(document, 'keydown', trapTab, true);

		/* Appui long (480 ms) => feuille de détail ; appui court => on/off */
		var press = { timer: null, x: 0, y: 0, fired: false };
		S.press = press;

		listen(root, 'pointerdown', function (e) {
			if (S.locked || S.dead) { return; }
			if (!e.target.closest) { return; }
			/* Un curseur dans la tuile : le geste appartient au curseur, pas à
			   la tuile (ni appui long, ni ouverture de la feuille). */
			if (e.target.closest('input[type="range"]')) { return; }
			var el = e.target.closest('[data-tile]');
			if (!el || e.target.closest('[data-act]')) { return; }
			press.x = e.clientX;
			press.y = e.clientY;
			press.fired = false;
			clearTimeout(press.timer);
			press.timer = setTimeout(function () {
				press.timer = null;
				if (S.locked || S.dead) { return; }
				press.fired = true;
				haptic(18);
				var t = S.tiles[el.getAttribute('data-tile')];
				/* Pas de feuille de détail pour une tuile d'action : l'appui
				   long doit tout de même déclencher le scénario/bouton. */
				if (t && (t.kind === 'scene' || t.kind === 'button')) {
					press.fired = false;
					return;
				}
				if (t) { openDetail(t); }
			}, 480);
		});

		/* Consigne réglable depuis la tuile : retour visuel pendant le
		   glissement, une seule requête au relâchement. */
		listen(root, 'input', function (e) {
			if (S.locked || S.dead) { return; }
			var inp = e.target;
			if (!inp.matches || !inp.matches('input[data-range="setpoint"]')) { return; }
			setDragging(true);
			inp.style.setProperty('--hb-fill', fillPct(inp) + '%');
			var card = inp.closest('[data-tile]');
			var lab = card ? card.querySelector('[data-setpoint]') : null;
			if (lab) { lab.innerHTML = fmt(Number(inp.value), setpointDec(inp.min, inp.step)) + '<small>°C</small>'; }
		});

		listen(root, 'change', function (e) {
			if (S.locked || S.dead) { return; }
			var inp = e.target;
			if (!inp.matches || !inp.matches('input[data-range="setpoint"]')) { return; }
			setDragging(false);
			var card = inp.closest('[data-tile]');
			var t = card ? S.tiles[card.getAttribute('data-tile')] : null;
			if (!t || !t.caps || !t.caps.setSetpoint || !canAct(t)) { return; }
			haptic();
			exec(t.caps.setSetpoint, inp.value, { id: t.caps.setpoint, value: inp.value });
		});

		/* Geste interrompu (appel entrant, changement d'application, doigt
		   capté par le navigateur) : sans cette remise à zéro, S.dragging
		   resterait à true et le rafraîchissement des tuiles serait bloqué
		   jusqu'au rechargement. */
		listen(root, 'pointercancel', function (e) {
			if (S.locked || S.dead) { return; }
			if (!e.target.matches || !e.target.matches('input[type="range"]')) { return; }
			setDragging(false);
			refreshTiles();
		});

		listen(root, 'pointermove', function (e) {
			if (S.locked || S.dead) { return; }
			if (!press.timer) { return; }
			if (Math.abs(e.clientX - press.x) > 12 || Math.abs(e.clientY - press.y) > 12) {
				clearTimeout(press.timer);
				press.timer = null;
			}
		});

		listen(root, 'pointerup', function (e) {
			if (S.locked || S.dead) { return; }
			clearTimeout(press.timer);
			press.timer = null;
			/* Curseur relâché sans événement change (retour à la valeur de
			   départ) : le glissement est fini, sinon le rendu restait différé. */
			if (e.target && e.target.matches && e.target.matches('input[type="range"]')) {
				setDragging(false);
			}
		});

		listen(root, 'pointercancel', function () {
			if (S.locked || S.dead) { return; }
			clearTimeout(press.timer);
			press.timer = null;
			press.fired = false;
		});

		return true;
	}

	/* ------------------------------------------------------------------ */
	/*  Synchronisation                                                    */
	/* ------------------------------------------------------------------ */

	function collectIds() {
		var out = {};
		S.rooms.forEach(function (r) {
			r.tiles.forEach(function (t) {
				var c = t.caps || {};
				[c.state, c.bri, c.temp, c.setpoint, (t.state && t.state.id),
					(t.chart && t.chart.cmd_id)].forEach(function (id) {
					if (id) { out[id] = 1; }
				});
			});
		});
		S.favorites.forEach(function (t) {
			var c = t.caps || {};
			[c.state, c.bri, c.temp, c.setpoint, (t.chart && t.chart.cmd_id)].forEach(function (id) {
				if (id) { out[id] = 1; }
			});
		});
		/* Widgets du mode mur : souvent des commandes qui ne sont sur aucune
		   tuile (conso, météo), donc à interroger explicitement. */
		((S.home && S.home.wallWidgets) || []).forEach(function (w) {
			if (w && w.cmd) { out[w.cmd] = 1; }
		});
		return Object.keys(out);
	}

	function status(ok) {
		var dot = document.getElementById('hb-dot');
		var txt = document.getElementById('hb-foot-txt');
		if (!dot) { return; }
		dot.classList.toggle('is-stale', !ok);
		if (txt) { txt.textContent = ok ? 'Synchronisé' : 'Hors ligne — nouvelle tentative…'; }
	}

	function poll() {
		if (S.dead || S.locked || document.hidden || S.polling) { return; }
		var ids = collectIds();
		if (!ids.length) { return; }
		S.polling = true;
		api({ action: 'values', ids: ids.join(',') }).then(function (vals) {
			if (S.dead || S.locked) { S.polling = false; return; }
			var changed = false;
			Object.keys(vals).forEach(function (id) {
				var a = S.values[id];
				var b = vals[id];
				var p = S.pending[id];
				if (p) {
					if (String(b.value) === p.value) { delete S.pending[id]; }
					else if (Date.now() < p.until) { return; }
					else { delete S.pending[id]; }
				}
				/* L'âge de la valeur fait partie de la comparaison : sinon une
				   mesure qui ne change pas n'apprend jamais sa date et la tuile
				   reste « sans âge ». Comparaison à la minute pour ne pas
				   redessiner la grille à chaque seconde. */
				var aMin = (a && a.ts) ? Math.floor(Number(a.ts) / 60) : 0;
				var bMin = (b && b.ts) ? Math.floor(Number(b.ts) / 60) : 0;
				if (!a || String(a.value) !== String(b.value) || String(a.display) !== String(b.display) || aMin !== bMin) {
					S.values[id] = b;
					changed = true;
				}
			});
			/* Une commande demandée puis absente de la réponse (supprimée, droits
			   retirés, tableau devenu inaccessible) ne doit pas garder son ancienne
			   valeur : elle passe en indisponible. */
			ids.forEach(function (raw) {
				var id = String(raw);
				if (vals[id]) { return; }
				var a = S.values[id];
				if (a && a.unavailable) { return; }
				delete S.pending[id];
				S.values[id] = { id: id, value: null, display: '—', unit: (a && a.unit) || '', ts: 0, on: null, unavailable: true };
				changed = true;
			});
			status(true);
			var sum = document.getElementById('hb-summary');
			if (sum) { sum.textContent = summary(); }
			if (changed) { refreshTiles(); }
			if (S.active === 'charts') { updateChartCards(); }
			if (S.sheet && S.sheet.kind === 'detail') { refreshDetail(); }
			if (wall.asleep) { wallPaint(); }
			refreshWidgets();
			S.polling = false;
		}).catch(function (e) {
			S.polling = false;
			if (S.dead || S.locked) { return; }
			if (e && e.session) { lockSession(e.message); return; }
			status(false);
		});
	}

	function schedule() {
		clearInterval(S.timer);
		S.timer = setInterval(poll, Math.max(2, Number(S.home.refresh) || 3) * 1000);
	}

	/* ------------------------------------------------------------------ */
	/*  Démarrage                                                          */
	/* ------------------------------------------------------------------ */

	function indexTiles() {
		S.tiles = {};
		S.rooms.forEach(function (r) {
			r.tiles.forEach(function (t) { S.tiles[String(t.id)] = t; });
		});
	}

	function seedValues() {
		S.rooms.forEach(function (r) {
			r.tiles.forEach(function (t) {
				var c = t.caps || {};
				if (t.state && t.state.id) { S.values[t.state.id] = t.state; }
				if (t.extra) {
					Object.keys(t.extra).forEach(function (k) {
						var id = c[k];
						if (id) { S.values[id] = t.extra[k]; }
					});
				}
			});
		});
	}

	function boot() {
		/* Une nouvelle exécution du script (navigation Jeedom sans rechargement)
		   doit d'abord faire taire l'instance précédente : ses minuteries,
		   ses écouteurs et ses réponses en vol ne doivent pas survivre au
		   remplacement de la vue. */
		if (!document.getElementById('hb-root')) { return; }
		var previous = window[INSTANCE_KEY];
		if (previous && previous !== instanceApi && typeof previous.destroy === 'function') {
			try { previous.destroy(); } catch (e) {}
		}
		if (!bind()) { return; }
		window[INSTANCE_KEY] = instanceApi;

		/* Coquille servie sans session Jeedom : on explique au lieu de renvoyer
		   vers le dashboard. Le tableau s'affichera dès qu'une session existe
		   sur ce domaine (l'IP locale et le DNS Jeedom sont deux origines). */
		if (root.getAttribute('data-auth') === '0') {
			var loginUrl = root.getAttribute('data-login') || '/';
			root.innerHTML = '<div class="hb-empty hb-empty--error">' +
				'<p><strong>Session Jeedom absente sur cette adresse.</strong></p>' +
				'<p>Le tableau de bord lit ses données avec ta session Jeedom. Ouvre Jeedom sur ce ' +
				'même domaine, connecte-toi, puis reviens ici.</p>' +
				'<p><a class="hb-btn" href="' + esc(loginUrl) + '">Ouvrir Jeedom</a> ' +
				'<button type="button" class="hb-btn" id="hb-retry">Réessayer</button></p>' +
				'</div>';
			/* Pas de gestionnaire inline : la CSP de la PWA interdit les
			   attributs onclick (script-src-attr 'none'). */
			var retry = document.getElementById('hb-retry');
			if (retry) {
				retry.addEventListener('click', function () { location.reload(); });
			}
			return;
		}
		/* Service worker : uniquement sur la page PWA (pas sur le dashboard
		   Jeedom, où il n'a rien à faire). */
		if ('serviceWorker' in navigator && /\/plugins\/homeboard\/pwa\//.test(location.pathname)) {
			listen(window, 'load', function () {
				navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
			});
		}
		loadPrefs();
		S.abort = ('AbortController' in window) ? new AbortController() : null;
		applyPrefs();
		/* Le verrou d'écran ne peut être demandé qu'après un geste : on réessaie
		   à chaque appui tant qu'il n'est pas obtenu. */
		listen(document, 'pointerdown', keepAwake);
		listen(document, 'visibilitychange', function () {
			if (!document.hidden) { keepAwake(); }
		});
		listen(document, 'keydown', function (e) {
			if (S.locked || S.dead) { return; }
			var k = (e.key || '').toLowerCase();
			if ((k === 'k' && (e.ctrlKey || e.metaKey)) || (k === '/' && !/^(input|textarea)$/i.test((e.target.tagName || '')))) {
				e.preventDefault();
				openSearch();
				return;
			}
			if (k === 'escape') {
				if (document.getElementById('hb-search')) { closeSearch(); }
				else if (document.getElementById('hb-prefs')) { closePrefs(); }
			}
		});
		api({ action: 'layout' }).then(function (data) {
			S.rooms = data.rooms || [];
			S.favorites = data.favorites || [];
			S.charts = data.charts || [];
			S.favById = {};
			S.favorites.forEach(function (t) { S.favById[String(t.id)] = t; });
			S.home = data.home || S.home;
			indexTiles();
			seedValues();
			buildShell();
			paintNav();
			paintHead();
			applyWallMode();
			paintSections();
			schedule();
			poll();
		}).catch(function (e) {
			if (S.dead || S.locked) { return; }
			if (e && e.session) { lockSession(e.message); return; }
			root.innerHTML = '<div class="hb-empty hb-empty--error">Impossible de charger le tableau de bord.<br>' +
				esc(e.message) + '</div>';
		});

		listen(document, 'visibilitychange', function () {
			if (document.hidden) {
				if (S.dragging) { setDragging(false); }
				syncAwake();
				return;
			}
			syncAwake();
			poll();
		});

		S.clockTimer = setInterval(clockTick, 20000);

		listen(window, 'beforeinstallprompt', function (e) {
			e.preventDefault();
			S.installEvent = e;
			if (headEl) { paintHead(); }
		});

		/* Surveillance légère : si la vue est retirée du document par Jeedom,
		   on libère tout (une seule fois). L'identité de la racine compte :
		   un nouveau #hb-root portant le même identifiant ne doit pas faire
		   croire que l'ancienne vue est toujours la bonne. */
		if (window.MutationObserver && document.body) {
			S.guard = new MutationObserver(function () {
				if (document.getElementById('hb-root') !== root || !document.documentElement.contains(root)) {
					destroy();
				}
			});
			S.guard.observe(document.body, { childList: true, subtree: true });
		}
		listen(window, 'pagehide', function (e) {
			/* Restauration depuis le cache de navigation (bfcache) : on met en
			   pause au lieu de détruire, sinon la page revenait figée. */
			if (e.persisted) {
				clearInterval(S.timer); S.timer = null;
				clearInterval(S.clockTimer);
				clearInterval(wall.clockTimer); clearInterval(wall.driftTimer);
				clearTimeout(wall.timer);
				S.paused = true;
				return;
			}
			destroy();
		});
		listen(window, 'pageshow', function (e) {
			if (!e.persisted || !S.paused || S.dead || S.locked) { return; }
			S.paused = false;
			schedule();
			poll();
			S.clockTimer = setInterval(clockTick, 20000);
			applyWallMode();
		});
	}

	/* Jeedom navigue de page en page sans recharger le document : quand
	   #hb-root disparaît, intervalles, verrous et voile doivent être libérés
	   (sinon un second polling tourne en parallèle des écouteurs de l'ancienne
	   vue). */
	/* Horloge, âge des mesures et résumé : un seul tic partagé par le
	   démarrage et la reprise après bfcache. */
	function clockTick() {
		if (S.dead || S.locked) { return; }
		if (!S.dragging && S.active !== 'charts') { refreshTiles(); }
		var c = document.getElementById('hb-clock');
		if (!c) { return; }
		var now = new Date();
		c.textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
		var d = document.getElementById('hb-date');
		if (d) { d.textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); }
		var sum = document.getElementById('hb-summary');
		if (sum) { sum.textContent = summary(); }
	}

	function destroy() {
		if (S.dead) { return; }
		S.dead = true;
		S.polling = false;
		S.detailCharts = {};
		clearInterval(S.timer);
		S.timer = null;
		clearInterval(S.clockTimer);
		S.clockTimer = null;
		clearInterval(wall.clockTimer);
		clearInterval(wall.driftTimer);
		clearTimeout(wall.timer);
		if (S.abort) { try { S.abort.abort(); } catch (e) {} S.abort = null; }
		if (wake.lock && wake.lock.release) { try { wake.lock.release(); } catch (e) {} }
		wake.lock = null;
		wake.pending = false;
		document.body.classList.remove('hb-asleep', 'hb-noscroll', 'hb-wall', 'hb-wall-oled',
			'hb-d-regular', 'hb-d-compact', 'hb-d-large', 'hb-no-widgets', 'hb-no-sections');
		/* Les classes plein écran sont posées par homeboard.live.js pour la
		   racine courante : les garder si elles appartiennent déjà à la vue
		   qui remplace celle-ci (scripts exécutés avant la destruction). */
		var liveOwner = window[LIVE_KEY];
		var keepLive = !!(liveOwner && liveOwner !== S.root &&
			document.documentElement.contains(liveOwner));
		if (!keepLive) { document.body.classList.remove('hb-live', 'hb-live-full'); }
		/* La référence globale appartient à son propriétaire : quand celui-ci
		   est détruit, libérer la racine détachée. Une référence déjà posée
		   par la vue qui remplace celle-ci n'est pas concernée. */
		if (liveOwner && liveOwner === S.root) { window[LIVE_KEY] = null; }
		if (S.sheet) { closeSheet(); }
		/* N'enlève que le voile créé par cette instance : un voile posé par
		   la vue qui a remplacé celle-ci ne lui appartient pas. */
		if (S.lockEl && S.lockEl.parentNode) { S.lockEl.parentNode.removeChild(S.lockEl); }
		S.lockEl = null;
		['hb-search', 'hb-prefs'].forEach(function (id) {
			var el = document.getElementById(id);
			if (el && el.parentNode) { el.parentNode.removeChild(el); }
		});
		/* Le voile mural est créé avec une classe seule : le retirer par
		   référence, pas par identifiant, pour ne laisser aucune mesure. */
		if (wall.el && wall.el.parentNode) { wall.el.parentNode.removeChild(wall.el); }
		wall.el = null;
		if (S.guard) { try { S.guard.disconnect(); } catch (e) {} S.guard = null; }
		if (window[INSTANCE_KEY] === instanceApi) { window[INSTANCE_KEY] = null; }
		wall.bound = false;
		wall.asleep = false;
		(S.listeners || []).forEach(function (l) {
			try { l.target.removeEventListener(l.type, l.fn, l.opts); } catch (e) {}
		});
		S.listeners = [];
		S.tiles = {};
		S.rooms = [];
	}

	/* API d'instance publiée sur window pour que l'exécution suivante du
	   script détruise celle-ci avant de monter sa propre vue. */
	var instanceApi = { destroy: destroy };

	/* Point d'observation pour le diagnostic, actif seulement avec #debug dans
	   l'adresse : permet de lire l'état interne depuis la console du navigateur
	   sans exposer quoi que ce soit en usage normal. */
	if (location.hash === '#debug') {
		window.HB = {
			S: S, PREFS: PREFS, scrollToTile: scrollToTile, searchIndex: searchIndex,
			openSearch: openSearch, closeSearch: closeSearch, prefs: function () { return PREFS; }
		};
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot);
	} else {
		boot();
	}
})();
