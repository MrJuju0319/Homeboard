"""Recette tactile hors ligne du premier tableau, sans serveur ni Jeedom.

Le vrai fragment desktop/php/homeboard.php est rendu par PHP avec des
substituts Jeedom, puis la vraie administration JavaScript est chargée sur
un DOM statique. Tous les fetch sont simulés : aucune requête réseau, aucune
commande physique et aucun exec().
"""
from pathlib import Path
from shutil import which
import json
import re
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / 'desktop/php/homeboard.php'
ADMIN_JS = (ROOT / 'desktop/js/homeboard.admin.js').read_text()
ADMIN_CSS = (ROOT / 'desktop/css/homeboard.css').read_text()
VIEWPORTS = [(393, 852), (768, 1024), (1536, 960)]

# Rendu du fragment réel avec le strict nécessaire de l'API Jeedom. Les
# méthodes inconnues retombent sur une liste vide : le test reste rouge sur
# le contrat DOM/JS, pas sur un détail interne de stub.
PHP_HARNESS = r'''<?php
error_reporting(E_ALL & ~E_DEPRECATED);
ini_set('display_errors', '0');
$_SERVER['HTTP_HOST'] = 'local.test';
$_SERVER['HTTPS'] = 'off';

class config { static function byKey($k, $p, $d) { return $d; } }
class log { static function add($p, $l, $m) {} }
function init($k, $d = '') {
    if ($k === 'id') { return '1'; }
    if ($k === 'board' || $k === 'b') { return ''; }
    return $d;
}
function isConnect($p = null) { return true; }
function sendVarToJS($k, $v) {}
function include_file($a, $b, $c = null, $d = null) {}
class plugin {
    static function byId($id) {
        return new class { function getId() { return 'homeboard'; } };
    }
}
class homeboard {
    const PLUGIN_ID = 'homeboard';
    static function useBoard($ref) {}
    static function rooms($visible = true) {
        return array(
            array('id' => 1, 'name' => 'Salon', 'icon' => 'home'),
            array('id' => 2, 'name' => 'Cuisine', 'icon' => 'home'),
            array('id' => 3, 'name' => 'Chambre', 'icon' => 'home'),
        );
    }
    static function iconList() { return array('home', 'lightbulb', 'thermometer', 'sensor', 'plug'); }
    static function legacyMigrationDiagnostic() { return array('pending' => false, 'unknown' => false); }
    static function tiles($id) { return array(); }
    static function __callStatic($name, $args) { return array(); }
}
class jeeObject {
    static function all() {
        return array(new class {
            function getId() { return 1; }
            function getName() { return 'Salon'; }
        });
    }
}
class eqLogic {
    static function board() {
        return new class {
            function getId() { return 1; }
            function getName() { return 'Mon tableau'; }
            function getEqType_name() { return 'homeboard'; }
            function getIsEnable() { return true; }
            function getObject_id() { return 0; }
            function getConfiguration() {
                return array('slug' => '', 'wallMode' => 0, 'wallDelay' => 2,
                    'wallOled' => 0, 'wallWidgets' => '[]');
            }
            function hasRight($r) { return true; }
        };
    }
    static function byType($type) { return array(self::board()); }
    static function byId($id) { return self::board(); }
}
class network { static function getNetworkAccess($t) { return 'http://local.test'; } }
class cmd { static function byId($id) { return null; } }
class scenario {}
class history {}

ob_start();
include __PAGE__;
echo ob_get_clean();
'''

