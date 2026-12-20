"""Exécute le vrai getLayout en arborescence jetable, sans charger Jeedom."""
from pathlib import Path
import shutil
import subprocess
import tempfile

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    core = base / 'core/php/core.inc.php'
    core.parent.mkdir(parents=True)
    core.write_text("""<?php
class config {
    static $migrated = 1;
    static function byKey($k,$p,$default) { return $k === 'migratedEqLogic' ? self::$migrated : $default; }
}
class log { static function add($p,$l,$m) {} }
class DB {
    const FETCH_TYPE_ALL=1;
    const FETCH_TYPE_ROW=3;
    static $rooms=0;
    static $legacy=0;
    static $legacyInvalid=false;
    static function Prepare($sql,$args,$mode) {
        if (strpos($sql,'FROM information_schema.tables') !== false) {
            if (self::$legacyInvalid) { return false; }
            return ['n' => self::$legacy];
        }
        if (strpos($sql,'FROM homeboard_room WHERE isVisible = 1') !== false) {
            self::$rooms++;
            return [['id'=>1,'name'=>'Salon','icon'=>'home']];
        }
        if (strpos($sql,'FROM homeboard_tile WHERE eq_id = ?') !== false && $args === [1]) {
            $row=['id'=>1,'cmd_id'=>7,'kind'=>'sensor','label'=>'Test','size'=>'s','icon'=>'sensor','isFavorite'=>1];
            return [$row+['room_id'=>1],$row+['room_id'=>2]];
        }
        throw new Exception('SQL inattendu');
    }
}
class scenario {}
class history { static function all($id, $a, $b) { return []; } }
class eqLogic {
    static $allowed=true;
    static $enable=1;
    static $missing=false;
    static $lists=0;
    static function byId($id) { return self::$missing ? null : new self; }
    function getEqType_name() { return 'homeboard'; }
    function getName() { return 'Sonde'; }
    function getIsEnable() { return self::$enable; }
    function hasRight($r) { return self::$allowed; }
    function getCmd() { self::$lists++; return [cmd::byId(8)]; }
}
class cmd {
    static $reads=0, $composite=false;
    private $id;
    function __construct($id) { $this->id=$id; }
    static function byId($id) { return in_array($id,[7,8],true) ? new self($id) : null; }
    function getId() { return $this->id; }
    function getGeneric_type() { return 'POWER'; }
    function getName() { return 'Mesure'; }
    function getEqLogic() { return new eqLogic; }
    function getType() { return 'info'; }
    function getSubType() { return 'numeric'; }
    function getUnite() { return 'W'; }
    function getIsHistorized() { return !self::$composite || $this->id===8; }
    function execCmd() { return ++self::$reads; }
}
""")
    plugin = base / 'plugins/homeboard/core/class'
    shutil.copytree('core/class', plugin)
    subprocess.run(['php','-d','error_reporting=-1','-r',"""
require 'plugins/homeboard/core/class/homeboard.class.php';
homeboardState::$boardRef='test';
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
$data=homeboard::getLayout();
printf("rooms=%d reads=%d lists=%d\\n", DB::$rooms, cmd::$reads, eqLogic::$lists);
if (count($data['favorites'])!==1 || count($data['charts'])!==1 || count(homeboard::accessibleTiles())!==1) exit(1);
if ($data['charts'][0]['value']!==$data['favorites'][0]['state']['value']) exit(2);
if (DB::$rooms!==1 || cmd::$reads!==1 || eqLogic::$lists!==0) exit(3);
cmd::$composite=true;
$data=homeboard::getLayout();
if ($data['charts'][0]['cmd_id']!==8 || $data['charts'][0]['value']!==3 || $data['favorites'][0]['state']['value']!==2) exit(5);
echo "Mesure distincte OK; ";
eqLogic::$allowed=false;
try { homeboard::getLayout(); exit(4); } catch (homeboardException $e) {
    if (strpos($e->getMessage(), '403 ') !== 0) exit(6);
    echo 'Droits 403 OK; ';
}
eqLogic::$allowed=true;
eqLogic::$enable=0;
try { homeboard::getLayout(); exit(7); } catch (homeboardException $e) {
    if (strpos($e->getMessage(), '403 ') !== 0) exit(8);
    echo 'Désactivé 403 OK; ';
}
eqLogic::$enable=1;
eqLogic::$missing=true;
try { homeboard::getLayout(); exit(9); } catch (homeboardException $e) {
    if (strpos($e->getMessage(), '403 ') !== 0) exit(10);
    echo 'Disparu 403 OK; ';
}

/* P2.2 — lien initial périmé : toujours repli sur le tableau par défaut.
   Référence connue qui disparaît pendant la session : refus, pas de repli. */
eqLogic::$missing=false;
$_SESSION=array();
homeboard::useBoard('lien-inconnu');
try { homeboard::getLayout(); } catch (Throwable $e) { exit(11); }
if (homeboard::boardId() !== 1) exit(12);
$_SESSION=array();
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0],
    ['id'=>2,'name'=>'Autre','slug'=>'autre','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
homeboard::useBoard('test');
homeboard::getLayout();
homeboardState::$boardsCache=[['id'=>2,'name'=>'Autre','slug'=>'autre','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
$blocked=false;
try { homeboard::getLayout(); } catch (homeboardException $e) { $blocked = strpos($e->getMessage(), '403 ') === 0; }
if (!$blocked) exit(13);
echo 'Lien périmé OK; disparition en session refusée; ';

/* P2.1 — migration bloquée (table héritée encore là, marqueur non posé) :
   les tableaux partiellement migrés ne sont plus consultables. */
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
homeboard::useBoard('test');
DB::$legacy=1; config::$migrated=0;
$blocked=false;
try { homeboard::getLayout(); } catch (homeboardException $e) { $blocked = strpos($e->getMessage(), '503 ') === 0; }
if (!$blocked) exit(14);
echo 'Migration en attente suspendue; ';

/* P1.4 — même suspension pour les lectures, droits et mutations, et lorsque
   la détection de table héritée échoue (état indéterminé, jamais « à jour »). */
$check503 = function ($fn) {
    try { $fn(); return false; }
    catch (homeboardException $e) { return strpos($e->getMessage(), '503 ') === 0; }
    catch (Throwable $e) { return false; }
};
$matrix = array(
    'values' => function () { homeboard::values(array(7)); },
    'history' => function () { homeboard::history(7); },
    'allowedActions' => function () { homeboard::allowedActions(true); },
    'accessibleTiles' => function () { homeboard::accessibleTiles(true); },
    'saveTilesBulk' => function () { homeboard::saveTilesBulk('[]'); },
    'importTiles' => function () { homeboard::importTiles('[]'); },
);
foreach ($matrix as $label => $fn) {
    if (!$check503($fn)) { fwrite(STDERR, "migration: $label non suspendu\n"); exit(15); }
}
homeboardState::$legacyProbe = function () { throw new Exception('connexion perdue'); };
if (!$check503(function () { homeboard::getLayout(); })) {
    fwrite(STDERR, "détection en erreur: accès non refusé en 503\n"); exit(16);
}
if (homeboard::legacyMigrationPending() !== true) {
    fwrite(STDERR, "détection en erreur: migration déclarée absente\n"); exit(17);
}
$diag = homeboard::legacyMigrationDiagnostic();
if (empty($diag['unknown']) || empty($diag['pending'])) {
    fwrite(STDERR, "détection en erreur: diagnostic indéterminé manquant\n"); exit(18);
}
homeboardState::$legacyProbe = null;
echo 'Matrice 503 et détection indéterminée OK; ';

/* P2 — tableau épinglé dans la session : un slug réattribué ou un changement
   de tableau implicite ne doit pas basculer l'écran ouvert. */
DB::$legacy=0; config::$migrated=1;
$_SESSION=array();
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0],
    ['id'=>2,'name'=>'Autre','slug'=>'autre','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
homeboard::useBoard('test');
homeboard::getLayout();
homeboardState::$boardsCache=[['id'=>1,'name'=>'Ancien','slug'=>'ancien','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0],
    ['id'=>2,'name'=>'Autre','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
$blocked=false;
try { homeboard::getLayout(); } catch (homeboardException $e) { $blocked = strpos($e->getMessage(), '403 ') === 0; }
if (!$blocked) exit(19);
echo 'Slug réattribué refusé; ';

$_SESSION=array();
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0],
    ['id'=>2,'name'=>'Autre','slug'=>'autre','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
homeboardState::$boardRef='';
homeboard::getLayout();
homeboardState::$boardsCache=[['id'=>2,'name'=>'Autre','slug'=>'autre','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0],
    ['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
$blocked=false;
try { homeboard::getLayout(); } catch (homeboardException $e) { $blocked = strpos($e->getMessage(), '403 ') === 0; }
if (!$blocked) exit(20);
echo 'Tableau implicite épinglé; ';

/* P2 — un lien initial inconnu ayant bénéficié du repli est épinglé lui
   aussi : l'apparition ultérieure d'un tableau portant ce slug ne doit pas
   faire basculer l'écran ouvert. */
DB::$legacy=0; config::$migrated=1; $_SESSION=array();
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
homeboardState::$boardRef='';
homeboard::useBoard('lien-inconnu');
if (homeboard::boardId() !== 1) exit(21);
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0],
    ['id'=>2,'name'=>'Inconnu','slug'=>'lien-inconnu','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
$blocked=false;
try { homeboard::useBoard('lien-inconnu'); } catch (homeboardException $e) { $blocked = strpos($e->getMessage(), '403 ') === 0; }
if (!$blocked) exit(22);
echo 'Lien inconnu épinglé; ';

/* P1.4/P2 — résultat SQL faux sur la détection : état indéterminé, accès
   refusé en 503 (jamais assimilé à une absence de table). */
homeboardState::$boardsCache=[['id'=>1,'name'=>'Test','slug'=>'test','isEnable'=>1,'wallMode'=>0,'wallDelay'=>2,'wallOled'=>0]];
homeboard::useBoard('test');
DB::$legacyInvalid=true; config::$migrated=0;
if (!$check503(function () { homeboard::getLayout(); })) {
    fwrite(STDERR, "détection SQL fausse: accès non refusé en 503\n"); exit(23);
}
if (homeboard::legacyMigrationPending() !== true) {
    fwrite(STDERR, "détection SQL fausse: migration déclarée absente\n"); exit(24);
}
$diag = homeboard::legacyMigrationDiagnostic();
if (empty($diag['unknown']) || empty($diag['pending'])) {
    fwrite(STDERR, "détection SQL fausse: diagnostic indéterminé manquant\n"); exit(25);
}
DB::$legacyInvalid=false;
echo 'Détection SQL invalide 503 OK; ';
 """], cwd=base, check=True)

# P3 — le bandeau administratif ne doit plus promettre une reprise au
# chargement puisque seule la mise à jour du plugin relance la migration.
page = (Path(__file__).resolve().parent.parent / 'desktop/php/homeboard.php').read_text()
if 'prochain chargement' in page or 'relance la mise à jour du plugin' not in page:
    raise SystemExit('bandeau migration: promesse de reprise automatique incorrecte')
print('Bandeau migration corrigé.')