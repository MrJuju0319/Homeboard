<?php
/* This file is part of Jeedom. */

/* Homeboard — vue tableau de bord dans Jeedom (plein écran).
 *
 * Elle est appelée par la page du plugin quand une adresse de tableau est
 * demandée : index.php?v=d&p=homeboard&m=homeboard&board=<id|slug>.
 * L'usage courant reste la PWA (plugins/homeboard/pwa/index.php?b=<slug>),
 * identique et installable sur l'écran d'accueil. */

if (!isConnect()) {
	throw new Exception('{{401 - Accès non autorisé}}');
}

$hbConfigUrl = isConnect('admin')
	? 'index.php?v=d&p=plugin&id=' . homeboard::PLUGIN_ID
	: '';

$hbBoardRef = (string) init('board', init('b', ''));

/* Plein écran par défaut : la page occupe tout l'écran, sans barre Jeedom,
   comme un design en &fullscreen=1. Ajouter &fullscreen=0 à l'URL pour
   retrouver l'habillage Jeedom. */
$hbFull = (string) init('fullscreen', '1') !== '0';
$hbExitUrl = $hbFull ? 'index.php?v=d&p=homeboard&m=homeboard&board=' . urlencode($hbBoardRef) . '&fullscreen=0' : '';
?>

<?php include_file('desktop', 'homeboard', 'css', homeboard::PLUGIN_ID); ?>

<div id="hb-root" class="hb-app-root"
     data-api="plugins/<?php echo homeboard::PLUGIN_ID; ?>/core/ajax/homeboard.ajax.php"
     data-board="<?php echo htmlspecialchars($hbBoardRef); ?>"
     data-config="<?php echo $hbConfigUrl; ?>"
     data-exit="<?php echo $hbExitUrl; ?>"
     data-full="<?php echo $hbFull ? '1' : '0'; ?>"></div>

<?php /* Mise en page de la vue plein écran : classes body posées par
         desktop/js/homeboard.live.js (aucun style inline, CSP homogène). */ ?>
<?php include_file('desktop', 'homeboard.live', 'js', homeboard::PLUGIN_ID); ?>

<?php include_file('desktop', 'homeboard', 'js', homeboard::PLUGIN_ID); ?>
