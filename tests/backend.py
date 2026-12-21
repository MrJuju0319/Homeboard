"""Tests backend isolés : vrais fichiers du plugin, doubles PHP, sans Jeedom.

Couvre les constats de la revue : préfixe 403 des refus de lecture, ambiguïté
multicanal (P1.3), marqueur de migration vide/invalide et contrôle du
rattachement (P1.4), exceptions techniques de la sauvegarde groupée (P2.4) et
room_id du scan (P2.5). Chaque cas tourne dans une arborescence jetable avec
un core Jeedom factice, à la manière de tests/layout.py.
"""
from pathlib import Path
import shutil
import subprocess
import tempfile

REPO = Path(__file__).resolve().parent.parent


def run(core_php, script):
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        core = base / 'core/php/core.inc.php'
        core.parent.mkdir(parents=True)
        core.write_text(core_php)
        shutil.copytree(REPO / 'core/class', base / 'plugins/homeboard/core/class')
        runner = base / 'runner.php'
        runner.write_text(script)
        proc = subprocess.run(
            ['php', '-d', 'error_reporting=-1', str(runner)],
            cwd=base, capture_output=True, text=True,
        )
        if proc.returncode != 0:
            raise AssertionError(
                'Échec PHP (code %s)\nSTDOUT: %s\nSTDERR: %s'
                % (proc.returncode, proc.stdout, proc.stderr)
            )


# ---------------------------------------------------------------------------
# P1.3 — ambiguïté multicanal, y compris le repli par nom
# ---------------------------------------------------------------------------
CAPS_CORE = r"""<?php
class config { static function byKey($k, $p = null, $d = null) { return $d; } }
class log { static function add($_p, $_l, $_m) {} }
class DB {}
class eqLogic {}
class cmd {
    public $id, $name, $gt, $type, $sub, $hist, $eq;
    function __construct($id, $name, $gt, $type, $eq, $sub = 'numeric', $hist = 1) {
        $this->id = $id; $this->name = $name; $this->gt = $gt;
        $this->type = $type; $this->eq = $eq; $this->sub = $sub; $this->hist = $hist;
    }
    function getId() { return $this->id; }
    function getName() { return $this->name; }
    function getGeneric_type() { return $this->gt; }
    function getType() { return $this->type; }
    function getSubType() { return $this->sub; }
    function getEqLogic() { return $this->eq; }
    function getIsHistorized() { return $this->hist; }
    function getConfiguration($k, $d = '') { return $d; }
}
class fakeEq {
    public $cmds;
    function __construct($cmds) { $this->cmds = $cmds; }
    function getCmd() { return $this->cmds; }
}
"""

CAPS_SCRIPT = r"""<?php
require 'plugins/homeboard/core/class/homeboard.class.php';

function make($cmd) { return $cmd; }

/* Lumière : deux actions « On » sans type générique -> ambiguïté. */
$eq = new fakeEq(array());
$pilot = new cmd(1, 'Canal 1', 'LIGHT_STATE', 'info', $eq);
$on1 = new cmd(3, 'On', '', 'action', $eq);
$on2 = new cmd(4, 'On', '', 'action', $eq);
$off = new cmd(5, 'Off', '', 'action', $eq);
$eq->cmds = array($pilot, $on1, $on2, $off);
$caps = homeboard::caps($pilot, 'light');
if ($caps['on'] !== null) { fwrite(STDERR, "on ambigu accepté: " . var_export($caps['on'], true) . "\n"); exit(1); }
if ($caps['off'] !== 5) { fwrite(STDERR, "off unique perdu\n"); exit(2); }

/* Deux actions homonymes de repli de motifs différents (« On » et « Allumer »). */
$eq2 = new fakeEq(array());
$pilot2 = new cmd(10, 'Canal 2', 'LIGHT_STATE', 'info', $eq2);
$a1 = new cmd(11, 'On', '', 'action', $eq2);
$a2 = new cmd(12, 'Allumer', '', 'action', $eq2);
$eq2->cmds = array($pilot2, $a1, $a2);
$caps2 = homeboard::caps($pilot2, 'light');
if ($caps2['on'] !== null) { fwrite(STDERR, "repli multiforme ambigu accepté\n"); exit(3); }

/* Une seule action de repli : elle reste reconnue. */
$eq3 = new fakeEq(array());
$pilot3 = new cmd(20, 'Canal 3', 'LIGHT_STATE', 'info', $eq3);
$only = new cmd(21, 'Allumer', '', 'action', $eq3);
$eq3->cmds = array($pilot3, $only);
$caps3 = homeboard::caps($pilot3, 'light');
if ($caps3['on'] !== 21) { fwrite(STDERR, "repli unique perdu\n"); exit(4); }

/* Deux commandes génériques homonymes pour le canal pilote -> ambigu. */
$eq4 = new fakeEq(array());
$pilot4 = new cmd(30, 'Canal 4', 'LIGHT_STATE', 'info', $eq4);
$g1 = new cmd(31, 'Canal 4', 'LIGHT_ON', 'action', $eq4);
$g2 = new cmd(32, 'Canal 4', 'LIGHT_ON', 'action', $eq4);
$eq4->cmds = array($pilot4, $g1, $g2);
$caps4 = homeboard::caps($pilot4, 'light');
if ($caps4['on'] !== null) { fwrite(STDERR, "générique homonyme ambigu accepté\n"); exit(5); }

/* Ambiguïté générique : le repli par nom ne doit pas contourner le refus. */
$eq6 = new fakeEq(array());
$pilot6 = new cmd(50, 'Canal 1', 'LIGHT_STATE', 'info', $eq6);
$g6a = new cmd(51, 'On', 'LIGHT_ON', 'action', $eq6);
$g6b = new cmd(52, 'Canal 2', 'LIGHT_ON', 'action', $eq6);
$eq6->cmds = array($pilot6, $g6a, $g6b);
$caps6 = homeboard::caps($pilot6, 'light');
if ($caps6['on'] !== null) { fwrite(STDERR, "ambiguïté générique contournée par repli nom\n"); exit(8); }

/* Interrupteur : mêmes règles de repli par nom. */
$eq5 = new fakeEq(array());
$pilot5 = new cmd(40, 'Prise', 'ENERGY_STATE', 'info', $eq5, 'binary');
$s1 = new cmd(41, 'On', '', 'action', $eq5);
$s2 = new cmd(42, 'On', '', 'action', $eq5);
$f1 = new cmd(43, 'Off', '', 'action', $eq5);
$eq5->cmds = array($pilot5, $s1, $s2, $f1);
$caps5 = homeboard::caps($pilot5, 'switch');
if ($caps5['on'] !== null || $caps5['off'] !== 43) { fwrite(STDERR, "switch ambigu mal résolu\n"); exit(6); }

/* Bascule isolée du deuxième canal : elle ne doit pas remplacer un allumage
   ambigu (le frontend utilise toggle quand on manque). */
$eq7 = new fakeEq(array());
$pilot7 = new cmd(60, 'Canal 1', 'LIGHT_STATE', 'info', $eq7);
$on7a = new cmd(61, 'Canal 1 On', 'LIGHT_ON', 'action', $eq7);
$on7b = new cmd(62, 'Canal 2 On', 'LIGHT_ON', 'action', $eq7);
$tg7 = new cmd(63, 'Canal 2 Toggle', 'LIGHT_TOGGLE', 'action', $eq7);
$eq7->cmds = array($pilot7, $tg7, $on7a, $on7b);
$caps7 = homeboard::caps($pilot7, 'light');
if ($caps7['on'] !== null || $caps7['toggle'] !== null) {
    fwrite(STDERR, "bascule isolée acceptée malgré allumage ambigu: " . json_encode($caps7) . "\n"); exit(9);
}

/* Allumage unique du canal 1 et bascule unique du canal 2 : la bascule reste
   hors canal et ne doit pas être exposée. */
$eq8 = new fakeEq(array());
$pilot8 = new cmd(70, 'Canal 1', 'LIGHT_STATE', 'info', $eq8);
$on8 = new cmd(71, 'Canal 1', 'LIGHT_ON', 'action', $eq8);
$tg8 = new cmd(72, 'Canal 2', 'LIGHT_TOGGLE', 'action', $eq8);
$eq8->cmds = array($pilot8, $on8, $tg8);
$caps8 = homeboard::caps($pilot8, 'light');
if ($caps8['on'] !== 71 || $caps8['toggle'] !== null) {
    fwrite(STDERR, "bascule d autre canal exposée: " . json_encode($caps8) . "\n"); exit(10);
}

/* Bascule seule et unique : elle reste l'allumage et la bascule du canal. */
$eq9 = new fakeEq(array());
$pilot9 = new cmd(80, 'Canal 1', 'LIGHT_STATE', 'info', $eq9);
$tg9 = new cmd(81, 'Canal 1', 'LIGHT_TOGGLE', 'action', $eq9);
$eq9->cmds = array($pilot9, $tg9);
$caps9 = homeboard::caps($pilot9, 'light');
if ($caps9['on'] !== 81 || $caps9['toggle'] !== 81) {
    fwrite(STDERR, "bascule unique perdue: " . json_encode($caps9) . "\n"); exit(11);
}

/* Équipement multicanal : deux états distincts et une seule bascule
   appartenant au second canal. Le premier canal ne doit exposer ni on ni
   toggle ; le second garde la sienne (corrélation positive). */
$eq10 = new fakeEq(array());
$p10a = new cmd(90, 'Canal 1', 'LIGHT_STATE', 'info', $eq10);
$p10b = new cmd(95, 'Canal 2', 'LIGHT_STATE', 'info', $eq10);
$tg10 = new cmd(91, 'Canal 2', 'LIGHT_TOGGLE', 'action', $eq10);
$eq10->cmds = array($p10a, $p10b, $tg10);
$caps10 = homeboard::caps($p10a, 'light');
if ($caps10['on'] !== null || $caps10['toggle'] !== null) {
    fwrite(STDERR, "multicanal: bascule d'un autre canal exposée: " . json_encode($caps10) . "\n"); exit(12);
}
$caps10b = homeboard::caps($p10b, 'light');
if ($caps10b['on'] !== 91 || $caps10b['toggle'] !== 91) {
    fwrite(STDERR, "multicanal: bascule du bon canal perdue: " . json_encode($caps10b) . "\n"); exit(13);
}

/* Nom décoré du second canal : jamais rattaché au premier. */
$eq11 = new fakeEq(array());
$p11a = new cmd(92, 'Canal 1', 'LIGHT_STATE', 'info', $eq11);
$p11b = new cmd(96, 'Canal 2', 'LIGHT_STATE', 'info', $eq11);
$tg11 = new cmd(93, 'Canal 2 Toggle', 'LIGHT_TOGGLE', 'action', $eq11);
$eq11->cmds = array($p11a, $p11b, $tg11);
$caps11 = homeboard::caps($p11a, 'light');
if ($caps11['on'] !== null || $caps11['toggle'] !== null) {
    fwrite(STDERR, "multicanal décoré: bascule étrangère exposée: " . json_encode($caps11) . "\n"); exit(14);
}

/* « Canal 1 » et « Canal-1 » sont deux canaux distincts malgré la
   normalisation (casse/accents) : chacun garde sa propre action. */
$eq12 = new fakeEq(array());
$p12a = new cmd(110, 'Canal 1', 'LIGHT_STATE', 'info', $eq12);
$p12b = new cmd(111, 'Canal-1', 'LIGHT_STATE', 'info', $eq12);
$a12a = new cmd(112, 'Canal 1', 'LIGHT_ON', 'action', $eq12);
$a12b = new cmd(113, 'Canal-1', 'LIGHT_ON', 'action', $eq12);
$eq12->cmds = array($p12a, $p12b, $a12a, $a12b);
$caps12a = homeboard::caps($p12a, 'light');
if ($caps12a['on'] !== 112 || $caps12a['toggle'] !== null) {
    fwrite(STDERR, "collision Canal-1: mauvais canal pour Canal 1: " . json_encode($caps12a) . "\n"); exit(34);
}
$caps12b = homeboard::caps($p12b, 'light');
if ($caps12b['on'] !== 113) {
    fwrite(STDERR, "collision Canal-1: mauvais canal pour Canal-1: " . json_encode($caps12b) . "\n"); exit(35);
}

/* Sens action→pilote : deux états homonymes normalisés rendent l'action
   ambiguë, elle ne doit être exposée à aucun des deux. */
$eq13 = new fakeEq(array());
$p13a = new cmd(120, 'Canal 1', 'LIGHT_STATE', 'info', $eq13);
$p13b = new cmd(121, 'CANAL 1', 'LIGHT_STATE', 'info', $eq13);
$a13 = new cmd(122, 'Canal 1', 'LIGHT_ON', 'action', $eq13);
$eq13->cmds = array($p13a, $p13b, $a13);
$caps13 = homeboard::caps($p13a, 'light');
if ($caps13['on'] !== null || $caps13['toggle'] !== null) {
    fwrite(STDERR, "corrélation action→pilote ambiguë acceptée: " . json_encode($caps13) . "\n"); exit(36);
}

/* Action « Off » unique sans type générique sur équipement multicanal :
   le repli par nom est désactivé, elle n'est exposée à aucun canal. */
$eq14 = new fakeEq(array());
$p14a = new cmd(130, 'Canal 1', 'LIGHT_STATE', 'info', $eq14);
$p14b = new cmd(131, 'Canal 2', 'LIGHT_STATE', 'info', $eq14);
$off14 = new cmd(132, 'Off', '', 'action', $eq14);
$eq14->cmds = array($p14a, $p14b, $off14);
$caps14a = homeboard::caps($p14a, 'light');
$caps14b = homeboard::caps($p14b, 'light');
if ($caps14a['off'] !== null || $caps14b['off'] !== null) {
    fwrite(STDERR, "repli Off multicanal exposé aux deux canaux: " . json_encode(array($caps14a, $caps14b)) . "\n"); exit(37);
}
echo "P1.3 OK\n";
"""