# Style de base minimal de la page hôte (Bootstrap/Jeedom absent hors ligne).
# Les couleurs et tailles tactiles propres au plugin restent dans homeboard.css.
BASE_CSS = r'''
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 100%; max-width: 100%; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  font-size: 14px; line-height: 1.42857143; color: #333; background: #fff; }
.tab-pane { display: none; }
.tab-pane.active { display: block; }
/* Bootstrap 3 (chargé par Jeedom) neutralise la largeur minimale intrinsèque
   des fieldset ; sans elle, un tableau large ferait déborder la page hôte. */
fieldset { min-width: 0; padding: 0; margin: 0; border: 0; }
.row { display: block; width: 100%; }
.row::after { content: ""; display: table; clear: both; }
[class*="col-"] { float: left; width: 100%; padding: 0 15px; }
@media (min-width: 768px) {
  .col-sm-3 { width: 25%; }
  .col-sm-4 { width: 33.333333%; }
  .col-sm-5 { width: 41.666667%; }
  .col-sm-6 { width: 50%; }
  .col-sm-8 { width: 66.666667%; }
}
.form-group { margin-bottom: 15px; }
.form-control { display: block; width: 100%; height: 34px; padding: 6px 12px;
  font-size: 14px; line-height: 1.42857143; color: #555; background: #fff;
  border: 1px solid #ccc; border-radius: 4px; }
.input-sm { height: 30px; padding: 5px 10px; font-size: 12px; line-height: 1.5; }
.btn { display: inline-block; margin-bottom: 0; font-weight: 400; text-align: center;
  white-space: nowrap; vertical-align: middle; touch-action: manipulation; cursor: pointer;
  background-image: none; border: 1px solid transparent; padding: 6px 12px;
  font-size: 14px; line-height: 1.42857143; border-radius: 4px; user-select: none; }
.btn-primary { color: #fff; background-color: #337ab7; border-color: #2e6da4; }
.btn-success { color: #fff; background-color: #5cb85c; border-color: #4cae4c; }
.btn-default { color: #333; background-color: #fff; border-color: #ccc; }
.btn-xs { padding: 1px 5px; font-size: 12px; line-height: 1.5; border-radius: 3px; }
.btn-sm { padding: 5px 10px; font-size: 12px; line-height: 1.5; border-radius: 3px; }
.btn.disabled { pointer-events: none; opacity: .65; }
.help-block { display: block; margin-top: 5px; margin-bottom: 10px; color: #737373; }
label { display: inline-block; max-width: 100%; margin-bottom: 5px; font-weight: 700; }
.checkbox-inline { display: inline-block; padding-left: 20px; margin-bottom: 0;
  vertical-align: middle; font-weight: 400; cursor: pointer; }
.checkbox-inline input { position: absolute; margin-left: -20px; margin-top: 4px; }
.table { width: 100%; max-width: 100%; border-collapse: collapse; }
.table > thead > tr > th, .table > tbody > tr > td {
  padding: 8px; vertical-align: top; border-top: 1px solid #ddd; }
.text-right { text-align: right; }
.text-center { text-align: center; }
.text-muted { color: #777; }
'''

