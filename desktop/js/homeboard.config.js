/* Homeboard — configuration du plugin : réglages généraux et pièces. */
(function () {
	'use strict';

	var CFG = JSON.parse(document.getElementById('hb-config-cfg').textContent);

	var API = 'plugins/homeboard/core/ajax/homeboard.ajax.php';
	var ICONS = CFG.icons;
	var HB = { rooms: [] };

	function esc(s) {
		return String(s === null || s === undefined ? '' : s)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
	}

	function call(action, data) {
		var body = new URLSearchParams();
		body.append('action', action);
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
		var out = '';
		ICONS.forEach(function (i) {
			out += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + i + '</option>';
		});
		return out;
	}

	function renderRooms() {
		var tb = document.querySelector('#hb-rooms tbody');
		var html = '';
		HB.rooms.forEach(function (r, i) {
			html += '<tr class="hb-admin__row" data-id="' + r.id + '">' +
				'<td>' + (i + 1) + '</td>' +
				'<td><input type="text" class="form-control hb-room-name" value="' + esc(r.name) + '"></td>' +
				'<td><select class="form-control hb-room-icon">' + iconOptions(r.icon) + '</select></td>' +
				'<td><input type="number" class="form-control hb-mini hb-room-pos" value="' + (r.pos || 0) + '"></td>' +
				'<td class="text-center"><input type="checkbox" class="hb-room-vis"' + (Number(r.isVisible) ? ' checked' : '') + '></td>' +
				'<td class="text-center"><i class="fas fa-trash cursor hb-del-room" title="{{Supprimer}}"></i></td>' +
				'</tr>';
		});
		tb.innerHTML = html || '<tr><td colspan="6" class="text-center text-muted">{{Aucune pièce}}</td></tr>';
	}

	function load() {
		return call('adminData').then(function (d) {
			HB.rooms = d.rooms || [];
			renderRooms();
		}).catch(ko);
	}

	document.getElementById('hb-save-settings').addEventListener('click', function () {
		call('saveSettings', {
			homeName: document.getElementById('hb-home-name').value,
			showClock: document.getElementById('hb-show-clock').checked ? 1 : 0,
			refresh: document.getElementById('hb-refresh').value
		}).then(function () { ok('{{Réglages enregistrés}}'); }).catch(ko);
	});

	/* ---------------- Pièces ---------------- */

	document.getElementById('hb-add-room').addEventListener('click', function () {
		call('saveRoom', { id: 0, name: '{{Nouvelle pièce}}', icon: 'home', pos: HB.rooms.length, isVisible: 1 })
			.then(load).then(function () { ok('{{Pièce ajoutée}}'); }).catch(ko);
	});

	document.getElementById('hb-save-rooms').addEventListener('click', function () {
		var rows = document.querySelectorAll('#hb-rooms tbody tr[data-id]');
		var chain = Promise.resolve();
		Array.prototype.forEach.call(rows, function (tr) {
			var id = tr.getAttribute('data-id');
			var data = {
				id: id,
				name: tr.querySelector('.hb-room-name').value,
				icon: tr.querySelector('.hb-room-icon').value,
				pos: tr.querySelector('.hb-room-pos').value,
				isVisible: tr.querySelector('.hb-room-vis').checked ? 1 : 0
			};
			chain = chain.then(function () { return call('saveRoom', data); });
		});
		chain.then(load).then(function () { ok('{{Pièces enregistrées}}'); }).catch(ko);
	});

	document.addEventListener('click', function (e) {
		var del = e.target.closest('.hb-del-room');
		if (del) {
			var tr = del.closest('tr[data-id]');
			if (!confirm('{{Supprimer cette pièce ? Une pièce qui contient des tuiles ne peut pas être supprimée.}}')) { return; }
			call('deleteRoom', { id: tr.getAttribute('data-id') })
				.then(load).then(function () { ok('{{Pièce supprimée}}'); }).catch(ko);
		}
	});


	load();
})();