# ---------------------------------------------------------------------------
# P2.4 — sauvegarde groupée : refus métier par ligne, technique = rollback
# ---------------------------------------------------------------------------
BULK_CORE = r"""<?php
class config { static $vals = array(); static function byKey($k, $p = null, $d = null) { return isset(self::$vals[$k]) ? self::$vals[$k] : $d; } static function save($k, $v, $p = null) { self::$vals[$k] = $v; } }
class log { static function add($_p, $_l, $_m) {} }
class DB {
    const FETCH_TYPE_ALL = 1;
    const FETCH_TYPE_ROW = 3;
    static $tiles = array();
    static $rooms = array();
    static $failUpdateId = 0;
    static $snapshot = null;
    static $events = array();
    static $pdo = null;
    static function getConnection() { if (!self::$pdo) { self::$pdo = new FakePdo(); } return self::$pdo; }
    static function row($r) { return is_array($r) ? $r : array(); }
    static function Prepare($sql, $args, $mode = self::FETCH_TYPE_ALL) {
        $sql = preg_replace('/\s+/', ' ', trim($sql));
        if (strpos($sql, 'SELECT COUNT(*) AS n FROM information_schema.tables') === 0) {
            return array('n' => 0);
        }
        if (strpos($sql, 'SELECT * FROM homeboard_tile WHERE eq_id = ?') === 0) {
            $out = array();
            foreach (self::$tiles as $t) { if ((int) $t['eq_id'] === (int) $args[0]) { $out[] = $t; } }
            usort($out, function ($a, $b) { return ($a['pos'] - $b['pos']) ?: ($a['id'] - $b['id']); });
            return $out;
        }
        if (strpos($sql, 'SELECT id FROM homeboard_room WHERE id = ?') === 0) {
            return isset(self::$rooms[(int) $args[0]]) ? array('id' => (int) $args[0]) : array();
        }
        if (strpos($sql, 'SELECT eq_id FROM homeboard_tile WHERE id = ?') === 0) {
            return isset(self::$tiles[(int) $args[0]]) ? array('eq_id' => (int) self::$tiles[(int) $args[0]]['eq_id']) : array();
        }
        if (strpos($sql, 'UPDATE homeboard_tile SET room_id = ?, cmd_id = ?, scenario_id = ?, label = ?, kind = ?, icon = ?, size = ?, isFavorite = ?, pos = ? WHERE id = ?') === 0) {
            $id = (int) $args[9];
            if (self::$failUpdateId > 0 && $id === self::$failUpdateId) {
                throw new Exception('SQLSTATE[HY000]: General error: 1205 simulation');
            }
            if (!isset(self::$tiles[$id])) { return 0; }
            $keys = array('room_id', 'cmd_id', 'scenario_id', 'label', 'kind', 'icon', 'size', 'isFavorite', 'pos');
            foreach ($keys as $i => $k) { self::$tiles[$id][$k] = $args[$i]; }
            return 1;
        }
        throw new Exception('SQL inattendu : ' . $sql);
    }
}
class FakePdo {
    public $tx = false;
    function beginTransaction() { DB::$snapshot = array('tiles' => DB::$tiles); $this->tx = true; DB::$events[] = 'begin'; }
    function commit() { $this->tx = false; DB::$snapshot = null; DB::$events[] = 'commit'; }
    function rollBack() { if (DB::$snapshot !== null) { DB::$tiles = DB::$snapshot['tiles']; } $this->tx = false; DB::$snapshot = null; DB::$events[] = 'rollback'; }
    function inTransaction() { return $this->tx; }
    function prepare($sql) { throw new Exception('prepare PDO inattendu'); }
    function exec($sql) { return 0; }
    function errorInfo() { return array('HY000', 1, 'simulation'); }
}
class eqLogic {
    function getName() { return 'Prise'; }
    function hasRight($r) { return true; }
    function getIsEnable() { return 1; }
}
class cmd {
    static function byId($id) { return (int) $id === 7 ? new self() : null; }
    function getType() { return 'info'; }
    function getSubType() { return 'numeric'; }
    function getGeneric_type() { return 'POWER'; }
    function getName() { return 'Mesure'; }
    function getUnite() { return 'W'; }
    function getEqLogic() { return new eqLogic(); }
    function getIsHistorized() { return 1; }
}
"""

BULK_SCRIPT = r"""<?php
require 'plugins/homeboard/core/class/homeboard.class.php';
homeboardState::$boardRef = 1;
homeboardState::$boardsCache = array(array(
    'id' => 1, 'name' => 'T', 'slug' => 't', 'object_id' => 0, 'isEnable' => 1,
    'isVisible' => 1, 'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0,
    'wallWidgets' => '[]', 'isDefault' => 1,
));
DB::$rooms = array(1 => array('id' => 1, 'name' => 'Salon', 'icon' => 'home', 'pos' => 0, 'isVisible' => 1));
$base = array('eq_id' => 1, 'room_id' => 1, 'cmd_id' => 7, 'scenario_id' => 0, 'label' => 'L',
    'kind' => 'sensor', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0);
DB::$tiles = array(
    1 => array('id' => 1) + $base,
    2 => array('id' => 2) + $base,
);

/* Lot nominal. */
$r = homeboard::saveTilesBulk(json_encode(array(array('id' => 1, 'label' => 'A'), array('id' => 2, 'label' => 'B'))));
if ((int) $r['updated'] !== 2 || (int) $r['rejected'] !== 0) { fwrite(STDERR, "lot nominal: " . json_encode($r) . "\n"); exit(1); }

/* Refus métier d'une ligne : les autres sont enregistrées. */
$r = homeboard::saveTilesBulk(json_encode(array(array('id' => 1, 'kind' => 'button'), array('id' => 2, 'label' => 'C'))));
if ((int) $r['updated'] !== 1 || (int) $r['rejected'] !== 1) { fwrite(STDERR, "refus métier: " . json_encode($r) . "\n"); exit(2); }
if (DB::$tiles[2]['label'] !== 'C' || DB::$tiles[1]['label'] !== 'A') { fwrite(STDERR, "état après refus métier incohérent\n"); exit(3); }

/* Exception technique : tout le lot est annulé et l'exception remonte. */
DB::$failUpdateId = 2;
DB::$events = array();
$threw = false;
$business = false;
try {
    homeboard::saveTilesBulk(json_encode(array(array('id' => 1, 'label' => 'X'), array('id' => 2, 'label' => 'Y'))));
} catch (Throwable $e) {
    $threw = true;
    $business = ($e instanceof homeboardException);
}
if (!$threw) { fwrite(STDERR, "exception technique absorbée\n"); exit(4); }
if ($business) { fwrite(STDERR, "exception technique requalifiée en erreur métier\n"); exit(5); }
if (!in_array('rollback', DB::$events, true) || in_array('commit', DB::$events, true)) { fwrite(STDERR, "transaction non annulée: " . json_encode(DB::$events) . "\n"); exit(6); }
if (DB::$tiles[1]['label'] !== 'A' || DB::$tiles[2]['label'] !== 'C') { fwrite(STDERR, "rollback incomplet: " . json_encode(DB::$tiles) . "\n"); exit(7); }
echo "P2.4 OK\n";
"""