STUB_JS = r'''(opts) => {
  window.__calls = [];
  window.__confirm = [];
  window.__tabClicks = [];
  window.__alerts = [];
  window.__states = {prefilled: !!opts.prefilled, imported: false};
  window.jeedomUtils = {showAlert: function (a) { window.__alerts.push(a); }};
  window.confirm = function (msg) { window.__confirm.push(String(msg)); return true; };
  window.alert = function (msg) { window.__alerts.push({message: String(msg)}); };
  window.bootbox = {
    confirm: function (a, b) {
      window.__confirm.push(typeof a === 'string' ? a : ((a && a.message) || 'confirmation'));
      var cb = (typeof b === 'function') ? b : ((a && typeof a.callback === 'function') ? a.callback : null);
      if (cb) { setTimeout(function () { cb(true); }, 0); }
      return {modal: function () { return {on: function () {}}; }};
    },
    alert: function (a) { window.__alerts.push(a); }
  };

  /* Le core Jeedom affiche le formulaire d'équipement après sélection de la
     carte : ici le tableau 1 est déjà ouvert. */
  Array.prototype.forEach.call(document.querySelectorAll('.col-xs-12.eqLogic'),
    function (el) { el.style.display = 'block'; });

  /* Bootstrap n'est pas chargé : le clic sur l'onglet Import bascule les
     classes comme le ferait Jeedom, tout en restant observable. */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[data-toggle="tab"]') : null;
    if (!a) { return; }
    e.preventDefault();
    window.__tabClicks.push(a.getAttribute('href'));
    Array.prototype.forEach.call(document.querySelectorAll('.nav-tabs li.active'), function (li) {
      li.classList.remove('active');
    });
    var li = a.closest('li');
    if (li) { li.classList.add('active'); }
    Array.prototype.forEach.call(document.querySelectorAll('.tab-pane'), function (p) {
      p.classList.remove('active');
    });
    var pane = document.querySelector(a.getAttribute('href'));
    if (pane) { pane.classList.add('active'); }
  }, true);

  function json(result, state) {
    return Promise.resolve(new Response(JSON.stringify({state: state || 'ok', result: result}),
      {status: 200, headers: {'Content-Type': 'application/json'}}));
  }
  function tiles() {
    return [
      {id: 1, room_id: 1, eq_name: 'Lampe salon', cmd_name: 'Etat lampe',
        generic_type: 'LIGHT_STATE', state: '0', unite: '', label: 'Lampe', kind: 'light',
        icon: 'lightbulb', size: 'normal', isFavorite: 0, pos: 0},
      {id: 2, room_id: 2, eq_name: 'Sonde cuisine', cmd_name: 'Temperature',
        generic_type: 'TEMPERATURE', state: '21', unite: '°C', label: 'Temperature',
        kind: 'sensor', icon: 'sensor', size: 'normal', isFavorite: 0, pos: 0}
    ];
  }

  window.fetch = function (url, options) {
    var body = (options && options.body) ? String(options.body) : '';
    var params = new URLSearchParams(body);
    var action = params.get('action');
    var record = {action: action, b: params.get('b')};
    params.forEach(function (v, k) { record[k] = v; });
    window.__calls.push(record);

    if (action === 'saveRoom' || action === 'deleteRoom') {
      var rooms = [{id:1,name:'Salon'}, {id:2,name:'Cuisine'}];
      if (action === 'saveRoom') rooms.push(Object.assign({}, record, {id:3}));
      return json({rooms:rooms,id:3});
    }
    if (action === 'adminData') {
      var hasTiles = window.__states.prefilled || window.__states.imported;
      return json({
        tiles: hasTiles ? tiles() : [],
        rooms: [{id: 1, name: 'Salon'}, {id: 2, name: 'Cuisine'}],
        board: {id: 1, slug: '', name: 'Mon tableau'}
      });
    }
    if (action === 'scenarios') { return json([]); }
    if (action === 'scan') {
      return json([
        {eq_id: 10, eq_name: 'Lampe salon', cmd_id: 31, cmd_name: 'Etat lampe',
          object: 'Salon', room: 'Salon', room_id: 1, gt: 'LIGHT_STATE', unit: '',
          icon: 'lightbulb', historized: 0, already: false, kind: 'light', label: 'Lampe',
          favorite: 0},
        {eq_id: 11, eq_name: 'Prise cafe', cmd_id: 32, cmd_name: 'Puissance',
          object: 'Salon', room: 'Salon', room_id: 1, gt: 'ENERGY_STATE', unit: 'W',
          icon: 'plug', historized: 1, already: false, kind: 'switch', label: 'Prise',
          favorite: 0},
        {eq_id: 12, eq_name: 'Sonde cuisine', cmd_id: 33, cmd_name: 'Temperature',
          object: 'Cuisine', room: 'Cuisine', room_id: 2, gt: 'TEMPERATURE', unit: '°C',
          icon: 'sensor', historized: 1, already: false, kind: 'sensor', label: 'Temperature',
          favorite: 0}
      ]);
    }
    if (action === 'import') {
      window.__states.imported = true;
      return json({created: 2, skipped: 0});
    }
    if (action === 'exec' || action === 'runScenario') {
      return json('commande interdite', 'error');
    }
    return json(null);
  };
}'''


def render_php_fragment():
    with tempfile.TemporaryDirectory() as tmp:
        script = Path(tmp) / 'fixture.php'
        script.write_text(PHP_HARNESS.replace('__PAGE__', json.dumps(str(PAGE))))
        proc = subprocess.run(['php', str(script)], cwd=str(ROOT), text=True,
                              capture_output=True, timeout=30)
        if proc.returncode != 0:
            raise AssertionError('rendu du fragment PHP impossible:\n' + proc.stderr)
        html = proc.stdout
        if 'hb-admin' not in html or 'id="hb-admin-cfg"' not in html:
            raise AssertionError('fragment homeboard.php incomplet:\n' + html[:500])
        return html


def build_html(admin_html):
    return ('<!doctype html><html lang="fr"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            '<style>' + BASE_CSS + '</style><style>' + ADMIN_CSS + '</style></head>'
            '<body>' + admin_html + '</body></html>')


def assert_touch_target(page, selector, label):
    loc = page.locator(selector)
    assert loc.count() == 1, (label, 'absent ou multiple', selector)
    assert loc.is_visible(), (label, 'invisible', selector)
    box = loc.bounding_box()
    assert box and box['width'] >= 44 and box['height'] >= 44, (label, 'cible < 44 px', box)


