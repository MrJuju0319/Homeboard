/* Homeboard — administration (tableaux, tuiles, widgets, import, pièces).
   Fichier séparé : servi par getResource.php, donc les chaînes {{…}} y sont
   traduites comme dans le reste de Jeedom. La configuration initiale arrive
   par le bloc JSON #hb-admin-cfg écrit par desktop/php/homeboard.php. */
(function () {
	'use strict';

	var CFG = JSON.parse(document.getElementById('hb-admin-cfg').textContent);

	var API = 'plugins/homeboard/core/ajax/homeboard.ajax.php';
	var ICONS = CFG.icons;
	var KIND_LABELS = {
		auto: 'Automatique', light: 'Lumière', thermostat: 'Thermostat', sensor: 'Sonde',
		switch: 'Prise', shutter: 'Volet', camera: 'Caméra', button: 'Bouton', scene: 'Scène'
	};

	/* eqId : tableau en cours d'édition. 0 tant que l'équipement n'est pas
	   enregistré — les tuiles n'ont pas de support avant. */
	var HB = {
		rooms: CFG.rooms,
		tiles: [], scenes: [], picked: null, timer: null,
		eqId: CFG.eqId
	};

	function esc(s) {
		return String(s === null || s === undefined ? '' : s)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
	}

	function call(action, data) {
		if (!HB.eqId) {
			return Promise.reject(new Error('{{Enregistre d\'abord le tableau de bord}}'));
		}
		var body = new URLSearchParams();
		body.append('action', action);
		body.append('b', HB.eqId);
		Object.keys(data || {}).forEach(function (k) { body.append(k, data[k]); });
		return fetch(API, { method: 'POST', body: body, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (j) {
				if (!j || j.state !== 'ok') { throw new Error((j && j.result) || 'Erreur inconnue'); }
				return j.result;
			});
	}

	function ok(msg) { jeedomUtils.showAlert({ message: msg, level: 'success' }); }
	/* Les messages d'erreur viennent du serveur (PHP, PDO, plugins tiers) et
	   sont rendus en HTML par la boîte d'alerte : on les échappe. */
	function ko(e) {
		var raw = (e && e.message) ? String(e.message) : String(e);
		var txt = raw.replace(/<[^>]*>/g, '').replace(/[&<>"]/g, function (c) {
			return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;'));
		});
		jeedomUtils.showAlert({ message: txt, level: 'danger' });
	}

	function iconOptions(sel) {
		/* Valeur vide = icône automatique (déduite du type) : sans cette
		   option, une simple sauvegarde remplaçait l'icône auto par « home ». */
		var out = '<option value=""' + (!sel ? ' selected' : '') + '>{{Automatique}}</option>';
		ICONS.forEach(function (i) {
			out += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + i + '</option>';
		});
		return out;
	}

	function roomOptions(sel) {
		var out = '<option value="0">—</option>';
		HB.rooms.forEach(function (r) {
			out += '<option value="' + r.id + '"' + (Number(sel) === Number(r.id) ? ' selected' : '') + '>' +
				esc(r.name) + '</option>';
		});
		return out;
	}

	function kindOptions(sel, allowed) {
		var out = '';
		Object.keys(KIND_LABELS).forEach(function (k) {
			if (allowed && allowed.indexOf(k) === -1) { return; }
			out += '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + KIND_LABELS[k] + '</option>';
		});
		return out;
	}
	/* Le scan porte sur des commandes d'information : Bouton et Scène n'ont
	   pas de sens et faisaient échouer tout l'import. */
	var SCAN_KINDS = ['auto', 'light', 'switch', 'sensor', 'thermostat', 'shutter', 'camera'];

	function sizeOptions(sel) {
		var map = { normal: 'Normale', wide: 'Large', tall: 'Haute' };
		var out = '';
		Object.keys(map).forEach(function (k) {
			out += '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + map[k] + '</option>';
		});
		return out;
	}

	function renderTiles() {
		var tb = document.querySelector('#hb-tiles tbody');
		if (!tb) { return; }
		var html = '';
		HB.tiles.forEach(function (t, i) {
			html += '<tr class="hb-admin__row" data-id="' + t.id + '">' +
				'<td>' + (i + 1) + '</td>' +
				'<td><select class="form-control hb-t-room">' + roomOptions(t.room_id) + '</select></td>' +
				'<td><strong>' + esc(t.eq_name) + '</strong><br><small class="text-muted">' + esc(t.cmd_name) +
				' (' + esc(t.generic_type || '—') + ') — ' + esc(t.state) + ' ' + esc(t.unite) + '</small></td>' +
				'<td><input type="text" class="form-control hb-t-label" value="' + esc(t.label) + '"></td>' +
				'<td><select class="form-control hb-t-kind">' + kindOptions(t.kind) + '</select></td>' +
				'<td><select class="form-control hb-t-icon">' + iconOptions(t.icon) + '</select></td>' +
				'<td><select class="form-control hb-t-size">' + sizeOptions(t.size) + '</select></td>' +
				'<td class="text-center"><input type="checkbox" class="hb-t-fav"' + (Number(t.isFavorite) ? ' checked' : '') + '></td>' +
				'<td><input type="number" class="form-control hb-mini hb-t-pos" value="' + (t.pos || 0) + '"></td>' +
				'<td class="text-center"><i class="fas fa-trash cursor hb-del-tile" title="{{Supprimer}}"></i></td>' +
				'</tr>';
		});
		tb.innerHTML = html || '<tr><td colspan="10" class="text-center text-muted">{{Aucune tuile}}</td></tr>';
	}

	/* ---------------- Scènes ---------------- */

	function renderScenes() {
		var tb = document.querySelector('#hb-scenes tbody');
		if (!tb) { return; }
		var used = {};
		HB.tiles.forEach(function (t) {
			if (String(t.kind) === 'scene' && Number(t.scenario_id)) {
				used[Number(t.scenario_id)] = true;
			}
		});
		var html = '';
		(HB.scenes || []).forEach(function (s) {
			var active = Number(s.isActive) ? true : false;
			html += '<tr data-scenario="' + s.id + '">' +
				'<td><strong>' + esc(s.name) + '</strong>' +
				(active ? '' : ' <small class="text-muted">({{désactivé}})</small>') + '</td>' +
				'<td>' + esc(s.state || '—') + '</td>' +
				'<td class="text-center">' + (used[Number(s.id)] ? '<i class="fas fa-check text-success"></i>' : '—') + '</td>' +
				'<td class="text-center"><button type="button" class="btn btn-xs btn-primary hb-scene-add"' +
				(active && !used[Number(s.id)] ? '' : ' disabled') + '>{{Ajouter}}</button></td>' +
				'</tr>';
		});
		tb.innerHTML = html || '<tr><td colspan="4" class="text-center text-muted">{{Aucun scénario}}</td></tr>';
	}

	document.addEventListener('click', function (e) {
		var b = e.target.closest ? e.target.closest('.hb-scene-add') : null;
		if (!b) { return; }
		var tr = b.closest('tr[data-scenario]');
		if (!tr) { return; }
		call('saveTile', {
			id: 0,
			room_id: document.getElementById('hb-scene-room').value,
			scenario_id: tr.getAttribute('data-scenario'),
			kind: 'scene',
			label: '',
			icon: 'play',
			size: 'normal',
			isFavorite: 0,
			pos: HB.tiles.length
		}).then(function () {
			ok('{{Scène ajoutée au tableau}}');
			return loadTiles();
		}).catch(ko);
	});

	/* ---------------- Mode mur (widgets) ---------------- */

	var WALL = { widgets: [] };

	function syncWallJson() {
		var inp = document.getElementById('hb-wall-widgets-json');
		if (inp) {
			inp.value = JSON.stringify(WALL.widgets.map(function (w) {
				return { cmd: Number(w.cmd), label: String(w.label || '') };
			}));
		}
	}

	function renderWallWidgets() {
		var tb = document.getElementById('hb-wall-widgets');
		if (!tb) { return; }
		if (!WALL.widgets.length) {
			tb.innerHTML = '<tr><td class="text-center text-muted" colspan="3">{{Aucun widget — le voile n\'affichera que l\'heure}}</td></tr>';
			syncWallJson();
			return;
		}
		var html = '';
		WALL.widgets.forEach(function (w, i) {
			html += '<tr data-i="' + i + '">' +
				'<td><input type="text" class="form-control input-sm hb-wall-label" value="' + esc(w.label) + '"></td>' +
				'<td class="text-center"><small class="text-muted">#' + w.cmd + '</small></td>' +
				'<td class="text-center"><i class="fas fa-times cursor hb-wall-del" title="{{Retirer}}"></i></td>' +
				'</tr>';
		});
		tb.innerHTML = html;
		syncWallJson();
	}

	function initWallWidgets(raw) {
		var list = [];
		try {
			list = JSON.parse(raw || '[]');
		} catch (e) {
			list = [];
		}
		WALL.widgets = (Array.isArray(list) ? list : []).map(function (w) {
			return { cmd: Number(w && w.cmd ? w.cmd : w), label: String((w && w.label) || '') };
		}).filter(function (w) { return w.cmd > 0; }).slice(0, 4);
		renderWallWidgets();
	}

	var wallSearch = document.getElementById('hb-wall-search');
	var wallResults = document.getElementById('hb-wall-results');
	var wallTimer = null;

	if (wallSearch) {
		wallSearch.addEventListener('input', function () {
			clearTimeout(wallTimer);
			var q = wallSearch.value.trim();
			wallTimer = setTimeout(function () {
				call('searchCmd', { q: q, limit: 20 }).then(function (rows) {
					var infos = (rows || []).filter(function (r) { return r.type === 'info'; });
					if (!infos.length) {
						wallResults.innerHTML = '<div class="hb-search-item text-muted">{{Aucun résultat}}</div>';
						wallResults.style.display = '';
						return;
					}
					var html = '';
					infos.forEach(function (r) {
						html += '<div class="hb-search-item" data-id="' + r.id +
							'" data-label="' + esc(r.eq + ' — ' + r.name) + '">' +
							'<strong>' + esc(r.eq) + '</strong> — ' + esc(r.name) +
							' <small>(' + esc(r.unite || '—') + ')</small></div>';
					});
					wallResults.innerHTML = html;
					wallResults.style.display = '';
				}).catch(ko);
			}, 260);
		});

		wallResults.addEventListener('click', function (e) {
			var item = e.target.closest('.hb-search-item[data-id]');
			if (!item) { return; }
			if (WALL.widgets.length >= 4) {
				jeedomUtils.showAlert({ message: '{{Quatre widgets au maximum}}', level: 'warning' });
				return;
			}
			var id = Number(item.getAttribute('data-id'));
			var dup = WALL.widgets.some(function (w) { return w.cmd === id; });
			if (!dup) {
				WALL.widgets.push({ cmd: id, label: item.getAttribute('data-label') });
				renderWallWidgets();
			}
			wallSearch.value = '';
			wallResults.style.display = 'none';
		});
	}

	document.addEventListener('click', function (e) {
		var del = e.target.closest ? e.target.closest('.hb-wall-del') : null;
		if (!del) { return; }
		var tr = del.closest('tr[data-i]');
		if (!tr) { return; }
		WALL.widgets.splice(Number(tr.getAttribute('data-i')), 1);
		renderWallWidgets();
	});

	document.addEventListener('input', function (e) {
		if (!e.target.classList || !e.target.classList.contains('hb-wall-label')) { return; }
		var tr = e.target.closest('tr[data-i]');
		if (!tr) { return; }
		var i = Number(tr.getAttribute('data-i'));
		if (WALL.widgets[i]) {
			WALL.widgets[i].label = e.target.value;
			syncWallJson();
		}
	});

	/* ---------------- Recherche de commande ---------------- */

	var searchInput = document.getElementById('hb-cmd-search');
	var resultsEl = document.getElementById('hb-cmd-results');
	var pickedEl = document.getElementById('hb-cmd-picked');

	if (searchInput) {
		searchInput.addEventListener('input', function () {
			clearTimeout(HB.timer);
			var q = searchInput.value.trim();
			if (q.length < 2) { resultsEl.style.display = 'none'; return; }
			HB.timer = setTimeout(function () {
				call('searchCmd', { q: q, limit: 40 }).then(function (rows) {
					if (!rows || !rows.length) {
						resultsEl.innerHTML = '<div class="hb-search-item text-muted">{{Aucun résultat}}</div>';
						resultsEl.style.display = '';
						return;
					}
					var html = '';
					rows.forEach(function (r) {
						html += '<div class="hb-search-item" data-id="' + r.id + '" data-type="' + esc(r.type) +
							'" data-kind="' + esc(r.kind || '') + '">' +
							'<strong>' + esc(r.eq) + '</strong> — ' + esc(r.name) +
							' <small>(' + esc(r.type) + ', ' + esc(r.gt || '—') + ')</small></div>';
					});
					resultsEl.innerHTML = html;
					resultsEl.style.display = '';
				}).catch(ko);
			}, 220);
		});

		resultsEl.addEventListener('click', function (e) {
			var item = e.target.closest('.hb-search-item[data-id]');
			if (!item) { return; }
			HB.picked = {
				id: Number(item.getAttribute('data-id')),
				label: item.textContent.trim(),
				type: item.getAttribute('data-type') || '',
				kind: item.getAttribute('data-kind') || ''
			};
			/* Une commande d'action ne peut être qu'une tuile « Bouton » : on
			   choisit le type tout de suite au lieu de laisser échouer l'ajout. */
			if (HB.picked.type === 'action') {
				var kindSel = document.getElementById('hb-tile-kind');
				if (kindSel && kindSel.value !== 'button') {
					for (var ki = 0; ki < kindSel.options.length; ki++) {
						if (kindSel.options[ki].value === 'button') { kindSel.value = 'button'; break; }
					}
				}
			}
			pickedEl.innerHTML = '<i class="fas fa-check-circle text-success"></i> ' + esc(HB.picked.label) +
				' <i class="fas fa-times cursor hb-unpick" title="{{Retirer}}"></i>';
			pickedEl.style.display = '';
			resultsEl.style.display = 'none';
		});

		pickedEl.addEventListener('click', function (e) {
			if (!e.target.closest('.hb-unpick')) { return; }
			HB.picked = null;
			pickedEl.style.display = 'none';
			pickedEl.innerHTML = '';
		});
	}

	/* ---------------- Tuiles ---------------- */

	var addTileBtn = document.getElementById('hb-add-tile');
	if (addTileBtn) {
		addTileBtn.addEventListener('click', function () {
			if (!HB.picked) {
				jeedomUtils.showAlert({ message: '{{Choisis d\'abord une commande Jeedom}}', level: 'danger' });
				return;
			}
			call('saveTile', {
				id: 0,
				room_id: document.getElementById('hb-tile-room').value,
				cmd_id: HB.picked.id,
				label: document.getElementById('hb-tile-label').value,
				kind: document.getElementById('hb-tile-kind').value,
				icon: document.getElementById('hb-tile-icon').value,
				size: document.getElementById('hb-tile-size').value,
				isFavorite: 0,
				pos: HB.tiles.length
			}).then(function () {
				HB.picked = null;
				pickedEl.style.display = 'none';
				pickedEl.innerHTML = '';
				document.getElementById('hb-tile-label').value = '';
				return loadTiles();
			}).catch(ko);
		});
	}

	var saveTilesBtn = document.getElementById('hb-save-tiles');
	if (saveTilesBtn) {
		saveTilesBtn.addEventListener('click', function () {
			/* Seuls les champs réellement modifiés sont envoyés : un second
			   onglet ne peut plus écraser avec ses anciennes valeurs une
			   colonne modifiée ailleurs entre-temps. */
			var rows = [];
			var snap = {};
			(HB.tiles || []).forEach(function (t) { snap[String(t.id)] = t; });
			document.querySelectorAll('#hb-tiles tbody tr[data-id]').forEach(function (tr) {
				var id = tr.getAttribute('data-id');
				var orig = snap[id];
				if (!orig) { return; }
				var now = {
					room_id: String(tr.querySelector('.hb-t-room').value),
					label: String(tr.querySelector('.hb-t-label').value),
					kind: String(tr.querySelector('.hb-t-kind').value),
					icon: String(tr.querySelector('.hb-t-icon').value),
					size: String(tr.querySelector('.hb-t-size').value),
					isFavorite: tr.querySelector('.hb-t-fav').checked ? '1' : '0',
					pos: String(tr.querySelector('.hb-t-pos').value)
				};
				var diff = { id: id };
				var changed = false;
				Object.keys(now).forEach(function (k) {
					var before = (k === 'isFavorite') ? (Number(orig[k]) ? '1' : '0') : String(orig[k] === undefined || orig[k] === null ? '' : orig[k]);
					if (before !== now[k]) { diff[k] = now[k]; changed = true; }
				});
				if (changed) { rows.push(diff); }
			});
			if (!rows.length) { ok('{{Aucune modification à enregistrer}}'); return; }
			call('saveTiles', { rows: JSON.stringify(rows) }).then(function (res) {
				if (res.rejected) {
					jeedomUtils.showAlert({
						message: res.updated + ' {{tuile(s) enregistrée(s),}} ' + res.rejected + ' {{refusée(s)}}' +
							(res.errors && res.errors.length ? '<br><small>' + esc(res.errors.join(' · ')) + '</small>' : ''),
						level: 'warning'
					});
				} else {
					ok(res.updated + ' {{tuile(s) enregistrée(s)}}');
				}
				return loadTiles();
			}).catch(ko);
		});
	}

	document.addEventListener('click', function (e) {
		var del = e.target.closest ? e.target.closest('.hb-del-tile') : null;
		if (!del) { return; }
		var tr = del.closest('tr[data-id]');
		if (!tr) { return; }
		call('deleteTile', { id: tr.getAttribute('data-id') }).then(function () {
			return loadTiles();
		}).catch(ko);
	});

	/* ---------------- Import automatique ---------------- */

	var SCAN = [];
	var scanGen = 0;

	function updateScanCount() {
		var n = 0;
		SCAN.forEach(function (r) { if (r.selected && !r.already) { n++; } });
		var el = document.getElementById('hb-scan-count');
		if (el) {
			el.textContent = n + (n > 1 ? ' tuiles sélectionnées' : ' tuile sélectionnée');
		}
	}

	function renderScan() {
		var room = document.getElementById('hb-filter-room').value;
		var hide = document.getElementById('hb-hide-imported').checked;
		var html = '';
		(SCAN || []).forEach(function (r, i) {
			if (room !== '*' && (r.room || r.object) !== room) { return; }
			if (hide && r.already) { return; }
			html += '<tr data-i="' + i + '">' +
				'<td class="text-center"><input type="checkbox" class="hb-scan-x" data-i="' + i + '"' +
				(r.already ? ' disabled' : (r.selected ? ' checked' : '')) + '></td>' +
				'<td>' + esc(r.eq_name) + '</td>' +
				'<td>' + esc(r.cmd_name) + '<br><small class="text-muted">' + esc(r.gt || '—') + '</small></td>' +
				'<td>' + esc(r.room || r.object || '—') + '</td>' +
				'<td><input type="text" class="form-control input-sm hb-scan-label" value="' + esc(r.label) + '"></td>' +
				'<td><select class="form-control input-sm hb-scan-kind">' + kindOptions(r.kind, SCAN_KINDS) + '</select></td>' +
				'</tr>';
		});
		document.querySelector('#hb-scan-table tbody').innerHTML = html ||
			'<tr><td colspan="6" class="text-center text-muted">{{Aucune commande à importer}}</td></tr>';
		updateScanCount();
	}

	var scanBtn = document.getElementById('hb-scan');
	if (scanBtn) {
		scanBtn.addEventListener('click', function () {
			scanBtn.disabled = true;
			scanGen++;
			var gen = scanGen, board = HB.eqId;
			function current() { return gen === scanGen && board === HB.eqId; }
			call('scan').then(function (rows) {
				/* Réponse d'un scan précédent (changement de tableau, second
				   clic) : ignorée au lieu d'écraser SCAN. */
				if (!current()) { return; }
				/* Modèle unique : coche, libellé et type vivent dans SCAN, pas
				   seulement dans le DOM — un changement de filtre reconstruit le
				   tableau sans perdre les choix déjà faits. */
				SCAN = (rows || []).map(function (r) {
					return {
						eq_id: r.eq_id, eq_name: r.eq_name, cmd_id: r.cmd_id, cmd_name: r.cmd_name,
						object: r.object, room: r.room, room_id: r.room_id || 0, room_icon: r.room_icon, gt: r.gt, unit: r.unit,
						icon: r.icon, historized: r.historized, already: !!r.already,
						kind: r.kind || 'auto', label: r.label || r.cmd_name,
						selected: !r.already
					};
				});
				document.getElementById('hb-scan-wrap').style.display = '';
				renderScan();
			}).catch(function (e) {
				if (current()) { ko(e); }
			}).then(function () { if (current()) { scanBtn.disabled = false; } });
		});
	}
	var filterRoom = document.getElementById('hb-filter-room');
	if (filterRoom) { filterRoom.addEventListener('change', renderScan); }
	var hideImported = document.getElementById('hb-hide-imported');
	if (hideImported) { hideImported.addEventListener('change', renderScan); }

	function syncScanRow(tr) {
		var i = Number(tr.getAttribute('data-i'));
		var row = SCAN[i];
		if (!row) { return; }
		var cb = tr.querySelector('.hb-scan-x');
		if (cb) { row.selected = !!cb.checked; }
		var lb = tr.querySelector('.hb-scan-label');
		if (lb) { row.label = lb.value; }
		var kd = tr.querySelector('.hb-scan-kind');
		if (kd) { row.kind = kd.value; }
	}

	document.addEventListener('input', function (e) {
		if (e.target.classList && e.target.classList.contains('hb-scan-label')) {
			var tr = e.target.closest('tr[data-i]');
			if (tr) { syncScanRow(tr); }
		}
	});

	document.addEventListener('change', function (e) {
		if (e.target.id === 'hb-scan-all') {
			/* Seules les lignes visibles (filtre de pièce courant) changent :
			   la case générale ne cochait plus des lignes masquées que
			   l'import envoyait ensuite sans que l'utilisateur les voie. */
			document.querySelectorAll('#hb-scan-table tbody tr[data-i]').forEach(function (tr) {
				var cb = tr.querySelector('.hb-scan-x');
				if (!cb || cb.disabled) { return; }
				cb.checked = e.target.checked;
				var row = SCAN[Number(tr.getAttribute('data-i'))];
				if (row) { row.selected = e.target.checked; }
			});
			updateScanCount();
			return;
		}
		if (e.target.classList && (e.target.classList.contains('hb-scan-x') || e.target.classList.contains('hb-scan-kind'))) {
			var tr = e.target.closest('tr[data-i]');
			if (tr) { syncScanRow(tr); }
			updateScanCount();
		}
	});

	var importBtn = document.getElementById('hb-do-import');
	if (importBtn) {
		importBtn.addEventListener('click', function () {
			/* Tout ce qui est coché dans le modèle est importé, même si le
			   filtre de pièce masque certaines lignes. */
			var rows = [];
			SCAN.forEach(function (r) {
				if (!r.selected || r.already) { return; }
				rows.push({
					cmd_id: r.cmd_id,
					label: r.label,
					kind: r.kind,
					room: r.room || r.object || '',
					room_id: r.room_id || 0,
					object: r.object,
					room_icon: r.room_icon,
					favorite: r.favorite ? 1 : 0
				});
			});
			if (!rows.length) { ko({ message: '{{Aucune tuile sélectionnée}}' }); return; }
			call('import', { rows: JSON.stringify(rows) }).then(function (res) {
				ok(res.created + ' {{tuile(s) importée(s)}}' + (res.skipped ? ', ' + res.skipped + ' {{déjà présente(s)}}' : ''));
				document.getElementById('hb-scan-wrap').style.display = 'none';
				SCAN = [];
				return loadTiles();
			}).catch(ko);
		});
	}

	/* ---------------- Chargement ---------------- */

	function refreshRoomSelects() {
		['hb-tile-room', 'hb-scene-room'].forEach(function (sid) {
			var sel = document.getElementById(sid);
			if (!sel) { return; }
			var cur = sel.value;
			var html = '';
			HB.rooms.forEach(function (r) {
				html += '<option value="' + Number(r.id) + '">' + esc(r.name) + '</option>';
			});
			sel.innerHTML = html;
			if (cur && sel.querySelector('option[value="' + cur + '"]')) { sel.value = cur; }
		});
		var f = document.getElementById('hb-filter-room');
		if (f) {
			var curF = f.value;
			var htmlF = '<option value="*">{{Toutes les pièces}}</option>';
			HB.rooms.forEach(function (r) { htmlF += '<option value="' + esc(r.name) + '">' + esc(r.name) + '</option>'; });
			f.innerHTML = htmlF;
			f.value = curF || '*';
			if (f.value !== curF) { f.value = '*'; }
		}
	}

	var loadSeq = 0;

	function loadTiles() {
		var seq = ++loadSeq;
		return call('adminData').then(function (d) {
			/* Réponse d'un tableau précédent (changement rapide) : ignorée. */
			if (seq !== loadSeq) { return; }
			HB.tiles = d.tiles || [];
			var hadRooms = HB.rooms.length;
			HB.rooms = (d.rooms || []).map(function (r) { return { id: r.id, name: r.name }; });
			if (d.board) { paintBoardUrl(d.board); }
			/* Un import peut créer des pièces : les listes déroulantes doivent
			   les voir. */
			if (hadRooms !== HB.rooms.length) { refreshRoomSelects(); }
			renderTiles();
			return call('scenarios').then(function (list) {
				if (seq !== loadSeq) { return; }
				HB.scenes = list || [];
				renderScenes();
			}).catch(function () { if (seq === loadSeq) { renderScenes(); } });
		}).catch(function (e) {
			if (seq !== loadSeq) { return; }
			var tb = document.querySelector('#hb-tiles tbody');
			if (tb) { tb.innerHTML = '<tr><td colspan="10" class="text-center text-danger">' + esc(e.message) + '</td></tr>'; }
		});
	}

	/* Adresse PWA du tableau courant : mise à jour à chaque changement
	   d'équipement, sans quoi on copiait l'adresse du tableau précédent. */
	function paintBoardUrl(board) {
		var slug = board && board.slug ? String(board.slug) : '';
		var bid = board && board.id ? Number(board.id) : 0;
		var base = CFG.pwaBase;
		var url = base + (slug ? '?b=' + encodeURIComponent(slug) : '');
		var t = document.getElementById('hb-pwa-url');
		if (t) { t.textContent = url; }
		var a = document.getElementById('hb-pwa-open');
		if (a) { a.setAttribute('href', url); a.style.display = bid ? '' : 'none'; }
		var c = document.getElementById('hb-pwa-id');
		if (c) { c.textContent = '?b=' + (bid || '<id>'); }
	}

	function applyEqId(id, wallRaw) {
		++loadSeq;
		++scanGen;
		if (scanBtn) { scanBtn.disabled = false; }
		HB.eqId = Number(id) || 0;
		/* Contexte neuf : ni sélection de commande, ni scan du tableau précédent. */
		HB.picked = null;
		if (pickedEl) { pickedEl.style.display = 'none'; pickedEl.innerHTML = ''; }
		SCAN = [];
		var sw = document.getElementById('hb-scan-wrap');
		if (sw) { sw.style.display = 'none'; }
		document.getElementById('hb-tiles-body').style.display = HB.eqId ? '' : 'none';
		document.getElementById('hb-tiles-locked').style.display = HB.eqId ? 'none' : '';
		initWallWidgets(wallRaw);
		if (HB.eqId) {
			loadTiles();
		} else {
			HB.tiles = [];
			renderTiles();
		}
	}

	/* Le core remplit le formulaire de l'équipement puis appelle printEqLogic
	   (template plugin.js) : on s'appuie sur ce rappel au lieu d'un délai fixe. */
	window.printEqLogic = function (data) {
		var id = Number(data && data.id) || 0;
		var json = document.getElementById('hb-wall-widgets-json');
		applyEqId(id, json ? json.value : '[]');
	};

	/* Un seul tableau : le bouton de suppression standard est neutralisé, sinon
	   le dernier partirait et l'application n'aurait plus rien à afficher. Le
	   serveur refuse de son côté (preRemove), ceci évite l'aller-retour. */
	var nbBoards = CFG.nbBoards;
	if (nbBoards <= 1) {
		var btRemove = document.querySelector('.eqLogicAction[data-action="remove"]');
		if (btRemove) {
			btRemove.classList.add('disabled');
			btRemove.style.opacity = '0.5';
			btRemove.setAttribute('title', '{{Le dernier tableau de bord ne peut pas être supprimé}}');
			/* Le clic est intercepté avant le gestionnaire du core : on explique
			   au lieu de laisser un bouton qui ne fait rien. */
			btRemove.addEventListener('click', function (e) {
				e.preventDefault();
				e.stopPropagation();
				jeedomUtils.showAlert({
					message: '{{Le dernier tableau de bord ne peut pas être supprimé : crée d\'abord un autre tableau.}}',
					level: 'warning'
				});
			}, true);
		}
	}

	/* Après une sauvegarde, le core recharge la page avec ?id= : eqId vient du
	   serveur, il suffit de charger les tuiles. */
	if (HB.eqId) {
		document.getElementById('hb-tiles-body').style.display = '';
		document.getElementById('hb-tiles-locked').style.display = 'none';
		initWallWidgets(CFG.wallWidgets);
		loadTiles();
	} else {
		document.getElementById('hb-tiles-body').style.display = 'none';
		document.getElementById('hb-tiles-locked').style.display = '';
		renderTiles();
		renderWallWidgets();
	}
})();