# ---------------------------------------------------------------------------
# P2.5 — scan : room_id entier reconnu, puis pièce renommée
# ---------------------------------------------------------------------------
SCAN_CORE = r"""<?php
class config { static function byKey($k, $p = null, $d = null) { return $d; } }
class log { static function add($_p, $_l, $_m) {} }
class DB {
    const FETCH_TYPE_ALL = 1;
    const FETCH_TYPE_ROW = 3;
    static $rooms = array();
    static function Prepare($sql, $args, $mode = self::FETCH_TYPE_ALL) {
        $sql = preg_replace('/\s+/', ' ', trim($sql));
        if (strpos($sql, 'SELECT e.id, e.name, e.object_id') === 0) {
            return array(array('id' => 10, 'name' => 'Sonde', 'object_id' => 1, 'eqType_name' => 'plugin', 'obj_name' => 'Salon'));
        }
        if (strpos($sql, 'SELECT cmd_id FROM homeboard_tile WHERE eq_id = ?') === 0) { return array(); }
        if (strpos($sql, 'SELECT * FROM homeboard_room') === 0) {
            $out = array_values(self::$rooms);
            usort($out, function ($a, $b) { return ($a['pos'] - $b['pos']) ?: ($a['id'] - $b['id']); });
            return $out;
        }
        if (strpos($sql, 'SELECT id, name, generic_type, subType, unite, isHistorized FROM cmd WHERE eqLogic_id = ?') === 0) {
            return array(array('id' => 7, 'name' => 'Température', 'generic_type' => 'TEMPERATURE',
                'subType' => 'numeric', 'unite' => '°C', 'isHistorized' => 1));
        }
        throw new Exception('SQL inattendu : ' . $sql);
    }
}
class eqLogic {}
class cmd {}
"""

SCAN_SCRIPT = r"""<?php
require 'plugins/homeboard/core/class/homeboard.class.php';
homeboardState::$boardRef = 1;
homeboardState::$boardsCache = array(array(
    'id' => 1, 'name' => 'T', 'slug' => 't', 'object_id' => 0, 'isEnable' => 1,
    'isVisible' => 1, 'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0,
    'wallWidgets' => '[]', 'isDefault' => 1,
));
DB::$rooms = array(5 => array('id' => 5, 'name' => 'Salon', 'icon' => 'home', 'pos' => 0, 'isVisible' => 1));
$out = homeboard::scan();
if (count($out) !== 1) { fwrite(STDERR, "scan vide\n"); exit(1); }
if ((int) $out[0]['room_id'] !== 5 || $out[0]['room'] !== 'Salon') {
    fwrite(STDERR, "room_id non rapproché: " . json_encode($out[0]) . "\n"); exit(2);
}
DB::$rooms[5]['name'] = 'Séjour';
$out = homeboard::scan();
if ((int) $out[0]['room_id'] !== 0 || $out[0]['room'] !== 'Salon') {
    fwrite(STDERR, "ancienne pièce encore rapprochée: " . json_encode($out[0]) . "\n"); exit(3);
}
if ((int) homeboard::roomByName('Séjour') !== 5 || (int) homeboard::roomByName('Salon') !== 0) {
    fwrite(STDERR, "renommage de pièce mal suivi\n"); exit(4);
}
echo "P2.5 OK\n";
"""


# ---------------------------------------------------------------------------
# P1.4 — migration : marqueurs absent, vide, valide, invalide + rattachement
# ---------------------------------------------------------------------------
MIGRATION_CORE = r"""<?php
class config {
    static $vals = array();
    static function byKey($k, $p = null, $d = null) { return array_key_exists($k, self::$vals) ? self::$vals[$k] : $d; }
    static function save($k, $v, $p = null) { self::$vals[$k] = $v; }
}
class log { static $lines = array(); static function add($_p, $_l, $_m) { self::$lines[] = (string) $_m; } }
class eqLogic {
    static $all = array();
    static $nextId = 100;
    public $id = 0, $name = '', $type = '', $isEnable = 1, $isVisible = 1, $object_id = 0, $conf = array();
    function getId() { return $this->id; }
    function getName() { return $this->name; }
    function setName($n) { $this->name = $n; }
    function getEqType_name() { return $this->type; }
    function setEqType_name($t) { $this->type = $t; }
    function getIsEnable() { return $this->isEnable; }
    function setIsEnable($v) { $this->isEnable = $v; }
    function getIsVisible() { return $this->isVisible; }
    function setIsVisible($v) { $this->isVisible = $v; }
    function getObject_id() { return $this->object_id; }
    function getConfiguration($k = null) { return $this->conf; }
    function setConfiguration($k, $v) { $this->conf[$k] = $v; }
    function hasRight($r) { return true; }
    function save() {
        if (!(int) $this->id) { $this->id = self::$nextId++; }
        $found = false;
        foreach (self::$all as $i => $e) { if ((int) $e->getId() === (int) $this->id) { self::$all[$i] = $this; $found = true; } }
        if (!$found) { self::$all[] = $this; }
        if (method_exists($this, 'postSave')) { $this->postSave(); }
        return $this;
    }
    static function byType($t) {
        $out = array();
        foreach (self::$all as $e) { if ($e->getEqType_name() === $t) { $out[] = $e; } }
        return $out;
    }
    static function byId($id) {
        foreach (self::$all as $e) { if ((int) $e->getId() === (int) $id) { return $e; } }
        return null;
    }
}
class DB {
    const FETCH_TYPE_ALL = 1;
    const FETCH_TYPE_ROW = 3;
    static $legacyExists = false;
    static $legacyInvalid = false;
    static $legacyRows = array();
    static $state = array();
    static $tiles = array();
    static $failMove = false;
    static $failRename = false;
    static $snapshot = null;
    static $pdo = null;
    static function getConnection() { if (!self::$pdo) { self::$pdo = new FakePdo(); } return self::$pdo; }
    static function Prepare($sql, $args, $mode = self::FETCH_TYPE_ALL) {
        $sql = preg_replace('/\s+/', ' ', trim($sql));
        if (strpos($sql, 'SELECT v FROM homeboard_state WHERE k = ?') === 0) {
            return isset(self::$state[$args[0]]) ? array('v' => self::$state[$args[0]]) : array();
        }
        if (strpos($sql, 'INSERT INTO homeboard_state') === 0) {
            self::$state[$args[0]] = $args[1];
            return 1;
        }
        if (strpos($sql, 'SELECT COUNT(*) AS n FROM information_schema.tables') === 0) {
            if (self::$legacyInvalid === 'string') { return 'invalide'; }
            if (self::$legacyInvalid) { return false; }
            return array('n' => self::$legacyExists ? 1 : 0);
        }
        if (strpos($sql, 'SELECT * FROM homeboard_board ORDER BY pos, id') === 0) {
            $rows = array_values(self::$legacyRows);
            usort($rows, function ($a, $b) { return ($a['pos'] - $b['pos']) ?: ($a['id'] - $b['id']); });
            return $rows;
        }
        if (strpos($sql, 'SELECT COUNT(*) AS n FROM homeboard_tile WHERE eq_id IN (') === 0) {
            $n = 0;
            foreach (self::$tiles as $t) { if (in_array((int) $t['eq_id'], array_map('intval', $args), true)) { $n++; } }
            return array('n' => $n);
        }
        if (strpos($sql, 'SELECT id, eq_id FROM homeboard_tile WHERE eq_id IN (') === 0) {
            $ids = array_map('intval', $args);
            $out = array();
            foreach (self::$tiles as $t) {
                if (in_array((int) $t['eq_id'], $ids, true)) {
                    $out[] = array('id' => (int) $t['id'], 'eq_id' => (int) $t['eq_id']);
                }
            }
            return $out;
        }
        if (strpos($sql, 'SELECT id, eq_id FROM homeboard_tile WHERE id IN (') === 0) {
            $ids = array_map('intval', $args);
            $out = array();
            foreach (self::$tiles as $t) {
                if (in_array((int) $t['id'], $ids, true)) {
                    $out[] = array('id' => (int) $t['id'], 'eq_id' => (int) $t['eq_id']);
                }
            }
            return $out;
        }
        if (strpos($sql, 'SELECT DISTINCT eq_id FROM homeboard_tile') === 0) {
            $seen = array();
            foreach (self::$tiles as $t) { $seen[(int) $t['eq_id']] = true; }
            $out = array();
            foreach (array_keys($seen) as $eqId) { $out[] = array('eq_id' => $eqId); }
            return $out;
        }
        throw new Exception('SQL inattendu : ' . $sql);
    }
}
class FakePdo {
    public $tx = false;
    function beginTransaction() { $this->tx = true; DB::$snapshot = array('tiles' => DB::$tiles, 'state' => DB::$state); }
    function commit() { $this->tx = false; DB::$snapshot = null; }
    function rollBack() { if (DB::$snapshot !== null) { DB::$tiles = DB::$snapshot['tiles']; DB::$state = DB::$snapshot['state']; } $this->tx = false; DB::$snapshot = null; }
    function inTransaction() { return $this->tx; }
    function prepare($sql) {
        $map = array();
        if (preg_match_all('/WHEN (\d+) THEN (\d+)/', $sql, $m, PREG_SET_ORDER)) {
            foreach ($m as $x) { $map[(int) $x[1]] = (int) $x[2]; }
        }
        return new FakeStmt($map, DB::$failMove);
    }
    function exec($sql) {
        if (strpos($sql, 'RENAME TABLE `homeboard_board`') === 0) {
            if (DB::$failRename) { return false; }
            DB::$legacyExists = false;
            return 1;
        }
        return 1;
    }
    function errorInfo() { return array('HY000', 1, 'simulation'); }
}
class FakeStmt {
    public $map, $fail;
    function __construct($map, $fail) { $this->map = $map; $this->fail = $fail; }
    function execute() {
        if ($this->fail) { return false; }
        foreach (DB::$tiles as $i => $t) {
            if (isset($this->map[(int) $t['eq_id']])) { DB::$tiles[$i]['eq_id'] = $this->map[(int) $t['eq_id']]; }
        }
        return true;
    }
}
class cmd {}
class scenario {}
"""

