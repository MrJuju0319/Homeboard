// Réponses de scans dans le désordre, sans Jeedom ni réseau.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const src = require('node:fs').readFileSync('desktop/js/homeboard.admin.js', 'utf8');
function section(start, end) {
    const i = src.indexOf(start), j = src.indexOf(end, i);
    assert.ok(i >= 0 && j > i);
    return src.slice(i, j);
}
test('scan ignoré dès changement de tableau, même avant le retour adminData', async () => {
    const pending = [], rendered = [];
    const btn = {addEventListener(_, fn) { this.tap = fn; }};
    const ctx = {HB:{eqId:1}, pickedEl:null, SCAN:[], scanGen:0, importGen:0, loadSeq:0, alive:true,
        document:{getElementById:id=>id==='hb-scan'?btn:{style:{}}},
        call:()=>new Promise(resolve=>pending.push(resolve)), ko:assert.fail,
        listen:(t,type,fn)=>{ if(t) t.addEventListener(type,fn); },
        renderScan:()=>rendered.push(ctx.SCAN[0].cmd_id), renderTiles:()=>{},
        initWallWidgets:()=>{}, loadTiles:()=>{}};
    vm.runInNewContext(section('var scanBtn =', 'var filterRoom =') +
        section('function applyEqId(', '\n\t}') + '\n}', ctx);
    btn.tap(); ctx.applyEqId(2);
    pending.shift()([{cmd_id:7}]);
    await new Promise(setImmediate);
    assert.deepEqual(rendered, []);
    assert.equal(btn.disabled,false);
    btn.tap(); ctx.applyEqId(1); btn.tap();
    pending.pop()([{cmd_id:9}]); pending.pop()([{cmd_id:8}]);
    await new Promise(setImmediate);
    assert.deepEqual(rendered,[9]);
    assert.equal(btn.disabled,false);
});

function element(id) {
    const listeners = {};
    const classSet = new Set();
    return {
        id, style: {}, value: '', checked: false, textContent: '', innerHTML: '',
        disabled: false, options: [],
        classList: {
            add(c) { classSet.add(c); },
            remove(c) { classSet.delete(c); },
            contains(c) { return classSet.has(c); }
        },
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        removeEventListener(type, fn) {
            const a = listeners[type]; if (!a) return;
            const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1);
        },
        dispatch(type, ev) { (listeners[type] || []).slice().forEach(fn => fn(ev)); },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        setAttribute() {},
        getAttribute() { return null; },
        closest() { return null; }
    };
}

function makeEnv() {
    const byId = new Map();
    const cfgEl = element('hb-admin-cfg');
    byId.set('hb-admin-cfg', cfgEl);
    const tilesBody = element('tiles-body');
    const scenesBody = element('scenes-body');
    const scanBody = element('scan-body');
    const getEl = id => {
        if (!byId.has(id)) byId.set(id, element(id));
        return byId.get(id);
    };
    const root = element('root');
    const docListeners = {};
    const document = {
        getElementById: getEl,
        querySelector(sel) {
            if (sel === '.hb-admin') return root;
            if (sel === '#hb-tiles tbody') return tilesBody;
            if (sel === '#hb-scenes tbody') return scenesBody;
            if (sel === '#hb-scan-table tbody') return scanBody;
            return null;
        },
        querySelectorAll() { return []; },
        addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
        removeEventListener(type, fn) {
            const a = docListeners[type]; if (!a) return;
            const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1);
        },
        dispatch(type, ev) { (docListeners[type] || []).slice().forEach(fn => fn(ev)); }
    };
    const calls = [], alerts = [], scanResolvers = [], importResolvers = [];
    const response = result => ({ json: () => Promise.resolve({ state: 'ok', result }) });
    function fetch(url, opts) {
        const params = new URLSearchParams(opts.body);
        const action = params.get('action');
        calls.push({ action, b: params.get('b'), params: Object.fromEntries(params) });
        if (action === 'adminData') return Promise.resolve(response({ tiles: [], rooms: [], board: null }));
        if (action === 'scenarios' || action === 'searchCmd') return Promise.resolve(response([]));
        if (action === 'scan') return new Promise(resolve => scanResolvers.push(r => resolve(response(r))));
        if (action === 'import') return new Promise(resolve => importResolvers.push(r => resolve(response(r))));
        if (action === 'saveTiles') return Promise.resolve(response({ updated: 0, rejected: 0 }));
        return Promise.resolve(response({}));
    }
    const window = {};
    const ctx = vm.createContext({
        window, document, fetch, URLSearchParams, setTimeout, clearTimeout,
        jeedomUtils: { showAlert(a) { alerts.push(a); } }, console
    });
    function load(overrides) {
        cfgEl.textContent = JSON.stringify(Object.assign({
            icons: [], rooms: [], eqId: 0, wallWidgets: '[]', nbBoards: 2, pwaBase: '/pwa/'
        }, overrides));
        vm.runInContext(src, ctx);
    }
    function fire(type, ev) {
        root.dispatch(type, ev);
        document.dispatch(type, ev);
    }
    return {
        load, fire, calls, alerts, window, root, document, getEl,
        scanResolvers, importResolvers, tilesBody, scenesBody, scanBody
    };
}

