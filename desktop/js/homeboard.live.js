/* Homeboard — vue tableau de bord dans Jeedom (page plugin, plein écran).
   Pose les classes qui activent les règles de mise en page regroupées dans
   homeboard.css (body.hb-live / body.hb-live-full) : aucun <style> inline. */
(function () {
	'use strict';
	var root = document.getElementById('hb-root');
	if (!root) { return; }
	document.body.classList.add('hb-live');
	if (root.getAttribute('data-full') === '1') {
		document.body.classList.add('hb-live-full');
	}
})();