MIGRATION_SCRIPT = r"""<?php
require 'plugins/homeboard/core/class/homeboard.class.php';

function eqBoard($id, $slug, $name) {
    $e = new eqLogic();
    $e->id = $id; $e->name = $name; $e->type = 'homeboard';
    $e->conf = array('slug' => $slug, 'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0, 'wallWidgets' => '[]');
    return $e;
}
function resetAll() {
    eqLogic::$all = array(); eqLogic::$nextId = 100;
    DB::$legacyExists = false; DB::$legacyInvalid = false; DB::$legacyRows = array(); DB::$state = array(); DB::$tiles = array();
    DB::$failMove = false; DB::$failRename = false; DB::$snapshot = null; DB::$pdo = null;
    config::$vals = array('migratedEqLogic' => 0);
    homeboardState::$boardsCache = null;
    homeboardState::$boardRef = null;
    homeboardState::$legacyProbe = null;
    log::$lines = array();
}
function legacyRow($id, $slug, $name, $pos = 0) {
    return array('id' => $id, 'slug' => $slug, 'name' => $name, 'pos' => $pos, 'isVisible' => 1,
        'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0, 'wallWidgets' => '[]');
}
function tile($id, $eqId) {
    return array('id' => $id, 'eq_id' => $eqId, 'room_id' => 1, 'cmd_id' => 0, 'scenario_id' => 0,
        'label' => 'T', 'kind' => 'sensor', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0);
}
function tileEq($id) { return (int) DB::$tiles[$id]['eq_id']; }

/* 1) Marqueur absent : création des équipements et déplacement des tuiles. */
resetAll();
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$tiles = array(11 => tile(11, 1), 12 => tile(12, 2));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 1) { fwrite(STDERR, "absent: migration incomplète\n"); exit(1); }
if (tileEq(11) === 1 || tileEq(12) === 2) { fwrite(STDERR, "absent: tuiles non déplacées\n"); exit(2); }
if (tileEq(11) === tileEq(12)) { fwrite(STDERR, "absent: tuiles fusionnées\n"); exit(3); }

/* 2) Marqueur vide avec tableaux déjà présents : le déplacement doit avoir lieu. */
resetAll();
eqLogic::$all = array(eqBoard(200, 'c', 'C'), eqBoard(201, 'd', 'D'));
DB::$legacyExists = true;
DB::$legacyRows = array(3 => legacyRow(3, 'c', 'C'), 4 => legacyRow(4, 'd', 'D', 1));
DB::$state['migrationTilesDone'] = '';
DB::$tiles = array(21 => tile(21, 3), 22 => tile(22, 4));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists) { fwrite(STDERR, "vide: table non renommée\n"); exit(4); }
if (tileEq(21) !== 200 || tileEq(22) !== 201) { fwrite(STDERR, "vide: tuiles restées sur anciens identifiants " . tileEq(21) . ',' . tileEq(22) . "\n"); exit(5); }
if (DB::$state['migrationTilesDone'] !== '') { fwrite(STDERR, "vide: marqueur non nettoyé\n"); exit(6); }

/* 2b) Marqueur vide ou absent avec tableaux déjà présents et identifiants
   croisés (1→2, 2→3) : aucune preuve durable que les tuiles n'ont pas déjà
   été déplacées. Le rejeu fusionnerait les deux tableaux sur 3 : refus. */
foreach (array('', null) as $marker) {
    resetAll();
    eqLogic::$all = array(eqBoard(2, 'a', 'A'), eqBoard(3, 'b', 'B'));
    DB::$legacyExists = true;
    DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
    if ($marker !== null) { DB::$state['migrationTilesDone'] = $marker; }
    DB::$tiles = array(21 => tile(21, 2), 22 => tile(22, 3));
    $blocked = false;
    try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
    if (!$blocked || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0) {
        fwrite(STDERR, "croisé: reprise ambiguë non bloquée (marqueur " . var_export($marker, true) . ")\n"); exit(15);
    }
    if (tileEq(21) !== 2 || tileEq(22) !== 3) {
        fwrite(STDERR, "croisé: tuiles modifiées malgré le refus (" . tileEq(21) . ',' . tileEq(22) . ")\n"); exit(16);
    }
}

/* 2c) Première migration certaine : les équipements sont créés par cette
   exécution (identifiants neufs 2, 3 croisant les anciens 1, 2). Aucune tuile
   n'a pu être déplacée auparavant : le déplacement simultané reste permis. */
resetAll();
eqLogic::$nextId = 2;
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$tiles = array(23 => tile(23, 1), 24 => tile(24, 2));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || tileEq(23) !== 2 || tileEq(24) !== 3) {
    fwrite(STDERR, "neuve croisée: migration légitime bloquée ou fausse (" . tileEq(23) . ',' . tileEq(24) . ")\n"); exit(17);
}

/* 3) Marqueur valide (reprise après déplacement) : pas de rejeu. */
resetAll();
eqLogic::$all = array(eqBoard(300, 'e', 'E'));
DB::$legacyExists = true;
DB::$legacyRows = array(5 => legacyRow(5, 'e', 'E'));
DB::$state['migrationTilesDone'] = json_encode(array(5 => 300));
DB::$tiles = array(31 => tile(31, 300));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || tileEq(31) !== 300) { fwrite(STDERR, "valide: reprise incorrecte\n"); exit(7); }

/* Reprise ambiguë : ne jamais rejouer 1→2→3 ni accepter un marqueur partiel.
   L'ancien marqueur tableau seul ne permet pas de certifier les tuiles lors
   d'un déplacement croisé : refus. */
foreach (array('{cassé', '{"1":2}', '{"1":2,"2":3}') as $marker) {
    resetAll();
    eqLogic::$all = array(eqBoard(2, 'a', 'A'), eqBoard(3, 'b', 'B'));
    DB::$legacyExists = true;
    DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B'));
    DB::$state['migrationTilesDone'] = $marker;
    DB::$tiles = array(31 => tile(31, 2));
    $blocked = false;
    try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
    if (!$blocked || !DB::$legacyExists || tileEq(31) !== 2) {
        fwrite(STDERR, "reprise ambiguë incorrecte (" . $marker . ")\n"); exit(14);
    }
}

/* 4) Marqueur valide mais tuile non rattachée : refus avant renommage. */
resetAll();
DB::$legacyExists = true;
eqLogic::$all = array(eqBoard(301, 'f', 'F'));
DB::$legacyRows = array(6 => legacyRow(6, 'f', 'F'));
DB::$state['migrationTilesDone'] = json_encode(array(6 => 301));
DB::$tiles = array(41 => tile(41, 6));
$threw = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (Throwable $e) { $threw = true; }
if (!$threw || !DB::$legacyExists || tileEq(41) !== 6 || (int) config::byKey('migratedEqLogic') !== 0) {
    fwrite(STDERR, "incohérent: renommage effectué malgré tuile orpheline\n"); exit(8);
}

/* 5) Marqueur JSON illisible : recomposition de la correspondance, pas de perte. */
resetAll();
eqLogic::$all = array(eqBoard(400, 'g', 'G'));
DB::$legacyExists = true;
DB::$legacyRows = array(7 => legacyRow(7, 'g', 'G'));
DB::$state['migrationTilesDone'] = '{cassé';
DB::$tiles = array(51 => tile(51, 7));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || tileEq(51) !== 400) { fwrite(STDERR, "illisible: tuile perdue (eq " . tileEq(51) . ")\n"); exit(9); }
$logged = false;
foreach (log::$lines as $l) { if (strpos($l, 'invalide') !== false) { $logged = true; } }
if (!$logged) { fwrite(STDERR, "illisible: anomalie non journalisée\n"); exit(10); }

/* 6) Marqueur de structure invalide : même reprise sans perte. */
resetAll();
eqLogic::$all = array(eqBoard(500, 'h', 'H'));
DB::$legacyExists = true;
DB::$legacyRows = array(8 => legacyRow(8, 'h', 'H'));
DB::$state['migrationTilesDone'] = '{"8":"x"}';
DB::$tiles = array(61 => tile(61, 8));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || tileEq(61) !== 500) { fwrite(STDERR, "structure: tuile perdue (eq " . tileEq(61) . ")\n"); exit(11); }

/* 7) Échec du déplacement : rollback, table conservée, marqueur non posé. */
resetAll();
eqLogic::$all = array(eqBoard(600, 'i', 'I'));
DB::$legacyExists = true;
DB::$legacyRows = array(9 => legacyRow(9, 'i', 'I'));
DB::$tiles = array(71 => tile(71, 9));
DB::$failMove = true;
$threw = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (Throwable $e) { $threw = true; }
if (!$threw || !DB::$legacyExists || tileEq(71) !== 9) {
    fwrite(STDERR, "échec: rollback/renommage incorrect\n"); exit(12);
}
if (isset(DB::$state['migrationTilesDone']) && DB::$state['migrationTilesDone'] !== '') {
    fwrite(STDERR, "échec: marqueur posé malgré rollback\n"); exit(13);
}

/* 7bis) P2 — reprise après rollback du déplacement : la première tentative
   crée les équipements 2 et 3 puis échoue (transaction annulée). La preuve
   durable de préparation permet la reprise sans perte ni fusion. */
resetAll();
eqLogic::$nextId = 2;
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$tiles = array(11 => tile(11, 1), 12 => tile(12, 2));
DB::$failMove = true;
$threw = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (Throwable $e) { $threw = true; }
if (!$threw || !DB::$legacyExists || tileEq(11) !== 1 || tileEq(12) !== 2
    || count(eqLogic::$all) !== 2 || (int) config::byKey('migratedEqLogic') !== 0) {
    fwrite(STDERR, "rollback: premier passage incorrect\n"); exit(38);
}
DB::$failMove = false;
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 1
    || tileEq(11) !== 2 || tileEq(12) !== 3 || count(eqLogic::$all) !== 2) {
    fwrite(STDERR, "rollback: reprise refusée ou perdue (" . tileEq(11) . ',' . tileEq(12) . ")\n"); exit(39);
}
/* Une reprise ambiguë sur cibles préexistantes sans préparation valide reste
   refusée : un marqueur de préparation incohérent ne l'autorise pas. */
resetAll();
eqLogic::$all = array(eqBoard(2, 'a', 'A'), eqBoard(3, 'b', 'B'));
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$state['migrationPrepared'] = json_encode(array('version' => 1, 'rows' => array(1 => 'a', 2 => 'c')));
DB::$tiles = array(21 => tile(21, 2), 22 => tile(22, 3));
$blocked = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked || !DB::$legacyExists || tileEq(21) !== 2 || tileEq(22) !== 3) {
    fwrite(STDERR, "rollback: préparation falsifiée non refusée\n"); exit(40);
}

/* 8) P1.1 — doublons de slug, destinations dupliquées, tuiles orphelines et
   marqueur décrivant des tuiles déjà fusionnées : refus avant renommage. */
resetAll();
eqLogic::$all = array(eqBoard(100, 'dup', 'Existant'));
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'dup', 'A'), 2 => legacyRow(2, 'dup', 'B', 1));
DB::$tiles = array(81 => tile(81, 1), 82 => tile(82, 2));
$blocked = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0
    || tileEq(81) !== 1 || tileEq(82) !== 2) {
    fwrite(STDERR, "slugs dupliqués: migration non refusée ou tuiles fusionnées\n"); exit(18);
}

resetAll();
eqLogic::$all = array(eqBoard(100, 'a', 'A'));
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'));
DB::$tiles = array(83 => tile(83, 1), 84 => tile(84, 77));
$blocked = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0
    || tileEq(83) !== 1 || tileEq(84) !== 77) {
    fwrite(STDERR, "tuile orpheline: renommage effectué ou rattachement modifié\n"); exit(19);
}

resetAll();
eqLogic::$all = array(eqBoard(3, 'same', 'Same'));
DB::$legacyExists = true;
/* Slugs hérités distincts : l'échec doit venir du marqueur de fusion
   (deux destinations identiques), pas d'un doublon de slug. */
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$state['migrationTilesDone'] = json_encode(array(1 => 3, 2 => 3));
DB::$tiles = array(85 => tile(85, 3), 86 => tile(86, 3));
$blocked = false;
$reason = '';
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; $reason = $e->getMessage(); }
if (!$blocked || strpos($reason, 'destinations dupliquées') === false
    || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0) {
    fwrite(STDERR, "marqueur fusionné: migration non refusée pour la bonne raison (" . $reason . ")\n"); exit(20);
}

/* 8bis) P1.1 — deux équipements homeboard existants de même slug : la
   résolution du slug est ambiguë, la reprise doit être refusée. */
resetAll();
eqLogic::$all = array(eqBoard(100, 'dup', 'A'), eqBoard(101, 'dup', 'B'));
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'dup', 'D'));
DB::$tiles = array(87 => tile(87, 1));
$blocked = false;
$reason = '';
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; $reason = $e->getMessage(); }
if (!$blocked || strpos($reason, 'équipements existants') === false
    || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0 || tileEq(87) !== 1) {
    fwrite(STDERR, "slugs existants dupliqués: reprise non refusée (" . $reason . ")\n"); exit(26);
}

/* 8ter) P1.1 — ancien marqueur valide 1→2, 2→3, slugs distincts, tuiles
   déjà fusionnées sur 3,3 : l'ancien marqueur ne certifie aucune tuile,
   la reprise doit être refusée. */
resetAll();
eqLogic::$all = array(eqBoard(2, 'a', 'A'), eqBoard(3, 'b', 'B'));
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$state['migrationTilesDone'] = json_encode(array(1 => 2, 2 => 3));
DB::$tiles = array(88 => tile(88, 3), 89 => tile(89, 3));
$blocked = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0
    || tileEq(88) !== 3 || tileEq(89) !== 3) {
    fwrite(STDERR, "marqueur croisé tuiles fusionnées: reprise non refusée\n"); exit(27);
}

/* 8quater) P1.1 — reprise avec correspondance par tuile durable : le
   marqueur v2 est écrit dans la transaction du déplacement. Après un
   renommage raté, les tuiles déjà déplacées sont vérifiées puis la reprise
   aboutit ; si elles ont été fusionnées entre-temps, elle est refusée. */
resetAll();
eqLogic::$nextId = 2;
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$tiles = array(11 => tile(11, 1), 12 => tile(12, 2));
DB::$failRename = true;
$threw = false;
try { homeboard::migrateBoardsToEqLogic(); } catch (Throwable $e) { $threw = true; }
$markerV2 = isset(DB::$state['migrationTilesDone']) ? (string) DB::$state['migrationTilesDone'] : '';
if (!$threw || !DB::$legacyExists || tileEq(11) !== 2 || tileEq(12) !== 3 || $markerV2 === '') {
    fwrite(STDERR, "v2: premier passage incomplet (" . tileEq(11) . ',' . tileEq(12) . ")\n"); exit(28);
}
DB::$failRename = false;
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 1
    || tileEq(11) !== 2 || tileEq(12) !== 3) {
    fwrite(STDERR, "v2: reprise correcte refusée ou perdue\n"); exit(29);
}

resetAll();
eqLogic::$nextId = 2;
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$tiles = array(11 => tile(11, 1), 12 => tile(12, 2));
DB::$failRename = true;
try { homeboard::migrateBoardsToEqLogic(); } catch (Throwable $e) {}
DB::$tiles[11]['eq_id'] = 3; /* fusion simulée après déplacement */
DB::$failRename = false;
$blocked = false;
$reason = '';
try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; $reason = $e->getMessage(); }
if (!$blocked || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0) {
    fwrite(STDERR, "v2: fusion de tuiles non refusée (" . $reason . ")\n"); exit(30);
}

/* 8quinquies) P2 — marqueur v2 incomplet : version, compteur de tuiles ou
   liste tronquée empêchent le renommage. Une correspondance amputée ne doit
   jamais être acceptée comme preuve de reprise. */
$badMarkers = array(
    array('version' => 2, 'boards' => array(1 => 2, 2 => 3), 'tiles' => array(11 => 1)),
    array('version' => 2, 'boards' => array(1 => 2, 2 => 3), 'tiles' => array(12 => 2)),
    array('version' => 2, 'boards' => array(1 => 2, 2 => 3), 'tiles' => array()),
    array('version' => 2, 'boards' => array(1 => 2, 2 => 3), 'tiles' => array(11 => 1, 12 => 2), 'count' => 1),
    array('version' => 2, 'boards' => array(1 => 2, 2 => 3), 'tiles' => array(11 => 1, 12 => 2)),
    array('version' => 1, 'boards' => array(1 => 2, 2 => 3), 'tiles' => array(11 => 1, 12 => 2), 'count' => 2),
);
foreach ($badMarkers as $badMarker) {
    resetAll();
    eqLogic::$all = array(eqBoard(2, 'a', 'A'), eqBoard(3, 'b', 'B'));
    DB::$legacyExists = true;
    DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
    DB::$state['migrationTilesDone'] = json_encode($badMarker);
    DB::$tiles = array(11 => tile(11, 3), 12 => tile(12, 3));
    $blocked = false;
    try { homeboard::migrateBoardsToEqLogic(); } catch (homeboardException $e) { $blocked = true; }
    if (!$blocked || !DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 0
        || tileEq(11) !== 3 || tileEq(12) !== 3) {
        fwrite(STDERR, "v2 incomplet: marqueur accepté " . json_encode($badMarker) . "\n"); exit(41);
    }
}
/* Marqueur v2 complet et cohérent : la reprise reste valide. */
resetAll();
eqLogic::$all = array(eqBoard(2, 'a', 'A'), eqBoard(3, 'b', 'B'));
DB::$legacyExists = true;
DB::$legacyRows = array(1 => legacyRow(1, 'a', 'A'), 2 => legacyRow(2, 'b', 'B', 1));
DB::$state['migrationTilesDone'] = json_encode(array('version' => 2,
    'boards' => array(1 => 2, 2 => 3), 'tiles' => array(11 => 1, 12 => 2), 'count' => 2));
DB::$tiles = array(11 => tile(11, 2), 12 => tile(12, 3));
homeboard::migrateBoardsToEqLogic();
if (DB::$legacyExists || (int) config::byKey('migratedEqLogic') !== 1
    || tileEq(11) !== 2 || tileEq(12) !== 3) {
    fwrite(STDERR, "v2 complet: reprise valide refusée ou perdue\n"); exit(42);
}

/* 9) P1.4 — détection en erreur : jamais « pas de migration » (indéterminé). */
foreach (array(true, 'string') as $invalidResult) {
    resetAll();
    config::$vals['migratedEqLogic'] = 0;
    DB::$legacyInvalid = $invalidResult;
    $threw = false;
    try { homeboard::legacyTableExists(); } catch (Throwable $e) { $threw = true; }
    if (!$threw) {
        fwrite(STDERR, "détection SQL invalide assimilée à une absence: " . var_export($invalidResult, true) . "\n"); exit(31);
    }
    if (homeboard::legacyMigrationPending() !== true) {
        fwrite(STDERR, "détection SQL invalide: migration déclarée absente\n"); exit(32);
    }
    $diag = homeboard::legacyMigrationDiagnostic();
    if (empty($diag['unknown']) || empty($diag['pending'])) {
        fwrite(STDERR, "détection SQL invalide: état indéterminé non signalé\n"); exit(33);
    }
}
resetAll();
config::$vals['migratedEqLogic'] = 0;
homeboardState::$legacyProbe = function () { throw new Exception('connexion perdue'); };
if (homeboard::legacyMigrationPending() !== true) {
    fwrite(STDERR, "détection en erreur: migration déclarée absente\n"); exit(21);
}
$diag = homeboard::legacyMigrationDiagnostic();
if (empty($diag['unknown']) || empty($diag['pending'])) {
    fwrite(STDERR, "diagnostic en erreur: état indéterminé non signalé\n"); exit(22);
}

/* 10) P1.4 — mutations de rattachement et suppression suspendues pendant la
   migration (y compris quand la détection est indéterminée). */
$check503 = function ($fn) {
    try { $fn(); return false; }
    catch (homeboardException $e) { return strpos($e->getMessage(), '503 ') === 0; }
    catch (Throwable $e) { return false; }
};
$pendingCases = array(
    'saveTile' => function () { homeboard::saveTile(array()); },
    'saveTilesBulk' => function () { homeboard::saveTilesBulk('[]'); },
    'importTiles' => function () { homeboard::importTiles('[]'); },
    'deleteTile' => function () { homeboard::deleteTile(1); },
);
foreach (array('probe', 'table') as $mode) {
    resetAll();
    config::$vals['migratedEqLogic'] = 0;
    if ($mode === 'probe') {
        homeboardState::$legacyProbe = function () { throw new Exception('connexion perdue'); };
    } else {
        DB::$legacyExists = true;
    }
    foreach ($pendingCases as $label => $fn) {
        if (!$check503($fn)) {
            fwrite(STDERR, "mutation non suspendue ($mode/$label)\n"); exit(23);
        }
    }
    $hb = new homeboard();
    $hb->id = 700; $hb->name = 'X'; $hb->type = 'homeboard';
    $hb->conf = array('slug' => 'x', 'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0, 'wallWidgets' => '[]');
    eqLogic::$all = array($hb, eqBoard(701, 'y', 'Y'));
    DB::$tiles = array(90 => tile(90, 700));
    if (!$check503(function () use ($hb) { $hb->preRemove(); })) {
        fwrite(STDERR, "suppression de tableau non suspendue ($mode)\n"); exit(24);
    }
    if (!isset(DB::$tiles[90]) || tileEq(90) !== 700) {
        fwrite(STDERR, "tuiles supprimées pendant la migration ($mode)\n"); exit(25);
    }
}
homeboardState::$legacyProbe = null;

echo "P1.4 OK\n";
"""