def assert_no_overflow(page, stage, width):
    dims = page.evaluate('''() => ({
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      view: window.innerWidth
    })''')
    assert max(dims['doc'], dims['body']) <= dims['view'] + 1, (stage, width, dims)


def check_start_flow(browser, width, height, admin_html):
    page = browser.new_page(viewport={'width': width, 'height': height},
                            has_touch=True, offline=True)
    errors, requests = [], []

    def block(route):
        url = route.request.url
        if url.startswith('http://') or url.startswith('https://'):
            requests.append(url)
            route.abort()
        else:
            route.continue_()

    page.route('**/*', block)
    page.on('pageerror', lambda e: errors.append(str(e)))
    try:
        page.set_content(build_html(admin_html))
        page.evaluate(STUB_JS, {'prefilled': False})
        page.add_script_tag(content=ADMIN_JS)
        page.wait_for_function(
            "window.__calls.filter(c => c.action === 'adminData').length >= 1"
            " && window.__calls.some(c => c.action === 'scenarios')", timeout=3000)
        page.wait_for_timeout(80)

        assert page.locator('#hb-start').count() == 1, 'fieldset #hb-start absent'
        assert page.locator('#hb-start').is_visible(), 'fieldset #hb-start masqué sur tableau vide'
        assert_no_overflow(page, 'vide', width)
        assert page.evaluate("window.__calls.filter(c => c.action === 'scan').length") == 0, \
            'analyse lancée avant le bouton de départ'

        btn = page.locator('#hb-start-btn')
        assert btn.count() == 1, '#hb-start-btn absent'
        label = ' '.join(btn.inner_text().split())
        assert 'Préparer mon tableau' in label, (width, label)
        assert_touch_target(page, '#hb-start-btn', 'départ')

        page.locator('#hb-start-btn').click()
        page.wait_for_function(
            "window.__calls.filter(c => c.action === 'scan').length >= 1", timeout=3000)
        page.wait_for_function('''() => {
          var el = document.querySelector('#hb-start-summary');
          return !!el && /Salon/.test(el.textContent) && /Lampe/.test(el.textContent);
        }''', timeout=3000)
        page.wait_for_timeout(150)

        assert page.evaluate("window.__calls.filter(c => c.action === 'scan').length") == 1, \
            'analyse non unique'
        assert '#hb-import-tab' in page.evaluate('window.__tabClicks'), \
            'le bouton de départ ne clique pas l’onglet Import'
        assert page.evaluate("document.querySelector('#hb-import-tab').classList.contains('active')"), \
            'onglet Import inactif'
        summary = page.locator('#hb-start-summary').inner_text()
        assert 'Salon' in summary and 'Lampe' in summary, (width, summary)
        assert 'Prise' not in summary, ('ENERGY_STATE switch proposé', width, summary)
        assert 'Cuisine' in summary, ('résumé non regroupé par pièce', width, summary)
        assert_no_overflow(page, 'analyse', width)

        details = page.locator('#hb-start-details')
        assert details.count() == 1, '#hb-start-details absent'
        assert details.evaluate("el => el.tagName === 'DETAILS' && !el.open"), \
            'details #hb-start-details doit être un <details> fermé'
        assert page.locator('.hb-scan-x:visible').count() == 0, \
            'éditeur visible avant ouverture du détail'
        page.locator('#hb-start-details summary').first.click()
        page.wait_for_function("document.querySelector('#hb-start-details').open === true")
        page.wait_for_selector('.hb-scan-x:visible', timeout=3000)
        assert_no_overflow(page, 'détail ouvert', width)

        assert_touch_target(page, '#hb-do-import', 'import')
        admin_before = page.evaluate(
            "window.__calls.filter(c => c.action === 'adminData').length")
        assert page.evaluate("window.__calls.filter(c => c.action === 'import').length") == 0, \
            'import déclenché avant la confirmation'
        page.locator('#hb-do-import').click()
        page.wait_for_function(
            "window.__calls.filter(c => c.action === 'import').length === 1", timeout=3000)
        page.wait_for_function(
            "window.__calls.filter(c => c.action === 'adminData').length > " + str(admin_before),
            timeout=3000)
        page.wait_for_timeout(150)

        assert page.evaluate("window.__calls.filter(c => c.action === 'import').length") == 1, \
            'import non unique'
        # Le clic sur Importer est la confirmation ; si une boîte de dialogue
        # est utilisée, elle ne doit s'ouvrir qu'une fois.
        assert len(page.evaluate('window.__confirm')) <= 1, 'confirmation multiple'
        page.wait_for_selector('#hb-start', state='hidden', timeout=3000)
        assert not page.locator('#hb-start').is_visible(), \
            'fieldset #hb-start encore visible sur tableau non vide'
        page.wait_for_selector('#hb-start-open', state='visible', timeout=3000)
        assert page.locator('#hb-tiles tbody tr[data-id]').count() >= 2, \
            'relecture du tableau non rendue'
        href = page.locator('#hb-start-open').get_attribute('href') or ''
        assert re.search(r'[?&]b=1(?:&|$)', href), ('lien PWA sans b=1', href)
        assert_no_overflow(page, 'importé', width)

        actions = page.evaluate('window.__calls.map(c => c.action)')
        assert 'exec' not in actions and 'runScenario' not in actions, actions
        assert not requests, requests
        assert not errors, errors
        assert not page.evaluate("window.__alerts.some(a => a && a.level === 'danger')"), \
            page.evaluate('window.__alerts')
    finally:
        page.close()


