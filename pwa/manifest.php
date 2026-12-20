<?php
/* Homeboard — manifeste PWA.
 * Généré en PHP car le serveur web de Jeedom refuse les fichiers .json
 * dans /plugins. Le nom de l'application suit le réglage du plugin.
 */

require_once dirname(__FILE__) . '/../../../core/php/core.inc.php';
include_file('core', 'authentification', 'php');
header('Cache-Control: private, no-store');

$name = 'Maison';
if (isConnect()) {
	$configured = trim((string) config::byKey('homeName', 'homeboard', ''));
	if ($configured !== '') {
		$name = $configured;
	}
}

/* Manifeste lié au tableau demandé : sans cela, une PWA installée depuis
   « Mur du salon?b=mur » redémarrait toujours sur le tableau par défaut.
   (Plusieurs installations qui partagent le même start_url peuvent aussi être
   prises l'une pour l'autre par le navigateur.) La référence transmise est
   l'identifiant résolu : un slug réattribué ou un ancien slug numérique ne
   doit pas changer le tableau au redémarrage. */
$startUrl = './index.php';
$appId = './index.php';
if (isConnect() && isset($_GET['b']) && is_string($_GET['b']) && $_GET['b'] !== '') {
	try {
		$hbBoard = homeboard::board((string) $_GET['b']);
		if (is_array($hbBoard) && !empty($hbBoard['id'])) {
			$ref = rawurlencode((string) (int) $hbBoard['id']);
			$startUrl = './index.php?b=' . $ref;
			$appId = './index.php?b=' . $ref;
		}
	} catch (homeboardException $e) {
		/* Tableau réattribué ou retiré : manifeste générique, sans référence,
		   pour que le démarrage retombe sur le tableau par défaut au lieu
		   de produire une exception. */
		http_response_code(200);
		$startUrl = './index.php';
		$appId = './index.php';
	}
}

header('Content-Type: application/manifest+json; charset=utf-8');

echo json_encode(array(
	'name' => $name,
	'short_name' => $name,
	'description' => 'Tableau de bord domotique Jeedom',
	'lang' => 'fr',
	'id' => $appId,
	'start_url' => $startUrl,
	'scope' => './',
	'display' => 'standalone',
	'display_override' => array('standalone', 'minimal-ui'),
	'orientation' => 'any',
	'background_color' => '#0a0a0b',
	'theme_color' => '#0a0a0b',
	'icons' => array(
		array('src' => './icons/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'),
		array('src' => './icons/icon-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'),
		array('src' => './icons/icon-maskable-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'),
	),
), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);