# ---------------------------------------------------------------------------
# P1.3 — liste serveur des actions autorisées : même refus de la bascule
# ambiguë que les capacités exposées à l'interface
# ---------------------------------------------------------------------------
ALLOWED_CORE = r"""<?php
class config { static function byKey($k, $p = null, $d = null) { return $d; } }
class log { static function add($_p, $_l, $_m) {} }
class DB {
    const FETCH_TYPE_ALL = 1;
    const FETCH_TYPE_ROW = 3;
    static $tiles = null;
    static function Prepare($sql, $args, $mode = self::FETCH_TYPE_ALL) {
        $sql = preg_replace('/\s+/', ' ', trim($sql));
        if (strpos($sql, 'SELECT COUNT(*) AS n FROM information_schema.tables') === 0) { return array('n' => 0); }
        if (strpos($sql, 'SELECT * FROM homeboard_room') === 0) {
            return array(array('id' => 1, 'name' => 'Salon', 'icon' => 'home', 'pos' => 0, 'isVisible' => 1));
        }
        if (strpos($sql, 'SELECT * FROM homeboard_tile WHERE eq_id = ?') === 0) {
            if (self::$tiles !== null) { return self::$tiles; }
            return array(array('id' => 1, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 10, 'scenario_id' => 0,
                'label' => 'L', 'kind' => 'auto', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0));
        }
        throw new Exception('SQL inattendu : ' . $sql);
    }
}
class eqLogic {
    static $board = null;
    static function byType($t) { return self::$board ? array(self::$board) : array(); }
    static function byId($id) { return (self::$board && (int) self::$board->id === (int) $id) ? self::$board : null; }
}
class boardEq extends eqLogic {
    public $id = 1, $name = 'Tableau', $conf = array('slug' => 't', 'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0, 'wallWidgets' => '[]');
    function getId() { return $this->id; }
    function getName() { return $this->name; }
    function getEqType_name() { return 'homeboard'; }
    function getConfiguration($k = null) { return $this->conf; }
    function getObject_id() { return 0; }
    function getIsEnable() { return 1; }
    function getIsVisible() { return 1; }
    function hasRight($r) { return true; }
}
class cmd {
    public $id, $name, $gt, $type, $sub, $eq;
    static $all = array();
    function __construct($id, $name, $gt, $type, $eq, $sub = 'binary') {
        $this->id = $id; $this->name = $name; $this->gt = $gt; $this->type = $type; $this->eq = $eq; $this->sub = $sub;
    }
    static function byId($id) { return isset(self::$all[(int) $id]) ? self::$all[(int) $id] : null; }
    function getId() { return $this->id; }
    function getName() { return $this->name; }
    function getGeneric_type() { return $this->gt; }
    function getType() { return $this->type; }
    function getSubType() { return $this->sub; }
    function getEqLogic() { return $this->eq; }
    function getIsHistorized() { return 0; }
    function getUnite() { return ''; }
    function getConfiguration($k, $d = '') { return $d; }
}
class fakeDevice {
    public $cmds;
    function __construct($cmds = array()) { $this->cmds = $cmds; }
    function getCmd() { return $this->cmds; }
    function hasRight($r) { return true; }
    function getIsEnable() { return 1; }
    function getName() { return 'Appareil'; }
    function getId() { return 1; }
}
class scenario {}
"""