def check_prefilled(browser, width, height, admin_html):
    page = browser.new_page(viewport={'width': width, 'height': height},
                            has_touch=True, offline=True)
    errors = []

    def block(route):
        url = route.request.url
        if url.startswith('http://') or url.startswith('https://'):
            route.abort()
        else:
            route.continue_()

    page.route('**/*', block)
    page.on('pageerror', lambda e: errors.append(str(e)))
    try:
        page.set_content(build_html(admin_html))
        page.evaluate(STUB_JS, {'prefilled': True})
        page.add_script_tag(content=ADMIN_JS)
        page.wait_for_function(
            "window.__calls.filter(c => c.action === 'adminData').length >= 1"
            " && window.__calls.some(c => c.action === 'scenarios')", timeout=3000)
        page.wait_for_selector('#hb-tiles tbody tr[data-id]', state='attached', timeout=3000)
        assert page.locator('#hb-tiles tbody tr[data-id]').count() == 2
        assert not page.locator('#hb-start').is_visible(), \
            'fieldset #hb-start visible sur tableau déjà rempli'
        assert page.evaluate("window.__calls.filter(c => c.action === 'scan').length") == 0
        page.locator('a[href="#hb-rooms-tab"]').click(timeout=1500)
        assert_touch_target(page, '#hb-add-room', 'ajout')
        page.click('#hb-add-room')
        page.fill('#hb-room-name', 'Bureau & jeux')
        assert_no_overflow(page, 'pièces', width)
        assert_touch_target(page, '#hb-save-room', 'enregistrement')
        page.eval_on_selector('#hb-save-room', '(b)=>{b.click(); b.click()}')
        assert page.evaluate("window.__calls.filter(c=>c.action==='saveRoom').length") == 1
        for sel in ['#hb-tile-room', '#hb-scene-room', '.hb-t-room']:
            assert page.locator(sel+' option[value="3"]').first.text_content(timeout=1500) == 'Bureau & jeux'
        page.click('#hb-rooms [data-edit="3"]')
        page.fill('#hb-room-name', 'Atelier')
        page.click('#hb-save-room')
        page.wait_for_function("document.querySelector('#hb-tile-room option[value=\"3\"]').textContent === 'Atelier'", timeout=1500)
        page.once('dialog', lambda d: d.accept())
        page.click('#hb-rooms [data-delete="3"]')
        page.locator('#hb-tile-room option[value="3"]').wait_for(state='detached', timeout=1500)
        assert not errors, errors
    finally:
        page.close()


def main():
    admin_html = render_php_fragment()
    executable = which('chromium') or which('chromium-browser') or which('google-chrome')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable) if executable \
            else pw.chromium.launch()
        try:
            for width, height in VIEWPORTS:
                check_start_flow(browser, width, height, admin_html)
                print(width, height, 'premier tableau hors ligne OK')
                check_prefilled(browser, width, height, admin_html)
                print(width, height, 'tableau rempli et pièces OK')
        finally:
            browser.close()


if __name__ == '__main__':
    main()
