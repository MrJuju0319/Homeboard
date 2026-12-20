/* Homeboard — vue tableau de bord dans Jeedom (page plugin, plein écran).
   Pose les classes qui activent les règles de mise en page regroupées dans
   homeboard.css (body.hb-live / body.hb-live-full) : aucun <style> inline. */
(function () {
	'use strict';
	var root = document.getElementById('hb-root');
	if (!root) { return; }
	document.body.classList.add('hb-live');
	document.body.classList.toggle('hb-live-full', root.getAttribute('data-full') === '1');
	/* Propriétaire des classes : une instance précédente détruite après
	   l'exécution de ce script ne doit pas les retirer. */
	window.__homeboardLiveRoot = root;
})();