ALLOWED_SCRIPT = r"""<?php
require 'plugins/homeboard/core/class/homeboard.class.php';

$dev = new fakeDevice(array());
$pilot = new cmd(10, 'Canal 1', 'LIGHT_STATE', 'info', $dev);
$on1 = new cmd(11, 'Canal 1 On', 'LIGHT_ON', 'action', $dev);
$on2 = new cmd(12, 'Canal 2 On', 'LIGHT_ON', 'action', $dev);
$tg = new cmd(13, 'Canal 2 Toggle', 'LIGHT_TOGGLE', 'action', $dev);
$off = new cmd(14, 'Canal 1 Off', 'LIGHT_OFF', 'action', $dev);
$dev->cmds = array($pilot, $on1, $on2, $tg, $off);
cmd::$all = array(10 => $pilot, 11 => $on1, 12 => $on2, 13 => $tg, 14 => $off);
eqLogic::$board = new boardEq();
homeboardState::$boardRef = '1';

$allowed = homeboard::allowedActions(true);
foreach (array(11, 12, 13) as $id) {
    if (isset($allowed[$id])) { fwrite(STDERR, "action ambiguë autorisée côté serveur: " . $id . "\n"); exit(1); }
}
if (!isset($allowed[14])) { fwrite(STDERR, "action unique perdue\n"); exit(2); }

$blocked = false;
try { homeboard::exec(13, null); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked) { fwrite(STDERR, "exec de la bascule ambiguë accepté\n"); exit(3); }

/* Équipement multicanal : deux états, une seule bascule sur le second canal.
   La tuile du premier canal ne doit pas autoriser cette bascule côté serveur. */
$dev2 = new fakeDevice(array());
$m1 = new cmd(10, 'Canal 1', 'LIGHT_STATE', 'info', $dev2);
$m2 = new cmd(20, 'Canal 2', 'LIGHT_STATE', 'info', $dev2);
$mtg = new cmd(21, 'Canal 2 Toggle', 'LIGHT_TOGGLE', 'action', $dev2);
$dev2->cmds = array($m1, $m2, $mtg);
cmd::$all = array(10 => $m1, 20 => $m2, 21 => $mtg);
$allowed2 = homeboard::allowedActions(true);
if (isset($allowed2[21])) {
    fwrite(STDERR, "multicanal: bascule étrangère autorisée côté serveur\n"); exit(4);
}
$blocked = false;
try { homeboard::exec(21, null); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked) { fwrite(STDERR, "multicanal: exec de la bascule étrangère accepté\n"); exit(5); }

/* Collision « Canal 1 » / « Canal-1 » et unique « Off » sans type
   générique : chaque canal n'autorise que son action, jamais celle de
   l'autre ni le repli générique. */
$dev3 = new fakeDevice(array());
$c1 = new cmd(10, 'Canal 1', 'LIGHT_STATE', 'info', $dev3);
$c2 = new cmd(20, 'Canal-1', 'LIGHT_STATE', 'info', $dev3);
$on1 = new cmd(21, 'Canal 1', 'LIGHT_ON', 'action', $dev3);
$on2 = new cmd(22, 'Canal-1', 'LIGHT_ON', 'action', $dev3);
$off3 = new cmd(23, 'Off', '', 'action', $dev3);
$dev3->cmds = array($c1, $c2, $on1, $on2, $off3);
cmd::$all = array(10 => $c1, 20 => $c2, 21 => $on1, 22 => $on2, 23 => $off3);
DB::$tiles = array(array('id' => 1, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 10, 'scenario_id' => 0,
    'label' => 'L', 'kind' => 'auto', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0));
$allowed3 = homeboard::allowedActions(true);
if (!isset($allowed3[21]) || isset($allowed3[22]) || isset($allowed3[23])) {
    fwrite(STDERR, "collision Canal-1: actions autorisées incorrectes: " . json_encode($allowed3) . "\n"); exit(6);
}
foreach (array(22, 23) as $forbidden) {
    $blocked = false;
    try { homeboard::exec($forbidden, null); } catch (homeboardException $e) { $blocked = true; }
    if (!$blocked) { fwrite(STDERR, "collision Canal-1: exec accepté pour " . $forbidden . "\n"); exit(7); }
}
$GLOBALS['hbSpy'] = array();
homeboardState::$execSpy = function ($_id, $_v) { $GLOBALS['hbSpy'][] = (int) $_id; };
homeboard::exec(21, null);
if ($GLOBALS['hbSpy'] !== array(21)) {
    fwrite(STDERR, "collision Canal-1: exec du bon canal refusé\n"); exit(8);
}
homeboardState::$execSpy = null;

DB::$tiles = array(array('id' => 2, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 20, 'scenario_id' => 0,
    'label' => 'L', 'kind' => 'auto', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0));
$allowed3b = homeboard::allowedActions(true);
if (!isset($allowed3b[22]) || isset($allowed3b[21]) || isset($allowed3b[23])) {
    fwrite(STDERR, "collision Canal-1 (second canal): actions incorrectes: " . json_encode($allowed3b) . "\n"); exit(9);
}
$blocked = false;
try { homeboard::exec(21, null); } catch (homeboardException $e) { $blocked = true; }
if (!$blocked) { fwrite(STDERR, "collision Canal-1: exec croisé accepté\n"); exit(10); }

/* Cinq configurations multicanal reproduites par la contre-revue : une
   action commune, une action de volet, d'allumage, de mode ou une bascule
   d'un autre canal ne doit jamais être exposée sur le canal A, ni par
   caps() ni par allowedActions() ni par exec(). */
homeboardState::$execSpy = function ($_id, $_v) {};
$multiCases = array(
    array('', '', 'Off', '', 'switch', 'off', 'binary'),
    array('FLAP_STATE', 'SHUTTER_STATE', 'Monter B', 'FLAP_UP', 'shutter', 'up'),
    array('ENERGY_STATE', 'LIGHT_STATE', 'Allumer B', 'LIGHT_ON', 'switch', 'on'),
    array('THERMOSTAT_STATE_NAME', 'THERMOSTAT_STATE_NAME', 'Eco B', 'THERMOSTAT_SET_MODE', 'thermostat', 'modes'),
    array('LIGHT_STATE', 'LIGHT_STATE', 'Off', '', 'light', 'off'),
);
$ci = 0;
foreach ($multiCases as $case) {
    $ci++;
    $devM = new fakeDevice(array());
    $subM = isset($case[6]) ? $case[6] : 'numeric';
    $ma = new cmd(10, 'Canal A', $case[0], 'info', $devM, $subM);
    $mb = new cmd(20, 'Canal B', $case[1], 'info', $devM, $subM);
    $mx = new cmd(30, $case[2], $case[3], 'action', $devM, 'other');
    $devM->cmds = array($ma, $mb, $mx);
    cmd::$all = array(10 => $ma, 20 => $mb, 30 => $mx);
    eqLogic::$board = new boardEq();
    homeboardState::$boardRef = '1';
    DB::$tiles = array(array('id' => 1, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 10, 'scenario_id' => 0,
        'label' => 'L', 'kind' => 'auto', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0));
    $kind = homeboard::kindFromGeneric($ma->getGeneric_type(), $ma->getSubType());
    $capsM = homeboard::caps($ma, $kind);
    $field = $case[5];
    if ($field === 'modes') {
        if (!empty($capsM['modes'])) {
            fwrite(STDERR, "multicanal $ci: mode d'un autre canal proposé: " . json_encode($capsM) . "\n"); exit(40 + $ci);
        }
    } elseif (!empty($capsM[$field])) {
        fwrite(STDERR, "multicanal $ci: capacité $field d'un autre canal exposée: " . json_encode($capsM) . "\n"); exit(40 + $ci);
    }
    $allowedM = homeboard::allowedActions(true);
    if (isset($allowedM[30])) {
        fwrite(STDERR, "multicanal $ci: action d'un autre canal autorisée côté serveur\n"); exit(45 + $ci);
    }
    $blocked = false;
    try { homeboard::exec(30, null); } catch (homeboardException $e) { $blocked = true; }
    if (!$blocked) {
        fwrite(STDERR, "multicanal $ci: exec d'une action d'un autre canal accepté\n"); exit(50 + $ci);
    }
    /* Le mode de B reste proposé à B (corrélation explicite, pas suppression
       globale des modes). */
    if ($case[0] === 'THERMOSTAT_STATE_NAME') {
        $capsB = homeboard::caps($mb, 'thermostat');
        if (count($capsB['modes']) !== 1 || (int) $capsB['modes'][0]['id'] !== 30) {
            fwrite(STDERR, "multicanal $ci: mode du canal B perdu: " . json_encode($capsB) . "\n"); exit(55 + $ci);
        }
    }
    /* Deux états accentués homonymes : la bascule n'appartient à aucun. */
    if ($case[0] === 'LIGHT_STATE') {
        $capsB = homeboard::caps($mb, 'light');
        if (!empty($capsB['toggle'])) {
            fwrite(STDERR, "multicanal $ci: bascule ambiguë attribuée au canal B\n"); exit(60 + $ci);
        }
    }
}
homeboardState::$execSpy = null;

/* Non-régression : thermostat Jeedom réel, monocanal, portant à la fois
   THERMOSTAT_STATE, THERMOSTAT_STATE_NAME et THERMOSTAT_TEMPERATURE comme
   pilote de tuile. Ces commandes sont les compléments d'un seul canal :
   consigne et modes doivent rester exposés. */
$devT = new fakeDevice(array());
$tTemp = new cmd(10, 'Température', 'THERMOSTAT_TEMPERATURE', 'info', $devT, 'numeric');
$tSt = new cmd(11, 'Etat binaire', 'THERMOSTAT_STATE', 'info', $devT, 'binary');
$tSn = new cmd(12, 'Etat', 'THERMOSTAT_STATE_NAME', 'info', $devT, 'string');
$tSp = new cmd(13, 'Consigne', 'THERMOSTAT_SETPOINT', 'info', $devT, 'numeric');
$tSet = new cmd(14, 'Changer consigne', 'THERMOSTAT_SET_SETPOINT', 'action', $devT, 'slider');
$tMode = new cmd(15, 'Eco', 'THERMOSTAT_SET_MODE', 'action', $devT, 'other');
$devT->cmds = array($tTemp, $tSt, $tSn, $tSp, $tSet, $tMode);
cmd::$all = array(10 => $tTemp, 11 => $tSt, 12 => $tSn, 13 => $tSp, 14 => $tSet, 15 => $tMode);
eqLogic::$board = new boardEq();
homeboardState::$boardRef = '1';
DB::$tiles = array(array('id' => 1, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 10, 'scenario_id' => 0,
    'label' => 'T', 'kind' => 'thermostat', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0));
$capsT = homeboard::caps($tTemp, 'thermostat');
if ((int) $capsT['state'] !== 12 || (int) $capsT['temp'] !== 10 || (int) $capsT['setpoint'] !== 13
    || (int) $capsT['setSetpoint'] !== 14 || count($capsT['modes']) !== 1 || (int) $capsT['modes'][0]['id'] !== 15) {
    fwrite(STDERR, "thermostat monocanal: capacités perdues: " . json_encode($capsT) . "\n"); exit(70);
}
$allowedT = homeboard::allowedActions(true);
if (!isset($allowedT[14]) || !isset($allowedT[15])) {
    fwrite(STDERR, "thermostat monocanal: actions refusées: " . json_encode($allowedT) . "\n"); exit(71);
}

/* Normalisation : « Étage » et « Etage » sont le même canal ; la bascule
   « étage » est ambiguë et refusée. « Canal-1 » reste distinct de
   « Canal 1 ». */
$di = 0;
foreach (array(
    array('Étage', 'Etage', 'étage', false),
    array('Canal-1', 'Canal 1', 'Canal-1', true),
) as $case) {
    $di++;
    $devN = new fakeDevice(array());
    $na = new cmd(10, $case[0], 'LIGHT_STATE', 'info', $devN);
    $nb = new cmd(20, $case[1], 'LIGHT_STATE', 'info', $devN);
    $nx = new cmd(30, $case[2], 'LIGHT_TOGGLE', 'action', $devN, 'other');
    $devN->cmds = array($na, $nb, $nx);
    cmd::$all = array(10 => $na, 20 => $nb, 30 => $nx);
    eqLogic::$board = new boardEq();
    homeboardState::$boardRef = '1';
    DB::$tiles = array(array('id' => 1, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 10, 'scenario_id' => 0,
        'label' => 'L', 'kind' => 'auto', 'icon' => '', 'size' => 'normal', 'isFavorite' => 0, 'pos' => 0));
    $ta = homeboard::caps($na, 'light');
    $tb = homeboard::caps($nb, 'light');
    $allowedN = homeboard::allowedActions(true);
    if ($case[3] === false) {
        if (!empty($ta['toggle']) || !empty($tb['toggle']) || isset($allowedN[30])) {
            fwrite(STDERR, "normalisation accents: bascule ambiguë acceptée: " . json_encode(array($ta, $tb, $allowedN), JSON_UNESCAPED_UNICODE) . "\n"); exit(70 + $di);
        }
    } elseif (empty($ta['toggle']) || (int) $ta['toggle'] !== 30) {
        fwrite(STDERR, "normalisation séparateurs: mauvais canal\n"); exit(75 + $di);
    }
}
echo "P1.3 allowed OK\n";
"""