async function flush() {
    for (let i = 0; i < 4; i++) await new Promise(setImmediate);
}

test('réinitialisation admin : une seule instance écrit et l’ancienne est invalidée', async () => {
    const env = makeEnv();
    env.load({ eqId: 1 });
    await flush();
    env.load({ eqId: 2 });
    await flush();
    const sceneBtn = element('scene-add');
    const tr = { getAttribute: a => a === 'data-scenario' ? '77' : null };
    sceneBtn.closest = sel => sel === '.hb-scene-add' ? sceneBtn : sel === 'tr[data-scenario]' ? tr : null;
    env.getEl('hb-scene-room').value = '4';
    env.fire('click', { target: sceneBtn });
    await flush();
    const saves = env.calls.filter(c => c.action === 'saveTile');
    assert.equal(saves.length, 1);
    assert.equal(saves[0].b, '2');
});

test('réinitialisation admin : la réponse tardive de l’ancienne instance est ignorée', async () => {
    const env = makeEnv();
    env.load({ eqId: 1 });
    await flush();
    env.getEl('hb-scan').dispatch('click', {});
    assert.equal(env.scanResolvers.length, 1);
    env.load({ eqId: 2 });
    await flush();
    env.scanBody.innerHTML = 'nouveau tableau';
    env.scanResolvers.shift()([{
        cmd_id: 9, cmd_name: 'Ancien', eq_id: 1, eq_name: 'E', room: 'Salon', object: 'Salon', room_id: 1
    }]);
    await flush();
    assert.equal(env.scanBody.innerHTML, 'nouveau tableau');
    assert.notEqual(env.getEl('hb-scan-wrap').style.display, '');
});

test('import : une réponse tardive n’efface pas le scan du nouveau tableau', async () => {
    const env = makeEnv();
    const row = (cmd, name) => ({
        cmd_id: cmd, cmd_name: name, eq_id: 1, eq_name: 'E', room: 'Salon', object: 'Salon',
        room_id: 1, label: name, kind: 'auto'
    });
    env.load({ eqId: 1 });
    await flush();
    env.getEl('hb-scan').dispatch('click', {});
    env.scanResolvers.shift()([row(11, 'Ancien')]);
    await flush();
    const wrap = env.getEl('hb-scan-wrap');
    assert.equal(wrap.style.display, '');
    env.getEl('hb-do-import').dispatch('click', {});
    assert.equal(env.importResolvers.length, 1);
    env.window.printEqLogic({ id: 2 });
    await flush();
    env.getEl('hb-scan').dispatch('click', {});
    env.scanResolvers.shift()([row(22, 'Nouveau')]);
    await flush();
    assert.equal(wrap.style.display, '');
    const adminBefore = env.calls.filter(c => c.action === 'adminData').length;
    const alertsBefore = env.alerts.length;
    env.importResolvers.shift()({ created: 1, skipped: 0 });
    await flush();
    assert.equal(wrap.style.display, '');
    assert.equal(env.calls.filter(c => c.action === 'adminData').length, adminBefore);
    assert.equal(env.alerts.length, alertsBefore);
});
