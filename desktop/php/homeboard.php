<?php
/* This file is part of Jeedom. */

/* Homeboard — liste des tableaux de bord.
 *
 * Un tableau de bord EST un équipement Jeedom (type homeboard) : il a un nom,
 * un objet parent, un état actif/visible, ses droits, et il se crée, se
 * duplique et se supprime avec les boutons standards de Jeedom. Ses tuiles et
 * son comportement de veille lui appartiennent.
 *
 * La vue plein écran reste servie par la même page quand une adresse de
 * tableau est demandée : index.php?v=d&p=homeboard&m=homeboard&board=<id|slug>.
 */

/* Vue d'affichage : simple session, pas de profil administrateur (le lien de
   configuration y est masqué pour les autres profils). Le contrôle admin ne
   concerne que la gestion des tableaux, plus bas. */
if ((string) init('board') !== '' || (string) init('b') !== '') {
	require dirname(__FILE__) . '/homeboard_live.php';
	return;
}

if (!isConnect('admin')) {
	throw new Exception('{{401 - Accès non autorisé}}');
}

$plugin = plugin::byId('homeboard');
sendVarToJS('eqType', $plugin->getId());
$eqLogics = eqLogic::byType($plugin->getId());

/* Tableau affiché dans le formulaire : ?id=<équipement>, sinon le premier. */
$hbEq = null;
if ((string) init('id') !== '') {
	$candidate = eqLogic::byId((int) init('id'));
	if (is_object($candidate) && $candidate->getEqType_name() === 'homeboard') {
		$hbEq = $candidate;
	}
}
if (!is_object($hbEq) && count($eqLogics)) {
	$hbEq = $eqLogics[0];
}
$hbEqId = is_object($hbEq) ? (int) $hbEq->getId() : 0;
if ($hbEqId > 0) {
	homeboard::useBoard($hbEqId);
}

$hbConf = is_object($hbEq) ? $hbEq->getConfiguration() : array();
$hbConf = is_array($hbConf) ? $hbConf : array();
$hbSlug = isset($hbConf['slug']) ? (string) $hbConf['slug'] : '';
$wallMode = isset($hbConf['wallMode']) ? (int) $hbConf['wallMode'] : 0;
$wallDelay = isset($hbConf['wallDelay']) ? max(1, min(60, (int) $hbConf['wallDelay'])) : 2;
$wallOled = isset($hbConf['wallOled']) ? (int) $hbConf['wallOled'] : 0;
$wallWidgetsRaw = isset($hbConf['wallWidgets']) ? (string) $hbConf['wallWidgets'] : '[]';
if ($wallWidgetsRaw === '') {
	$wallWidgetsRaw = '[]';
}

/* Adresse proposée : celle du domaine depuis lequel la page est ouverte, pour
   que la session Jeedom soit la même une fois collée sur l'écran. Repli sur
   l'accès interne configuré si l'hôte n'est pas connu. */
$hbScheme = 'http';
if ((isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== '' && $_SERVER['HTTPS'] !== 'off')
	|| strtolower((string) (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) ? $_SERVER['HTTP_X_FORWARDED_PROTO'] : '')) === 'https') {
	$hbScheme = 'https';
}
$hbHost = isset($_SERVER['HTTP_HOST']) ? (string) $_SERVER['HTTP_HOST'] : '';
/* Hôte validé avant de construire une URL à copier : nom ou IP, port éventuel. */
if (!preg_match('/^[A-Za-z0-9]([A-Za-z0-9.\-]*[A-Za-z0-9])?(:[0-9]{1,5})?$/', $hbHost)) {
	$hbHost = '';
}
$hbBase = $hbHost !== ''
	? $hbScheme . '://' . $hbHost
	: rtrim((string) network::getNetworkAccess('internal'), '/');
