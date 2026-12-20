// Node 20+, réseau et CacheStorage simulés : aucune requête réelle.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const origin = 'https://test.invalid';
const base = '/plugins/homeboard/pwa/';
const resource = '/core/php/getResource.php?file=plugins/homeboard/desktop/';
const css = resource + 'css/homeboard.css&v=1';
const js = resource + 'js/homeboard.js&v=1';
function fixture() {
    const handlers = {}, data = new Map();
    const cache = {
        match: async r => data.get(r.url)?.clone(),
        keys: async () => Array.from(data.keys(), u => new Request(u)),
        put: async (r, v) => data.set(r.url, v),
        delete: async r => data.delete(r.url)
    };
    const env = {URL, Request, Response, self:{location:new URL(origin+base+'sw.js'),
        addEventListener:(name, fn) => { handlers[name]=fn; },skipWaiting:async()=>{}},
        caches:{open:async()=>cache},fetch:async()=>{throw Error('offline');}};
    vm.runInNewContext(fs.readFileSync('pwa/sw.js','utf8'), env);
    async function get(path, type, failCache=false) {
        let pending;
        const tasks=[];
        if (failCache) env.caches.open=async()=>{throw Error('storage');};
        env.fetch=async()=>{
            if (!type) throw Error('offline');
            return new Response('fixture',{headers:{'Content-Type':type}});
        };
        handlers.fetch({request:new Request(origin+path),respondWith:v=>{pending=v;},waitUntil:v=>tasks.push(v)});
        const response=await pending;
        await Promise.all(tasks);
        return response;
    }
    return {get,data};
}
test('aucun HTML personnalisé en cache, repli neutre hors ligne',async()=>{
    const {get,data}=fixture();
    const path=base+'index.php?b=test';
    assert.equal(await (await get(path,'text/html')).text(),'fixture');
    assert.equal(data.size,0);
    const fallback=await get(path);
    assert.equal(fallback.status,503);
    assert.match(await fallback.text(),/Hors ligne/);
});
test('ne conserve que les ressources attendues, une version par fichier',async()=>{
    const {get,data}=fixture();
    await get(css,'text/css'); await get(js,'text/javascript');
    await get(css+'2','text/css');
    assert.deepEqual([...data.keys()],[origin+js,origin+css+'2']);
    await get(js+'2','text/html');
    assert.equal(data.size,2);
    for (const path of [base+'manifest.php',base+'other.png',js+'&file=other.js','/plugins/homeboard/core/ajax/homeboard.ajax.php']) {
        assert.equal(await get(path,'image/png'),undefined);
    }
});
test('si le stockage est indisponible le réseau suffit',async()=>{
    assert.equal(await (await fixture().get(js,'application/javascript',true)).text(),'fixture');
});
// Coquille et manifeste PWA exécutés par PHP sur un cœur simulé : on vérifie
// la référence de tableau transmise et le refus de réattribution, sans Jeedom.
const MOCK_CORE = `<?php
class homeboardException extends Exception {}
function include_file($a, $b, $c) {}
function isConnect() { return getenv('HB_AUTH') !== '0'; }
class config {
  public static function byKey($k, $p, $d = '') {
    $n = getenv('HB_NAME');
    return ($n === false || $n === '') ? $d : $n;
  }
}
class homeboard {
  public static function board($ref) {
    if (getenv('HB_MODE') === 'refuse') {
      throw new homeboardException('403 Tableau de bord changé pour cette référence : ' . $ref);
    }
    $boards = array(
      array('id' => 100, 'slug' => '101'),
      array('id' => 101, 'slug' => 'autre'),
      array('id' => 200, 'slug' => '42'),
    );
    $ref = (string) $ref;
    if (preg_match('/^[0-9]+$/', $ref) && (int) $ref > 0) {
      foreach ($boards as $b) {
        if ((int) $b['id'] === (int) $ref) { return $b; }
      }
    }
    foreach ($boards as $b) {
      if ((string) $b['slug'] === $ref) { return $b; }
    }
    return null;
  }
}
register_shutdown_function(function () {
  $c = http_response_code();
  fwrite(STDERR, "\\nHB_STATUS=" . ($c === false ? '0' : (string) $c));
});
$_GET = array();
$hbB = getenv('HB_B');
if ($hbB !== false && $hbB !== '') { $_GET['b'] = $hbB; }
`;
function runShell(script, env) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeboard-pwa-'));
    try {
        const root = path.join(dir, 'plugins/homeboard/pwa');
        fs.mkdirSync(root, {recursive: true});
        fs.mkdirSync(path.join(dir, 'core/php'), {recursive: true});
        fs.copyFileSync(path.join('pwa', script), path.join(root, script));
        fs.writeFileSync(path.join(dir, 'core/php/core.inc.php'), MOCK_CORE);
        const r = spawnSync('php', [path.join(root, script)], {
            env: Object.assign({}, process.env, {HB_AUTH: '1', HB_NAME: 'Maison'}, env || {}),
            encoding: 'utf8'
        });
        const status = Number((r.stderr.match(/HB_STATUS=(\d+)/) || [])[1] || 0);
        return {code: r.status, out: r.stdout, err: r.stderr, http: status,
            clean: !/Stack trace|Uncaught|homeboardException|Fatal error/i.test(r.stdout + r.stderr)};
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
}
test('PWA : la coquille et le manifeste transmettent l identifiant résolu', () => {
    const shell = runShell('index.php', {HB_B: '100'});
    assert.equal(shell.code, 0, shell.err);
    assert.match(shell.out, /data-board="100"/);
    assert.match(shell.out, /href="\.\/manifest\.php\?b=100"/);
    assert.doesNotMatch(shell.out, /data-board="101"|manifest\.php\?b=101/);
    // Ancien slug numérique sans collision d'identifiant : résolu en slug,
    // puis transmis sous forme d'identifiant stable.
    const legacy = runShell('index.php', {HB_B: '42'});
    assert.equal(legacy.code, 0, legacy.err);
    assert.match(legacy.out, /data-board="200"/);
    const man = runShell('manifest.php', {HB_B: '100'});
    assert.equal(man.code, 0, man.err);
    let parsed = JSON.parse(man.out);
    assert.equal(parsed.start_url, './index.php?b=100');
    assert.equal(parsed.id, './index.php?b=100');
    parsed = JSON.parse(runShell('manifest.php', {HB_B: '42'}).out);
    assert.equal(parsed.start_url, './index.php?b=200');
    assert.equal(parsed.id, './index.php?b=200');
});
test('PWA : un refus de réattribution donne une réponse neutre sans trace', () => {
    const shell = runShell('index.php', {HB_B: '100', HB_MODE: 'refuse'});
    assert.equal(shell.code, 0, shell.err);
    assert.equal(shell.http, 403);
    assert.equal(shell.clean, true, shell.out + shell.err);
    assert.match(shell.out, /plus disponible/);
    assert.doesNotMatch(shell.out, /data-board="101"|homeboard\.js|homeboard\.ajax/);
    const man = runShell('manifest.php', {HB_B: '100', HB_MODE: 'refuse'});
    assert.equal(man.code, 0, man.err);
    assert.equal(man.clean, true, man.out + man.err);
    assert.equal(man.http, 200);
    const parsed = JSON.parse(man.out);
    assert.equal(parsed.start_url, './index.php');
    assert.equal(parsed.id, './index.php');
});