# ---------------------------------------------------------------------------
# P2 — import : relecture des doublons sous verrou par tableau
# ---------------------------------------------------------------------------
IMPORT_CORE = r"""<?php
class config {
    static $vals = array();
    static function byKey($k, $p = null, $d = null) { return array_key_exists($k, self::$vals) ? self::$vals[$k] : $d; }
    static function save($k, $v, $p = null) { self::$vals[$k] = $v; }
}
class log { static function add($_p, $_l, $_m) {} }
class DB {
    const FETCH_TYPE_ALL = 1;
    const FETCH_TYPE_ROW = 3;
    static $tiles = array();
    static $rooms = array(1 => array('id' => 1, 'name' => 'Salon', 'icon' => 'home', 'pos' => 0, 'isVisible' => 1));
    static $nextTileId = 100;
    static $lastInsertId = 0;
    static $injectOnLock = false;
    static $events = array();
    static $snapshot = null;
    static $pdo = null;
    static function getConnection() { if (!self::$pdo) { self::$pdo = new FakePdo(); } return self::$pdo; }
    static function getLastInsertId() { return self::$lastInsertId; }
    static function Prepare($sql, $args, $mode = self::FETCH_TYPE_ALL) {
        $sql = preg_replace('/\s+/', ' ', trim($sql));
        if (strpos($sql, 'SELECT COUNT(*) AS n FROM information_schema.tables') === 0) { return array('n' => 0); }
        if (strpos($sql, 'SELECT v FROM homeboard_state') === 0) { return array(); }
        if (strpos($sql, 'INSERT INTO homeboard_state') === 0) { return 1; }
        if (strpos($sql, 'SELECT id FROM eqLogic WHERE id = ? FOR UPDATE') === 0) {
            self::$events[] = 'lock';
            if (self::$injectOnLock) {
                self::$injectOnLock = false;
                $id = ++self::$nextTileId;
                self::$tiles[$id] = array('id' => $id, 'eq_id' => 1, 'room_id' => 1, 'cmd_id' => 7,
                    'scenario_id' => 0, 'label' => 'Concurrent', 'kind' => 'sensor', 'icon' => '',
                    'size' => 'normal', 'isFavorite' => 0, 'pos' => 0);
                self::$events[] = 'injected:7';
            }
            return array('id' => (int) $args[0]);
        }
        if (strpos($sql, 'SELECT * FROM homeboard_room') === 0) {
            return array_values(self::$rooms);
        }
        if (strpos($sql, 'SELECT cmd_id FROM homeboard_tile WHERE eq_id = ? FOR UPDATE') === 0) {
            $out = array();
            foreach (self::$tiles as $t) {
                if ((int) $t['eq_id'] === (int) $args[0]) { $out[] = array('cmd_id' => (int) $t['cmd_id']); }
            }
            self::$events[] = 'read_existing';
            return $out;
        }
        if (strpos($sql, 'SELECT id FROM homeboard_room WHERE id = ?') === 0) {
            return isset(self::$rooms[(int) $args[0]]) ? array('id' => (int) $args[0]) : array();
        }
        if (strpos($sql, 'INSERT INTO homeboard_tile') === 0) {
            $id = ++self::$nextTileId;
            self::$tiles[$id] = array('id' => $id, 'eq_id' => (int) $args[0], 'room_id' => (int) $args[1],
                'cmd_id' => (int) $args[2], 'scenario_id' => (int) $args[3], 'label' => (string) $args[4],
                'kind' => (string) $args[5], 'icon' => (string) $args[6], 'size' => (string) $args[7],
                'isFavorite' => (int) $args[8], 'pos' => (int) $args[9]);
            self::$lastInsertId = $id;
            self::$events[] = 'insert:' . (int) $args[2];
            return 1;
        }
        throw new Exception('SQL inattendu : ' . $sql);
    }
}
class FakePdo {
    public $tx = false;
    function beginTransaction() { DB::$snapshot = array('tiles' => DB::$tiles); $this->tx = true; DB::$events[] = 'begin'; }
    function commit() { $this->tx = false; DB::$snapshot = null; DB::$events[] = 'commit'; }
    function rollBack() { if (DB::$snapshot !== null) { DB::$tiles = DB::$snapshot['tiles']; } $this->tx = false; DB::$snapshot = null; DB::$events[] = 'rollback'; }
    function inTransaction() { return $this->tx; }
    function exec($sql) { return 1; }
    function errorInfo() { return array('HY000', 1, 'simulation'); }
}
class eqLogic {
    static $board = null;
    static function byType($t) { return self::$board ? array(self::$board) : array(); }
    static function byId($id) { return (self::$board && (int) self::$board->id === (int) $id) ? self::$board : null; }
}
class boardEq extends eqLogic {
    public $id = 1, $name = 'Tableau', $conf = array('slug' => 't', 'wallMode' => 0, 'wallDelay' => 2, 'wallOled' => 0, 'wallWidgets' => '[]');
    function getId() { return $this->id; }
    function getName() { return $this->name; }
    function getEqType_name() { return 'homeboard'; }
    function getConfiguration($k = null) { return $this->conf; }
    function getObject_id() { return 0; }
    function getIsEnable() { return 1; }
    function getIsVisible() { return 1; }
    function hasRight($r) { return true; }
}
class cmd {
    public $id, $name, $gt, $type, $sub, $eq;
    static $all = array();
    static function byId($id) { return isset(self::$all[(int) $id]) ? self::$all[(int) $id] : null; }
    function getId() { return $this->id; }
    function getName() { return $this->name; }
    function getGeneric_type() { return $this->gt; }
    function getType() { return $this->type; }
    function getSubType() { return $this->sub; }
    function getEqLogic() { return $this->eq; }
    function getIsHistorized() { return 0; }
    function getUnite() { return ''; }
    function getConfiguration($k, $d = '') { return $d; }
}
class fakeDevice {
    function getCmd() { return array(); }
    function hasRight($r) { return true; }
}
class scenario {}
"""