$pwaBase = $hbBase . '/plugins/homeboard/pwa/index.php';
$pwaUrl = $pwaBase . ($hbSlug !== '' ? '?b=' . urlencode($hbSlug) : '');
$hbRooms = homeboard::rooms(true);
$hbIcons = homeboard::iconList();
$hbMigration = homeboard::legacyMigrationDiagnostic();
?>
<?php include_file('desktop', 'homeboard', 'css', homeboard::PLUGIN_ID); ?>

<div class="row row-overflow hb-admin">
	<?php if (!empty($hbMigration['pending'])) { ?>
		<div class="alert alert-warning" style="margin:8px 15px">
			<i class="fas fa-exclamation-triangle"></i>
			<?php if (!empty($hbMigration['unknown'])) { ?>
				<strong>{{Migration : état indéterminé}}</strong> —
				{{la vérification de l'ancienne table a échoué : les tableaux sont suspendus et ne sont pas
				utilisables tant que la migration n'est pas vérifiée. Aucune donnée n'a été supprimée.
				Vérifie le journal du plugin (}}<code>homeboard</code>{{) avant de continuer.}}
			<?php } else { ?>
				<strong>{{Migration incomplète}}</strong> —
				{{l'ancienne table des tableaux est toujours présente : la conversion en équipements n'a pas
				abouti. Les données sont intactes, rien n'a été supprimé.}}
				{{Les tableaux ne sont pas utilisables tant que la conversion n'est pas terminée.
				Cette page ne relance pas la conversion : relance la mise à jour du plugin pour qu'elle reprenne.
				Vérifie le journal du plugin (}}<code>homeboard</code>{{) si l'attente persiste.}}
			<?php } ?>
		</div>
	<?php } ?>
	<div class="col-xs-12 eqLogicThumbnailDisplay">
		<legend><i class="fas fa-cog"></i> {{Gestion}}</legend>
		<div class="eqLogicThumbnailContainer">
			<div class="cursor eqLogicAction logoPrimary" data-action="add">
				<i class="fas fa-plus-circle"></i>
				<br>
				<span>{{Ajouter}}</span>
			</div>
			<div class="cursor eqLogicAction logoSecondary" data-action="gotoPluginConf">
				<i class="fas fa-wrench"></i>
				<br>
				<span>{{Configuration}}</span>
			</div>
		</div>

		<legend><i class="fas fa-tachometer-alt"></i> {{Mes tableaux de bord}}</legend>
		<?php if (!count($eqLogics)) { ?>
			<br>
			<div class="text-center" style="font-size:1.2em;font-weight:bold;">
				{{Aucun tableau de bord : clique sur « Ajouter » pour en créer un}}
			</div>
		<?php } else { ?>
			<div class="eqLogicThumbnailContainer">
				<?php
				foreach ($eqLogics as $eq) {
					$c = $eq->getConfiguration();
					$c = is_array($c) ? $c : array();
					$opacity = ($eq->getIsEnable()) ? '' : 'disableCard';
					$n = count(homeboard::tiles((int) $eq->getId()));
					$slug = isset($c['slug']) ? (string) $c['slug'] : '';
					echo '<div class="eqLogicDisplayCard cursor ' . $opacity . '" data-eqLogic_id="' . (int) $eq->getId() . '">';
					echo '<i class="fas fa-tachometer-alt hb-board-icon"></i>';
					echo '<br>';
					echo '<span class="name">' . htmlspecialchars($eq->getName()) . '</span>';
					echo '<span class="hb-board-sub">' . $n . ' {{tuile' . ($n > 1 ? 's' : '') . '}}</span>';
					echo '<span class="hiddenAsCard displayTableRight hidden">';
					if ($eq->getObject_id() > 0) {
						$hbObj = jeeObject::byId((int) $eq->getObject_id());
							echo '<span class="label label-default">' . htmlspecialchars(is_object($hbObj) ? (string) $hbObj->getName() : '{{Objet introuvable}}') . '</span> ';
					}
					if ($slug !== '') {
						echo '<span class="label label-info">' . htmlspecialchars((string) $slug) . '</span>';
					}
					echo '</span>';
					echo '</div>';
				}
				?>
			</div>
		<?php } ?>
	</div>

	<div class="col-xs-12 eqLogic" style="display: none;">
		<div class="input-group pull-right" style="display:inline-flex;">
			<span class="input-group-btn">
				<a class="btn btn-sm btn-default eqLogicAction roundedLeft" data-action="configure">
					<i class="fas fa-cogs"></i><span class="hidden-xs"> {{Configuration avancée}}</span>
				</a><a class="btn btn-sm btn-default eqLogicAction" data-action="copy">
					<i class="fas fa-copy"></i><span class="hidden-xs"> {{Dupliquer}}</span>
				</a><a class="btn btn-sm btn-success eqLogicAction" data-action="save">
					<i class="fas fa-check-circle"></i> {{Sauvegarder}}
				</a><a class="btn btn-sm btn-danger eqLogicAction roundedRight" data-action="remove">
					<i class="fas fa-minus-circle"></i> {{Supprimer}}
				</a>
			</span>
		</div>

		<ul class="nav nav-tabs" role="tablist">
			<li role="presentation">
				<a href="#" class="eqLogicAction" aria-controls="home" role="tab" data-toggle="tab" data-action="returnToThumbnailDisplay">
					<i class="fas fa-arrow-circle-left"></i>
				</a>
			</li>
			<li role="presentation" class="active">
				<a href="#eqlogictab" aria-controls="home" role="tab" data-toggle="tab">
					<i class="fas fa-tachometer-alt"></i> {{Équipement}}
				</a>
			</li>
			<li role="presentation">
				<a href="#hb-rooms-tab" aria-controls="hb-rooms-tab" role="tab" data-toggle="tab">
					<i class="fas fa-door-open"></i> {{Pièces}}
				</a>
			</li>
			<li role="presentation">
				<a href="#hb-tuiles-tab" aria-controls="profile" role="tab" data-toggle="tab">
					<i class="fas fa-th"></i> {{Tuiles}}
				</a>
			</li>
			<li role="presentation">
				<a href="#hb-scenes-tab" aria-controls="messages" role="tab" data-toggle="tab">
					<i class="fas fa-film"></i> {{Scènes}}
				</a>
			</li>
			<li role="presentation">
				<a href="#hb-import-tab" aria-controls="messages" role="tab" data-toggle="tab">
					<i class="fas fa-magic"></i> {{Import}}
				</a>
			</li>
		</ul>

		<div class="tab-content">
			<div role="tabpanel" class="tab-pane active" id="eqlogictab">
				<form class="form-horizontal">
					<fieldset id="hb-start" style="display:none">
						<legend>{{Premier tableau}}</legend>
						<p>{{Vérifie les tuiles sélectionnées avant de les importer. Rien ne sera ajouté sans ta confirmation.}}</p>
						<button type="button" class="btn btn-primary" id="hb-start-btn" style="min-height:44px">{{Préparer mon tableau}}</button>
					</fieldset>
					<fieldset>
						<legend><i class="fas fa-wrench"></i> {{Paramètres généraux}}</legend>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Nom du tableau}}</label>
							<div class="col-sm-4">
								<input type="text" class="eqLogicAttr form-control" data-l1key="id" style="display:none;">
								<input type="text" class="eqLogicAttr form-control" data-l1key="name" placeholder="{{Mur du salon}}">
							</div>
						</div>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Objet parent}}</label>
							<div class="col-sm-4">
								<select id="sel_object" class="eqLogicAttr form-control" data-l1key="object_id">
									<option value="">{{Aucun}}</option>
									<?php
									foreach (jeeObject::all() as $object) {
										echo '<option value="' . (int) $object->getId() . '">' . htmlspecialchars((string) $object->getName()) . '</option>';
									}
									?>
								</select>
								<span class="help-block">{{Rattache le tableau à une pièce Jeedom, comme n'importe quel équipement}}</span>
							</div>
						</div>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Actif}}</label>
							<div class="col-sm-4">
								<label class="checkbox-inline">
									<input type="checkbox" class="eqLogicAttr" data-l1key="isEnable" checked>{{Activé}}
								</label>
								<label class="checkbox-inline">
									<input type="checkbox" class="eqLogicAttr" data-l1key="isVisible" checked>{{Visible}}
								</label>
								<span class="help-block">{{Un tableau désactivé n'est plus servi à son adresse}}</span>
							</div>
						</div>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Commentaire}}</label>
							<div class="col-sm-4">
								<textarea class="eqLogicAttr form-control" data-l1key="comment" rows="2"></textarea>
							</div>
						</div>
					</fieldset>

					<fieldset>
						<legend><i class="fas fa-mobile-alt"></i> {{Adresse du tableau}}</legend>
						<p class="help-block">
							{{C'est cette adresse qu'on installe sur l'écran concerné (téléphone, tablette murale).
							Elle reste valable même si le tableau est renommé.}}
						</p>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Application (PWA)}}</label>
							<div class="col-sm-8">
								<span class="hb-url" id="hb-pwa-url"><?php echo htmlspecialchars($pwaUrl); ?></span>
								<?php if ($hbEqId > 0) { ?>
									<a class="btn btn-sm btn-default" id="hb-pwa-open" href="<?php echo htmlspecialchars($pwaUrl); ?>" target="_blank" rel="noopener">
										<i class="fas fa-external-link-alt"></i> {{Ouvrir}}
									</a>
								<?php } ?>
								<span class="help-block">
									{{Sans paramètre, cette adresse sert le premier tableau créé. L'identifiant du tableau
									fonctionne aussi :}} <code id="hb-pwa-id">?b=<?php echo $hbEqId > 0 ? (int) $hbEqId : '<id>'; ?></code>
								</span>
							</div>
						</div>
					</fieldset>

					<fieldset>
						<legend><i class="fas fa-moon"></i> {{Mode mur}}</legend>
						<p class="help-block">
							{{Pour une tablette fixée au mur : après un délai sans contact, l'écran affiche un voile noir avec
							une grande horloge et les valeurs choisies, puis se réveille au premier toucher. Ce réglage
							appartient à ce tableau : le téléphone n'est pas concerné.}}
						</p>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Activer}}</label>
							<div class="col-sm-6">
								<input type="checkbox" id="hb-wall-mode" class="eqLogicAttr"
								       data-l1key="configuration" data-l2key="wallMode" <?php echo $wallMode ? 'checked' : ''; ?>>
								<span class="help-block">
									{{Voile de veille, réveil au toucher, et demande au navigateur de garder l'écran allumé (HTTPS requis pour cette dernière partie).}}
								</span>
							</div>
						</div>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Veille après}}</label>
							<div class="col-sm-3">
								<div class="input-group">
									<input type="number" class="eqLogicAttr form-control" id="hb-wall-delay" min="1" max="60"
									       data-l1key="configuration" data-l2key="wallDelay" value="<?php echo (int) $wallDelay; ?>">
									<span class="input-group-addon">{{minutes}}</span>
								</div>
								<span class="help-block">{{Délai sans contact avant le voile (1 à 60 minutes)}}</span>
							</div>
						</div>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Écran OLED}}</label>
							<div class="col-sm-6">
								<input type="checkbox" id="hb-wall-oled" class="eqLogicAttr"
								       data-l1key="configuration" data-l2key="wallOled" <?php echo $wallOled ? 'checked' : ''; ?>>
								<span class="help-block">
									{{Anti-marquage renforcé pour une dalle OLED : luminosité abaissée, décalage plus large
									(jusqu'à 12 % de l'écran) toutes les 45 s, et variation lente de luminosité pour qu'aucun
									pixel ne reste à la même intensité. À laisser décoché sur un écran LCD.}}
								</span>
							</div>
						</div>
					</fieldset>

					<fieldset>
						<legend><i class="fas fa-signal"></i> {{Widgets}}</legend>
						<p class="help-block">
							{{Valeurs affichées en haut du tableau de bord — et sous l'heure pendant la veille du mode mur :
							un seul réglage pour les deux.}}
						</p>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Valeurs}}</label>
							<div class="col-sm-6">
								<input type="text" class="form-control" id="hb-wall-search" placeholder="{{Ajouter une valeur : consommation, température, météo…}}" autocomplete="off">
								<div id="hb-wall-results" class="hb-search-results" style="display:none;max-height:220px;overflow:auto"></div>
								<table class="table table-condensed table-bordered" id="hb-wall-widgets" style="margin-top:8px"></table>
								<input type="hidden" class="eqLogicAttr" id="hb-wall-widgets-json"
								       data-l1key="configuration" data-l2key="wallWidgets"
								       value="<?php echo htmlspecialchars($wallWidgetsRaw); ?>">
								<span class="help-block">
									{{Quatre valeurs au maximum. Le libellé se modifie sur place ; la croix retire la valeur.
									Enregistre avec « Sauvegarder ».}}
								</span>
							</div>
						</div>
					</fieldset>
				</form>
			</div>

			<div role="tabpanel" class="tab-pane" id="hb-rooms-tab">
				<fieldset style="min-width:0">
					<legend>{{Pièces}}</legend>
					<p class="help-block">{{Les pièces sont communes à tous les tableaux. Seules les pièces vides peuvent être supprimées.}}</p>
					<p id="hb-rooms-locked">{{Enregistre le tableau pour gérer les pièces.}}</p>
					<div id="hb-room-panel" style="display:none">
						<button type="button" class="btn btn-default" id="hb-add-room" style="min-height:44px"><i class="fas fa-plus-circle"></i> {{Ajouter une pièce}}</button>
						<fieldset id="hb-room-editor" style="display:none;min-width:0">
							<legend id="hb-room-title"></legend>
							<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end">
								<label style="flex:2 1 190px;min-width:0">{{Nom}}<input class="form-control" id="hb-room-name" maxlength="191" style="min-height:44px"></label>
								<label>{{Icône}}<select class="form-control" id="hb-room-icon" style="min-height:44px"></select></label>
								<label>{{Ordre}}<input class="form-control" type="number" id="hb-room-pos" style="width:90px;min-height:44px"></label>
								<label style="line-height:44px"><input type="checkbox" id="hb-room-vis"> {{Visible}}</label>
							</div>
							<button type="button" class="btn btn-success" id="hb-save-room" style="min-height:44px">{{Enregistrer la pièce}}</button>
							<button type="button" class="btn btn-default" id="hb-cancel-room" style="min-height:44px">{{Annuler}}</button>
						</fieldset>
						<div id="hb-rooms" style="margin-top:12px"></div>
					</div>
				</fieldset>
			</div>

			<div role="tabpanel" class="tab-pane" id="hb-tuiles-tab">
				<form class="form-horizontal">
					<fieldset>
						<legend><i class="fas fa-th"></i> {{Tuiles de ce tableau}}</legend>
						<p class="help-block">
							{{Une tuile est pilotée par une commande Jeedom. Le plugin retrouve automatiquement les
							commandes associées de l'équipement (on/off, variation, consigne, modes…) : il suffit de
							choisir la commande d'état principale. Les pièces sont communes à tous les tableaux.}}
						</p>
						<div id="hb-tiles-locked" class="alert alert-info" style="display:none">
							{{Enregistre d'abord le tableau (bouton « Sauvegarder ») : les tuiles ont besoin d'un identifiant.}}
						</div>
						<div id="hb-tiles-body">
							<div class="well">
								<div class="row">
									<div class="col-sm-3">
										<label>{{Pièce}}</label>
										<select class="form-control" id="hb-tile-room">
											<?php
											foreach ($hbRooms as $r) {
												echo '<option value="' . (int) $r['id'] . '">' . htmlspecialchars($r['name']) . '</option>';
											}
											?>
										</select>
									</div>
									<div class="col-sm-5">
										<label>{{Commande Jeedom}}</label>
										<input type="text" class="form-control" id="hb-cmd-search" placeholder="{{Rechercher une commande…}}" autocomplete="off">
										<div id="hb-cmd-results" class="hb-search-results" style="display:none"></div>
										<div id="hb-cmd-picked" class="hb-picked" style="display:none"></div>
									</div>
									<div class="col-sm-4">
										<label>{{Libellé}}</label>
										<input type="text" class="form-control" id="hb-tile-label" placeholder="{{Nom affiché}}">
									</div>
								</div>
								<div class="row" style="margin-top:8px">
									<div class="col-sm-3">
										<label>{{Type}}</label>
										<select class="form-control" id="hb-tile-kind">
											<option value="auto">Automatique</option>
											<option value="light">Lumière</option>
											<option value="thermostat">Thermostat</option>
											<option value="sensor">Sonde</option>
											<option value="switch">Prise</option>
											<option value="shutter">Volet</option>
											<option value="camera">Caméra</option>
											<option value="button">Bouton d'action</option>
										</select>
									</div>
									<div class="col-sm-3">
										<label>{{Icône}}</label>
										<select class="form-control" id="hb-tile-icon">
											<option value="">Automatique</option>
											<?php foreach ($hbIcons as $ic) { echo '<option value="' . $ic . '">' . $ic . '</option>'; } ?>
										</select>
									</div>
									<div class="col-sm-3">
										<label>{{Taille}}</label>
										<select class="form-control" id="hb-tile-size">
											<option value="normal">Normale</option>
											<option value="wide">Large</option>
											<option value="tall">Haute</option>
										</select>
									</div>
									<div class="col-sm-3">
										<label>&nbsp;</label>
										<button type="button" class="btn btn-primary form-control" id="hb-add-tile">
											<i class="fas fa-plus"></i> {{Ajouter la tuile}}
										</button>
									</div>
								</div>
							</div>

							<table class="table table-condensed table-bordered" id="hb-tiles">
								<thead>
									<tr>
										<th style="width:34px">#</th>
										<th style="width:130px">{{Pièce}}</th>
										<th>{{Commande}}</th>
										<th style="width:150px">{{Libellé}}</th>
										<th style="width:120px">{{Type}}</th>
										<th style="width:110px">{{Icône}}</th>
										<th style="width:90px">{{Taille}}</th>
										<th style="width:60px">{{Favori}}</th>
										<th style="width:60px">{{Ordre}}</th>
										<th style="width:40px"></th>
									</tr>
								</thead>
								<tbody>
									<tr><td colspan="10" class="text-center text-muted">{{Chargement…}}</td></tr>
								</tbody>
							</table>

							<div class="text-right">
								<button type="button" class="btn btn-success" id="hb-save-tiles">
									<i class="fas fa-check-circle"></i> {{Enregistrer les tuiles}}
								</button>
							</div>
						</div>
					</fieldset>
				</form>
			</div>

			<div role="tabpanel" class="tab-pane" id="hb-scenes-tab">
				<form class="form-horizontal">
					<fieldset>
						<legend><i class="fas fa-film"></i> {{Scènes}}</legend>
						<p class="help-block">
							{{Ajoute un scénario Jeedom comme tuile de ce tableau : un appui déclenche le scénario et la
							tuile affiche son état (en cours, terminé). Les scénarios désactivés ne sont pas proposés.}}
						</p>
						<div class="form-group">
							<label class="col-sm-3 control-label">{{Pièce d'accueil}}</label>
							<div class="col-sm-4">
								<select class="form-control" id="hb-scene-room">
									<?php
									foreach ($hbRooms as $r) {
										echo '<option value="' . (int) $r['id'] . '">' . htmlspecialchars($r['name']) . '</option>';
									}
									?>
								</select>
								<span class="help-block">{{Pièce où sont rangées les tuiles ajoutées depuis cet onglet}}</span>
							</div>
						</div>
						<table class="table table-condensed table-bordered" id="hb-scenes">
							<thead>
								<tr>
									<th>{{Scénario}}</th>
									<th style="width:130px">{{État}}</th>
									<th style="width:110px">{{Dans le tableau}}</th>
									<th style="width:110px"></th>
								</tr>
							</thead>
							<tbody>
								<tr><td colspan="4" class="text-center text-muted">{{Chargement…}}</td></tr>
							</tbody>
						</table>
					</fieldset>
				</form>
			</div>

			<div role="tabpanel" class="tab-pane" id="hb-import-tab">
				<form class="form-horizontal">
					<fieldset>
						<legend><i class="fas fa-magic"></i> {{Import automatique}}</legend>
						<p class="help-block">
							{{Le plugin parcourt vos équipements et propose une tuile par appareil, avec le type déjà deviné
							(thermostat, lumière, prise, sonde…). Décoche ce que tu ne veux pas, corrige le type ou le
							libellé au besoin, puis importe : les pièces manquantes sont créées automatiquement.}}
						</p>
						<div class="row">
							<div class="col-sm-4">
								<button type="button" class="btn btn-primary" id="hb-scan">
									<i class="fas fa-search"></i> {{Analyser l'installation}}
								</button>
							</div>
							<div class="col-sm-3">
								<select class="form-control" id="hb-filter-room">
									<option value="*">{{Toutes les pièces}}</option>
									<?php
									foreach ($hbRooms as $r) {
										echo '<option value="' . htmlspecialchars($r['name']) . '">' . htmlspecialchars($r['name']) . '</option>';
									}
									?>
								</select>
							</div>
							<div class="col-sm-5">
								<label class="checkbox-inline">
									<input type="checkbox" id="hb-hide-imported" checked> {{Masquer les commandes déjà tuilées}}
								</label>
							</div>
						</div>
						<a id="hb-start-open" class="btn btn-success" style="display:none;min-height:44px" target="_blank" rel="noopener">{{Ouvrir mon tableau}}</a>
						<div id="hb-scan-wrap" style="display:none;margin-top:10px">
							<p id="hb-start-summary" role="status" style="white-space:pre-line;overflow-wrap:anywhere"></p>
							<details id="hb-start-details" open>
								<summary style="min-height:44px;cursor:pointer">{{Vérifier ou modifier les tuiles}}</summary>
								<div style="overflow-x:auto">
							<table class="table table-condensed table-bordered" id="hb-scan-table">
								<thead>
									<tr>
										<th style="width:36px"><input type="checkbox" id="hb-scan-all" checked></th>
										<th>{{Équipement}}</th>
										<th>{{Commande}}</th>
										<th style="width:150px">{{Pièce}}</th>
										<th style="width:150px">{{Libellé}}</th>
										<th style="width:140px">{{Type}}</th>
									</tr>
								</thead>
								<tbody></tbody>
							</table>
								</div>
							</details>
							<div class="text-right">
								<span id="hb-scan-count" class="text-muted"></span>
								<button type="button" class="btn btn-success" id="hb-do-import" style="min-height:44px">
									<i class="fas fa-download"></i> {{Importer}}
								</button>
							</div>
						</div>
					</fieldset>
				</form>
			</div>
		</div>
	</div>
</div>

<?php
/* Configuration initiale de l'administration : un bloc JSON (données, jamais
   du code) lu par desktop/js/homeboard.admin.js. */
$hbAdminCfg = array(
	'icons' => array_values($hbIcons),
	'rooms' => array_map(function ($r) {
		return array('id' => (int) $r['id'], 'name' => (string) $r['name']);
	}, $hbRooms),
	'eqId' => (int) $hbEqId,
	'pwaBase' => $pwaBase,
	'nbBoards' => count($eqLogics),
	'wallWidgets' => $wallWidgetsRaw,
);
echo '<script type="application/json" id="hb-admin-cfg">'
	. json_encode($hbAdminCfg, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT)
	. '</script>' . "\n";
include_file('desktop', 'homeboard.admin', 'js', 'homeboard');
?>

<?php include_file('core', 'plugin.template', 'js'); ?>
