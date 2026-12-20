<?php
/* Homeboard — application autonome (PWA).
 * Cette page sert le shell de l'application ; toutes les données passent
 * par core/ajax/homeboard.ajax.php (session Jeedom obligatoire).
 */

require_once dirname(__FILE__) . '/../../../core/php/core.inc.php';
include_file('core', 'authentification', 'php');
header('Cache-Control: private, no-store');

/* Pas de session Jeedom : on sert quand même la coquille (neutre, sans
   donnée) et la page affiche un message explicite avec un lien vers Jeedom.
   Un renvoi silencieux vers le dashboard laissait croire que l'adresse du
   tableau était cassée, alors qu'il manquait seulement la session sur ce
   domaine (l'IP locale et le DNS Jeedom sont deux origines distinctes). */
$hbAuth = isConnect() ? '1' : '0';

/* Coquille générique avant authentification : le nom configuré de la maison
   et le tableau demandé ne sont résolus que pour une session valide. */
$homeName = $hbAuth === '1' ? (string) config::byKey('homeName', 'homeboard', 'Maison') : 'Maison';
$cssVer = @filemtime(dirname(__FILE__) . '/../desktop/css/homeboard.css');
$jsVer = @filemtime(dirname(__FILE__) . '/../desktop/js/homeboard.js');
/* Le HTML dépend de la session et ne doit pas être conservé. */
$cfgUrl = '../../../index.php?v=d&p=plugin&id=homeboard';
/* Tableau de bord demandé (?b=slug ou ?b=id). Une valeur inconnue n'est pas
   une erreur : l'API retombe sur le tableau par défaut, l'affichage reste
   cohérent. On transmet ensuite la référence résolue (l'identifiant du
   tableau), jamais le slug : un ancien slug numérique comme « 101 » peut
   désigner un autre tableau que l'identifiant 101, et un slug réattribué
   ferait basculer silencieusement l'écran. L'identifiant reste stable. */
$boardRef = '';
$hbRefused = false;
if ($hbAuth === '1' && isset($_GET['b']) && is_string($_GET['b']) && $_GET['b'] !== '') {
	/* Un tableau est un équipement Jeedom : on résout par slug ou par id
	   (l'identifiant est prioritaire). Une valeur inconnue laisse la main
	   au tableau par défaut. Un refus (slug réattribué, tableau disparu en
	   cours de session) est intercepté ici : pas de trace dans la page. */
	try {
		$hbBoard = homeboard::board((string) $_GET['b']);
		if (is_array($hbBoard) && !empty($hbBoard['id'])) {
			$boardRef = (string) (int) $hbBoard['id'];
		}
	} catch (homeboardException $e) {
		$hbRefused = true;
		http_response_code(403);
		header('Content-Type: text/html; charset=utf-8');
	}
}
$manifestHref = './manifest.php' . ($boardRef !== '' ? '?b=' . rawurlencode($boardRef) : '');
?>
<!DOCTYPE html>
<html lang="fr">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
	<title><?php echo htmlspecialchars($homeName); ?></title>
	<meta name="theme-color" content="#0a0a0b">
	<meta name="apple-mobile-web-app-capable" content="yes">
	<meta name="mobile-web-app-capable" content="yes">
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
	<meta name="apple-mobile-web-app-title" content="<?php echo htmlspecialchars($homeName); ?>">
	<link rel="manifest" href="<?php echo htmlspecialchars($manifestHref); ?>">
	<link rel="apple-touch-icon" href="./icons/icon-192.png">
	<link rel="icon" href="./icons/icon-192.png">
	<link rel="stylesheet" href="../../../core/php/getResource.php?file=plugins/homeboard/desktop/css/homeboard.css&v=<?php echo $cssVer; ?>">
</head>
<body class="hb-standalone">
<?php if ($hbRefused) { ?>
	<div id="hb-root" class="hb-app-root" data-refused="1">
		<div class="hb-empty hb-empty--error" role="alert">
			<p><strong>Ce tableau de bord n'est plus disponible sur cette adresse.</strong></p>
			<p>Il a été réattribué ou supprimé. Ouvre Homeboard depuis Jeedom pour retrouver le tableau à jour.</p>
			<p><a class="hb-btn" href="<?php echo htmlspecialchars($cfgUrl); ?>">Ouvrir Homeboard dans Jeedom</a></p>
		</div>
	</div>
<?php } else { ?>
	<div id="hb-root"
	     data-api="../core/ajax/homeboard.ajax.php"
	     data-board="<?php echo htmlspecialchars($boardRef); ?>"
	     data-auth="<?php echo $hbAuth; ?>"
	     data-login="../../../index.php?v=d"
	     data-config="<?php echo htmlspecialchars($cfgUrl); ?>"></div>
	<script src="../../../core/php/getResource.php?file=plugins/homeboard/desktop/js/homeboard.js&v=<?php echo $jsVer; ?>"></script>
<?php } ?>
</body>
</html>