IMPORT_SCRIPT = r"""<?php
require 'plugins/homeboard/core/class/homeboard.class.php';
eqLogic::$board = new boardEq();
homeboardState::$boardRef = '1';
$c7 = new cmd(); $c7->id = 7; $c7->name = 'Mesure 7'; $c7->gt = 'POWER'; $c7->type = 'info'; $c7->sub = 'numeric'; $c7->eq = eqLogic::$board;
$c8 = new cmd(); $c8->id = 8; $c8->name = 'Mesure 8'; $c8->gt = 'POWER'; $c8->type = 'info'; $c8->sub = 'numeric'; $c8->eq = eqLogic::$board;
cmd::$all = array(7 => $c7, 8 => $c8);

/* Un import concurrent a déjà inséré la commande 7 pendant l'attente du
   verrou : la relecture sous verrou doit la voir et l'ignorer. */
DB::$injectOnLock = true;
$r = homeboard::importTiles(json_encode(array(array('cmd_id' => 7, 'label' => 'M7', 'room' => 'Salon', 'room_id' => 1))));
$count7 = 0;
foreach (DB::$tiles as $t) { if ((int) $t['cmd_id'] === 7) { $count7++; } }
if ((int) $r['created'] !== 0 || (int) $r['skipped'] !== 1 || $count7 !== 1) {
    fwrite(STDERR, "import concurrent: doublon créé ou verrou ignoré (" . json_encode($r) . ", n7=$count7)\n"); exit(1);
}
if (!in_array('lock', DB::$events, true) || !in_array('injected:7', DB::$events, true)
    || in_array('insert:7', DB::$events, true)) {
    fwrite(STDERR, "import concurrent: verrou absent ou insertion prématurée (" . json_encode(DB::$events) . ")\n"); exit(2);
}
if (array_search('lock', DB::$events, true) > array_search('injected:7', DB::$events, true)
    || array_search('injected:7', DB::$events, true) > array_search('read_existing', DB::$events, true)) {
    fwrite(STDERR, "import concurrent: doublons relus avant le verrou (" . json_encode(DB::$events) . ")\n"); exit(3);
}

/* La proposition de départ a été préparée avant l'import concurrent. */
$before = DB::$tiles;
try {
    homeboard::importTiles(json_encode(array(array('cmd_id' => 8, 'label' => 'M8', 'room' => 'Salon', 'room_id' => 1))), true);
    fwrite(STDERR, "assistant : tableau déjà rempli accepté\n"); exit(6);
} catch (homeboardException $e) {
    if (strpos($e->getMessage(), 'déjà configuré') === false || DB::$tiles !== $before) { throw $e; }
}

/* Import suivant : la commande 8 est créée normalement. */
DB::$injectOnLock = false;
$r2 = homeboard::importTiles(json_encode(array(array('cmd_id' => 8, 'label' => 'M8', 'room' => 'Salon', 'room_id' => 1))));
if ((int) $r2['created'] !== 1 || (int) $r2['skipped'] !== 0) {
    fwrite(STDERR, "import nominal incorrect: " . json_encode($r2) . "\n"); exit(4);
}
/* Rejeu du même import : ignoré. */
$r3 = homeboard::importTiles(json_encode(array(array('cmd_id' => 8, 'label' => 'M8', 'room' => 'Salon', 'room_id' => 1))));
if ((int) $r3['created'] !== 0 || (int) $r3['skipped'] !== 1) {
    fwrite(STDERR, "import rejoué non ignoré: " . json_encode($r3) . "\n"); exit(5);
}
DB::$tiles = array();
$first = homeboard::importTiles(json_encode(array(array('cmd_id' => 8, 'label' => 'M8', 'room' => 'Salon', 'room_id' => 1))), true);
if ($first['created'] !== 1 || count(DB::$tiles) !== 1) { exit(7); }
echo "P2 import OK\n";
"""


def main():
    print('Backend — tests isolés')
    for label, core, script in (
        ('P1.3 caps multicanaux', CAPS_CORE, CAPS_SCRIPT),
        ('P1.3 actions autorisées', ALLOWED_CORE, ALLOWED_SCRIPT),
        ('P2.4 sauvegarde groupée', BULK_CORE, BULK_SCRIPT),
        ('P2.5 rapprochement de pièce', SCAN_CORE, SCAN_SCRIPT),
        ('P1.4 migration (doubles)', MIGRATION_CORE, MIGRATION_SCRIPT),
        ('P2 import sérialisé', IMPORT_CORE, IMPORT_SCRIPT),
    ):
        try:
            run(core, script)
            print('  ok   %s' % label)
        except AssertionError as exc:
            print('  FAIL %s — %s' % (label, exc))
            raise SystemExit(1)
    print('Tous les tests backend sont passés.')


if __name__ == '__main__':
    main()
