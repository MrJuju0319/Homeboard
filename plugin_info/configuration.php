<?php
/* This file is part of Jeedom. */

/* Homeboard — configuration du plugin.
 *
 * Ne reste ici que ce qui est commun à tous les tableaux : l'identité de la
 * maison et le rythme de rafraîchissement. Les tableaux sont des équipements :
 * leur nom, leur objet, leur état, leur voile et leurs tuiles se règlent sur
 * la page du plugin (Gestion → Mes tableaux de bord).
 */

if (!isConnect('admin')) {
	throw new Exception('{{401 - Accès non autorisé}}');
}

$homeName = config::byKey('homeName', 'homeboard', 'Maison');
$showClock = (int) config::byKey('showClock', 'homeboard', 1);
$refresh = (int) config::byKey('refresh', 'homeboard', 3);
$boardCount = count(homeboard::boards());
$dashUrl = 'index.php?v=d&p=homeboard&m=homeboard';
?>
<div class="hb-admin">

	<form class="form-horizontal">

		<fieldset>
			<legend><i class="fas fa-home"></i> {{Général}}</legend>
			<div class="form-group">
				<label class="col-sm-3 control-label">{{Nom de la maison}}</label>
				<div class="col-sm-4">
					<input type="text" class="form-control" id="hb-home-name" value="<?php echo htmlspecialchars($homeName); ?>">
					<span class="help-block">{{Affiché en haut du tableau de bord}}</span>
				</div>
			</div>
			<div class="form-group">
				<label class="col-sm-3 control-label">{{Horloge}}</label>
				<div class="col-sm-4">
					<input type="checkbox" id="hb-show-clock" <?php echo $showClock ? 'checked' : ''; ?>>
					<span class="help-block">{{Afficher l'heure et la date en haut de l'écran}}</span>
				</div>
			</div>
			<div class="form-group">
				<label class="col-sm-3 control-label">{{Rafraîchissement}}</label>
				<div class="col-sm-3">
					<div class="input-group">
						<input type="number" class="form-control" id="hb-refresh" min="2" max="30" value="<?php echo $refresh; ?>">
						<span class="input-group-addon">{{secondes}}</span>
					</div>
					<span class="help-block">{{Intervalle de mise à jour des états (2 à 30 s)}}</span>
				</div>
			</div>
			<div class="form-group">
				<div class="col-sm-offset-3 col-sm-6">
					<button type="button" class="btn btn-success" id="hb-save-settings">
						<i class="fas fa-check-circle"></i> {{Enregistrer}}
					</button>
				</div>
			</div>
		</fieldset>

		<fieldset>
			<legend><i class="fas fa-tachometer-alt"></i> {{Tableaux de bord}}</legend>
			<p class="help-block">
				{{Chaque tableau de bord est un équipement Jeedom : un pour l'écran mural du salon, un pour le
				téléphone, un pour la technique. Son nom, son objet parent, son état actif, son mode mur et ses
				tuiles se règlent sur sa propre page.}}
			</p>
			<div class="form-group">
				<div class="col-sm-offset-3 col-sm-6">
					<a class="btn btn-primary" href="<?php echo $dashUrl; ?>">
						<i class="fas fa-th-list"></i> {{Gérer les tableaux de bord}}
					</a>
					<span class="help-block">
						<?php echo $boardCount > 1
							? $boardCount . ' {{tableaux créés}}'
							: ($boardCount === 1 ? '{{1 tableau créé}}' : '{{Aucun tableau pour le moment}}'); ?>
					</span>
				</div>
			</div>
		</fieldset>

	</form>
</div>

<?php
include_file('desktop', 'homeboard.config', 'js', 'homeboard');
?>
