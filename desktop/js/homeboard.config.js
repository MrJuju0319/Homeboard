/* Homeboard — configuration du plugin : réglages généraux. */
(function () {
	'use strict';

	var API = 'plugins/homeboard/core/ajax/homeboard.ajax.php';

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

	document.getElementById('hb-save-settings').addEventListener('click', function () {
		call('saveSettings', {
			homeName: document.getElementById('hb-home-name').value,
			showClock: document.getElementById('hb-show-clock').checked ? 1 : 0,
			refresh: document.getElementById('hb-refresh').value
		}).then(function () { ok('{{Réglages enregistrés}}'); }).catch(ko);
	});
})();
