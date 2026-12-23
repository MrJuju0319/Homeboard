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
        resetRooms:()=>{}, initWallWidgets:()=>{}, loadTiles:()=>{}};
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
    let adminTiles = [];
    let tileRows = [];
    const document = {
        getElementById: getEl,
        querySelector(sel) {
            if (sel === '.hb-admin') return root;
            if (sel === '#hb-tiles tbody') return tilesBody;
            if (sel === '#hb-scenes tbody') return scenesBody;
            if (sel === '#hb-scan-table tbody') return scanBody;
            return null;
        },
        querySelectorAll(sel) {
            if (sel === '#hb-tiles tbody tr[data-id]') return tileRows;
            return [];
        },
        addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
        removeEventListener(type, fn) {
            const a = docListeners[type]; if (!a) return;
            const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1);
        },
        dispatch(type, ev) { (docListeners[type] || []).slice().forEach(fn => fn(ev)); }
    };
    const calls = [], alerts = [], scanResolvers = [], importResolvers = [];
    const saveTileResolvers = [], saveTilesResolvers = [], adminDataResolvers = [], held = new Set();
    const response = result => ({ json: () => Promise.resolve(result && result.__error ? {state: 'error', result: result.__error} : {state: 'ok', result}) });
    function fetch(url, opts) {
        const params = new URLSearchParams(opts.body);
        const action = params.get('action');
        calls.push({ action, b: params.get('b'), params: Object.fromEntries(params) });
        if (action === 'adminData') {
            if (held.has('adminData')) {
                return new Promise(resolve => adminDataResolvers.push(r => resolve(response(r))));
            }
            return Promise.resolve(response({ tiles: adminTiles, rooms: [], board: null }));
        }
        if (action === 'scenarios' || action === 'searchCmd') return Promise.resolve(response([]));
        if (action === 'scan') return new Promise(resolve => scanResolvers.push(r => resolve(response(r))));
        if (action === 'import') return new Promise(resolve => importResolvers.push(r => resolve(response(r))));
        if (action === 'saveTile' && held.has('saveTile')) {
            return new Promise(resolve => saveTileResolvers.push(r => resolve(response(r))));
        }
        if (action === 'saveTiles') {
            if (held.has('saveTiles')) {
                return new Promise(resolve => saveTilesResolvers.push(r => resolve(response(r))));
            }
            return Promise.resolve(response({ updated: 0, rejected: 0 }));
        }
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
        scanResolvers, importResolvers, saveTileResolvers, saveTilesResolvers, adminDataResolvers,
        tilesBody, scenesBody, scanBody,
        hold(action) { held.add(action); },
        release(action) { held.delete(action); },
        setTiles(tiles) { adminTiles = tiles; },
        setTileRows(rows) { tileRows = rows; }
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

test('import lancé pendant un scan en vol : le retour du scan n’est pas effacé', async () => {
    const env = makeEnv();
    const row = (cmd, name) => ({
        cmd_id: cmd, cmd_name: name, eq_id: 1, eq_name: 'E', room: 'Salon', object: 'Salon',
        room_id: 1, label: name, kind: 'auto'
    });
    env.load({ eqId: 1 });
    await flush();
    env.getEl('hb-filter-room').value = '*';
    /* Modèle du scan précédent, encore affiché. */
    env.getEl('hb-scan').dispatch('click', {});
    env.scanResolvers.shift()([row(11, 'Ancien')]);
    await flush();
    /* Nouveau scan en vol : l'ancien modèle ne doit plus être importable. */
    env.getEl('hb-scan').dispatch('click', {});
    env.getEl('hb-do-import').dispatch('click', {});
    const imports = env.importResolvers.length;
    assert.equal(imports, 0);
    /* Retour du scan en vol, puis d'un éventuel import concurrent. */
    env.scanResolvers.shift()([row(22, 'Nouveau')]);
    await flush();
    if (imports) { env.importResolvers.shift()({ created: 1, skipped: 0 }); await flush(); }
    const wrap = env.getEl('hb-scan-wrap');
    assert.equal(wrap.style.display, '');
    assert.match(env.scanBody.innerHTML, /Nouveau/);
    assert.equal(env.getEl('hb-do-import').disabled, false);
});

function pickResult(env, id, label, type) {
    const item = {
        getAttribute(a) {
            if (a === 'data-id') return String(id);
            if (a === 'data-type') return type || 'info';
            if (a === 'data-kind') return 'auto';
            return null;
        },
        textContent: label
    };
    env.getEl('hb-cmd-results').dispatch('click', {
        target: { closest: sel => sel === '.hb-search-item[data-id]' ? item : null }
    });
}

test('sauvegarde tardive de la tuile A n’efface pas la sélection et le libellé saisis sur B', async () => {
    const env = makeEnv();
    env.load({ eqId: 1 });
    await flush();
    env.hold('saveTile');
    pickResult(env, 11, 'Commande A');
    env.getEl('hb-tile-label').value = 'Libellé A';
    env.getEl('hb-add-tile').dispatch('click', {});
    assert.equal(env.saveTileResolvers.length, 1);
    /* Passage au tableau B et saisie en cours. */
    env.window.printEqLogic({ id: 2 });
    await flush();
    pickResult(env, 22, 'Commande B');
    env.getEl('hb-tile-label').value = 'Libellé B';
    const pickedEl = env.getEl('hb-cmd-picked');
    const pickedHtml = pickedEl.innerHTML;
    const adminBefore = env.calls.filter(c => c.action === 'adminData' && c.b === '2').length;
    const alertsBefore = env.alerts.length;
    env.saveTileResolvers.shift()({});
    await flush();
    assert.equal(env.getEl('hb-tile-label').value, 'Libellé B');
    assert.equal(pickedEl.innerHTML, pickedHtml);
    assert.match(pickedEl.innerHTML, /Commande B/);
    assert.equal(env.calls.filter(c => c.action === 'adminData' && c.b === '2').length, adminBefore);
    assert.equal(env.alerts.length, alertsBefore);
});

test('sauvegarde tardive de la tuile A n’efface pas la sélection et le libellé saisis sur le même tableau', async () => {
    const env = makeEnv();
    env.load({ eqId: 1 });
    await flush();
    env.hold('saveTile');
    pickResult(env, 11, 'Commande A');
    env.getEl('hb-tile-label').value = 'Libellé A';
    env.getEl('hb-add-tile').dispatch('click', {});
    assert.equal(env.saveTileResolvers.length, 1);
    /* Même tableau : l'utilisateur sélectionne une autre commande et saisit
       un nouveau libellé pendant que la sauvegarde précédente est en vol. */
    pickResult(env, 22, 'Commande B');
    env.getEl('hb-tile-label').value = 'Libellé B';
    env.fire('input', { target: env.getEl('hb-tile-label') });
    const pickedEl = env.getEl('hb-cmd-picked');
    const pickedHtml = pickedEl.innerHTML;
    const adminBefore = env.calls.filter(c => c.action === 'adminData' && c.b === '1').length;
    env.saveTileResolvers.shift()({});
    await flush();
    assert.equal(env.getEl('hb-tile-label').value, 'Libellé B');
    assert.equal(pickedEl.innerHTML, pickedHtml);
    assert.match(pickedEl.innerHTML, /Commande B/);
    assert.equal(env.calls.filter(c => c.action === 'adminData' && c.b === '1').length, adminBefore);
});

test('sauvegarde tardive des tuiles n’efface pas une saisie concurrente sur le même tableau', async () => {
    const env = makeEnv();
    env.hold('saveTiles');
    env.setTiles([{
        id: 5, room_id: 0, label: 'Ancien', kind: 'auto', icon: '', size: 'normal',
        isFavorite: 0, pos: 0, eq_name: 'E', cmd_name: 'C', generic_type: '', state: '', unite: ''
    }]);
    const fields = {
        '.hb-t-room': { value: '0' },
        '.hb-t-label': { value: 'Saisie A' },
        '.hb-t-kind': { value: 'auto' },
        '.hb-t-icon': { value: '' },
        '.hb-t-size': { value: 'normal' },
        '.hb-t-fav': { checked: false },
        '.hb-t-pos': { value: '0' }
    };
    const tr = {
        getAttribute: a => a === 'data-id' ? '5' : null,
        querySelector: sel => fields[sel] || null
    };
    env.setTileRows([tr]);
    env.load({ eqId: 1 });
    await flush();
    env.getEl('hb-save-tiles').dispatch('click', {});
    assert.equal(env.saveTilesResolvers.length, 1);
    /* Même tableau : nouvelle valeur saisie pendant la sauvegarde. */
    fields['.hb-t-label'].value = 'Saisie B';
    env.fire('change', {
        target: {
            classList: { contains: c => c === 'hb-t-label' },
            closest: sel => sel === 'tr[data-id]' ? tr : (sel === 'tr' ? tr : null)
        }
    });
    const bodyBefore = env.tilesBody.innerHTML;
    const adminBefore = env.calls.filter(c => c.action === 'adminData' && c.b === '1').length;
    env.saveTilesResolvers.shift()({ updated: 1, rejected: 0 });
    await flush();
    assert.equal(fields['.hb-t-label'].value, 'Saisie B');
    assert.equal(env.tilesBody.innerHTML, bodyBefore);
    assert.equal(env.calls.filter(c => c.action === 'adminData' && c.b === '1').length, adminBefore);
});

test('sauvegarde tardive des tuiles A ne recharge pas ni n’efface les saisies de B', async () => {
    const env = makeEnv();
    env.hold('saveTiles');
    env.setTiles([{
        id: 5, room_id: 0, label: 'Ancien', kind: 'auto', icon: '', size: 'normal',
        isFavorite: 0, pos: 0, eq_name: 'E', cmd_name: 'C', generic_type: '', state: '', unite: ''
    }]);
    const fields = {
        '.hb-t-room': { value: '0' },
        '.hb-t-label': { value: 'Saisie A' },
        '.hb-t-kind': { value: 'auto' },
        '.hb-t-icon': { value: '' },
        '.hb-t-size': { value: 'normal' },
        '.hb-t-fav': { checked: false },
        '.hb-t-pos': { value: '0' }
    };
    env.setTileRows([{
        getAttribute: a => a === 'data-id' ? '5' : null,
        querySelector: sel => fields[sel] || null
    }]);
    env.load({ eqId: 1 });
    await flush();
    env.getEl('hb-save-tiles').dispatch('click', {});
    assert.equal(env.saveTilesResolvers.length, 1);
    env.window.printEqLogic({ id: 2 });
    await flush();
    fields['.hb-t-label'].value = 'Saisie B';
    const adminBefore = env.calls.filter(c => c.action === 'adminData' && c.b === '2').length;
    const alertsBefore = env.alerts.length;
    env.saveTilesResolvers.shift()({ updated: 1, rejected: 0 });
    await flush();
    assert.equal(fields['.hb-t-label'].value, 'Saisie B');
    assert.equal(env.calls.filter(c => c.action === 'adminData' && c.b === '2').length, adminBefore);
    assert.equal(env.alerts.length, alertsBefore);
});

/* Ligne de tuile factice : champs relus par saveTiles et cible des
   événements d'édition du tableau. */
function tileFixture(env) {
    const fields = {
        '.hb-t-room': { value: '0' },
        '.hb-t-label': { value: 'Ancien' },
        '.hb-t-kind': { value: 'auto' },
        '.hb-t-icon': { value: '' },
        '.hb-t-size': { value: 'normal' },
        '.hb-t-fav': { checked: false },
        '.hb-t-pos': { value: '0' }
    };
    const tr = {
        getAttribute: a => a === 'data-id' ? '5' : null,
        querySelector: sel => fields[sel] || null
    };
    env.setTiles([{
        id: 5, room_id: 0, label: 'Ancien', kind: 'auto', icon: '', size: 'normal',
        isFavorite: 0, pos: 0, eq_name: 'E', cmd_name: 'C', generic_type: '', state: '', unite: ''
    }]);
    env.setTileRows([tr]);
    return {fields, tr};
}

function editTileLabel(env, tr, value) {
    const target = {
        classList: { contains: c => c === 'hb-t-label' },
        closest: sel => sel === 'tr[data-id]' ? tr : null
    };
    env.fire('change', {target: Object.assign({value}, target)});
    env.fire('input', {target: Object.assign({value}, target)});
}

test('rechargement adminData : une saisie faite pendant la requête n’est pas écrasée', async () => {
    const env = makeEnv();
    const {fields, tr} = tileFixture(env);
    env.load({eqId: 1});
    await flush();
    env.hold('adminData');
    /* Rechargement en vol du même tableau (retour de sauvegarde, import…). */
    env.window.printEqLogic({id: 1});
    await flush();
    assert.equal(env.adminDataResolvers.length, 1);
    /* L'utilisateur modifie un libellé pendant que adminData répond. */
    fields['.hb-t-label'].value = 'Saisie en cours';
    editTileLabel(env, tr, 'Saisie en cours');
    const bodyBefore = env.tilesBody.innerHTML;
    env.adminDataResolvers.shift()({
        tiles: [{
            id: 5, room_id: 0, label: 'Serveur', kind: 'auto', icon: '', size: 'normal',
            isFavorite: 0, pos: 0, eq_name: 'E', cmd_name: 'C', generic_type: '', state: '', unite: ''
        }],
        rooms: [], board: null
    });
    await flush();
    assert.equal(fields['.hb-t-label'].value, 'Saisie en cours');
    assert.equal(env.tilesBody.innerHTML, bodyBefore);
});

test('sauvegarde avec saisie concurrente : revenir au libellé initial envoie la modification', async () => {
    const env = makeEnv();
    const {fields, tr} = tileFixture(env);
    env.hold('saveTiles');
    env.load({eqId: 1});
    await flush();
    fields['.hb-t-label'].value = 'Saisie A';
    editTileLabel(env, tr, 'Saisie A');
    env.getEl('hb-save-tiles').dispatch('click', {});
    assert.equal(env.saveTilesResolvers.length, 1);
    /* Nouvelle saisie sur le même tableau pendant l'envoi : pas de rechargement,
       le serveur enregistre pourtant « Saisie A ». */
    fields['.hb-t-label'].value = 'Saisie B';
    editTileLabel(env, tr, 'Saisie B');
    env.saveTilesResolvers.shift()({updated: 1, rejected: 0});
    await flush();
    assert.equal(fields['.hb-t-label'].value, 'Saisie B');
    /* L'utilisateur revient au libellé initialement affiché. */
    fields['.hb-t-label'].value = 'Ancien';
    editTileLabel(env, tr, 'Ancien');
    env.release('saveTiles');
    env.getEl('hb-save-tiles').dispatch('click', {});
    await flush();
    const saves = env.calls.filter(c => c.action === 'saveTiles');
    assert.equal(saves.length, 2);
    const rows = JSON.parse(saves[1].params.rows);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].label, 'Ancien');
    assert.ok(!env.alerts.some(a => /Aucune modification/.test(a.message || '')));
});

test('un adminData parti avant une sauvegarde ne rétablit pas l’ancienne référence', async () => {
    const env = makeEnv();
    const {fields, tr} = tileFixture(env);
    env.load({eqId: 1});
    await flush();
    env.hold('adminData');
    /* Rechargement en vol, antérieur à la sauvegarde. */
    env.window.printEqLogic({id: 1});
    await flush();
    assert.equal(env.adminDataResolvers.length, 1);
    env.hold('saveTiles');
    fields['.hb-t-label'].value = 'Saisie A';
    editTileLabel(env, tr, 'Saisie A');
    env.getEl('hb-save-tiles').dispatch('click', {});
    assert.equal(env.saveTilesResolvers.length, 1);
    /* Saisie concurrente : la sauvegarde ne relance pas de rechargement. */
    fields['.hb-t-label'].value = 'Saisie B';
    editTileLabel(env, tr, 'Saisie B');
    env.saveTilesResolvers.shift()({updated: 1, rejected: 0});
    await flush();
    /* La réponse antérieure arrive enfin, avec l'ancien libellé. */
    env.adminDataResolvers.shift()({
        tiles: [{
            id: 5, room_id: 0, label: 'Ancien', kind: 'auto', icon: '', size: 'normal',
            isFavorite: 0, pos: 0, eq_name: 'E', cmd_name: 'C', generic_type: '', state: '', unite: ''
        }], rooms: [], board: null
    });
    await flush();
    assert.equal(fields['.hb-t-label'].value, 'Saisie B');
    /* Retour au libellé initial : le serveur porte « Saisie A ». */
    fields['.hb-t-label'].value = 'Ancien';
    editTileLabel(env, tr, 'Ancien');
    env.release('saveTiles');
    env.getEl('hb-save-tiles').dispatch('click', {});
    await flush();
    const saves = env.calls.filter(c => c.action === 'saveTiles');
    assert.equal(saves.length, 2);
    assert.equal(JSON.parse(saves[1].params.rows)[0].label, 'Ancien');
});

test('sauvegarde sans saisie concurrente recharge toujours le même tableau', async () => {
    const env = makeEnv();
    env.load({ eqId: 1 });
    await flush();
    env.hold('saveTile');
    pickResult(env, 11, 'Commande A');
    env.getEl('hb-tile-label').value = 'Libellé A';
    env.getEl('hb-add-tile').dispatch('click', {});
    const adminBefore = env.calls.filter(c => c.action === 'adminData' && c.b === '1').length;
    env.saveTileResolvers.shift()({});
    await flush();
    assert.equal(env.getEl('hb-tile-label').value, '');
    assert.equal(env.getEl('hb-cmd-picked').innerHTML, '');
    assert.equal(env.calls.filter(c => c.action === 'adminData' && c.b === '1').length, adminBefore + 1);
});

/* ---------------- Mon premier tableau ---------------- */

test('départ : proposition prudente, tri stable et dédoublonnage', () => {
    const ctx = {};
    vm.runInNewContext(section('function starterIds(', 'var scanBtn ='), ctx);
    const base = {room: 'Salon', gt: 'LIGHT_STATE', kind: 'light', cmd_id: 1};
    const rows = [base, base, {...base, cmd_id: 2, already: true},
        {...base, cmd_id: 3, room: 'Autres'}, {...base, cmd_id: 4, gt: 'PRESENCE', kind: 'switch'},
        {...base, cmd_id: 5, gt: 'TEMPERATURE', kind: 'sensor'},
        {...base, cmd_id: 6, gt: 'ENERGY_STATE', kind: 'switch'},
        {...base, cmd_id: 7, gt: 'LIGHT_STATE', kind: 'switch'},
        {...base, cmd_id: 8, gt: 'FLAP_STATE', kind: 'shutter'},
        {...base, cmd_id: 9, gt: 'THERMOSTAT_TEMPERATURE', kind: 'thermostat'},
        {...base, cmd_id: 10, gt: 'HUMIDITY', kind: 'sensor'},
        {...base, cmd_id: 11, gt: 'OPENING', kind: 'switch'},
        {...base, cmd_id: 12, room: ' Autres '},
        {...base, cmd_id: 13, room: '', object: 'Cuisine'},
        {...base, cmd_id: 0}, {...base, cmd_id: -3}, {...base, cmd_id: 'x'},
        {...base, cmd_id: 12.5}, {...base, cmd_id: 18, kind: ''},
        {...base, cmd_id: 19, gt: 'light_state'}];
    assert.deepEqual([...ctx.starterIds(rows)], [0, 5, 8, 9, 10, 13, 19]);
    const many = Array.from({length: 501}, (_, i) => ({...base, cmd_id: i + 1}));
    const picked = ctx.starterIds(many);
    assert.equal(picked.size, 500);
    assert.equal(Math.min(...picked), 0);
    assert.equal(Math.max(...picked), 499);
});

test('départ : raccourci réservé au tableau enregistré vide', async () => {
    const e = makeEnv();
    e.load({eqId: 1});
    await flush();
    const box = e.getEl('hb-start');
    assert.equal(box.style.display, '');
    assert.equal(e.calls.some(x => x.action === 'scan'), false);
    e.hold('adminData');
    e.window.printEqLogic({id: 2});
    assert.equal(box.style.display, 'none');
    e.adminDataResolvers.shift()({tiles: [{id: 7, kind: 'sensor', label: 'Test'}], rooms: []});
    await flush();
    assert.equal(box.style.display, 'none');
    e.window.printEqLogic({id: 0});
    assert.equal(box.style.display, 'none');
    const php = require('node:fs').readFileSync('desktop/php/homeboard.php', 'utf8');
    assert.match(php, /<fieldset id="hb-start" style="display:none">/);
    assert.match(php, /id="hb-start-btn"[^>]*min-height:44px/);
    assert.match(php, /Préparer mon tableau/);
});

test('départ : un adminData tardif ne réactive pas le raccourci du nouveau tableau', async () => {
    const e = makeEnv();
    e.hold('adminData');
    e.load({eqId: 1});
    await flush();
    const box = e.getEl('hb-start');
    e.window.printEqLogic({id: 2});
    assert.equal(box.style.display, 'none');
    /* Réponse du tableau 1 arrivée après le passage au tableau 2. */
    e.adminDataResolvers.shift()({tiles: [], rooms: []});
    await flush();
    assert.equal(box.style.display, 'none');
    e.adminDataResolvers.shift()({tiles: [], rooms: []});
    await flush();
    assert.equal(box.style.display, '');
    assert.equal(e.calls.some(x => x.action === 'scan'), false);
});

function installImportTab(e) {
    const tab = element('tab');
    tab.click = () => { e.opened = true; };
    const query = e.document.querySelector.bind(e.document);
    e.document.querySelector = s => s === 'a[href="#hb-import-tab"]' ? tab : query(s);
    return tab;
}

async function startFixture() {
    const e = makeEnv();
    e.load({eqId: 1});
    await flush();
    installImportTab(e);
    e.getEl('hb-start-btn').dispatch('click', {});
    return e;
}

const startRows = [
    {cmd_id: 12, gt: 'LIGHT_STATE', kind: 'light', label: 'Lampe', room: 'Salon'},
    {cmd_id: 13, gt: 'ENERGY_STATE', kind: 'switch', label: 'Prise', room: 'Salon'}
];

test('départ : analyse seule puis import limité à la proposition', async () => {
    const e = await startFixture();
    assert.equal(e.opened, true);
    assert.equal(e.scanResolvers.length, 1);
    assert.equal(e.calls.filter(x => x.action === 'scan').length, 1);
    assert.equal(e.calls.some(x => ['import', 'exec', 'saveTile', 'saveTiles'].includes(x.action)), false);
    e.scanResolvers.shift()(startRows);
    await flush();
    assert.equal(e.calls.some(x => ['import', 'exec', 'saveTile', 'saveTiles'].includes(x.action)), false);
    e.getEl('hb-do-import').dispatch('click', {});
    const req = e.calls.find(x => x.action === 'import');
    assert.equal(req.params.starter, '1');
    assert.equal(req.b, '1');
    assert.deepEqual(JSON.parse(req.params.rows).map(r => r.cmd_id), [12]);
    e.importResolvers.shift()({created: 1, skipped: 0});
    await flush();
});

test('départ : un second clic sur le raccourci ne relance pas de scan', async () => {
    const e = await startFixture();
    e.getEl('hb-start-btn').dispatch('click', {});
    await flush();
    assert.equal(e.calls.filter(x => x.action === 'scan').length, 1);
    assert.equal(e.scanResolvers.length, 1);
    e.scanResolvers.shift()(startRows);
    await flush();
});

test('départ : un scan manuel préexistant n’est pas écrasé par le raccourci', async () => {
    const e = makeEnv();
    e.load({eqId: 1});
    await flush();
    e.getEl('hb-filter-room').value = '*';
    e.getEl('hb-scan').dispatch('click', {});
    e.scanResolvers.shift()(startRows);
    await flush();
    installImportTab(e);
    assert.match(e.getEl('hb-start-btn').textContent, /Reprendre la sélection manuelle/);
    e.getEl('hb-start-btn').dispatch('click', {});
    await flush();
    assert.equal(e.opened, true);
    assert.equal(e.calls.filter(x => x.action === 'scan').length, 1);
    assert.equal(e.getEl('hb-start-summary').textContent, '');
    e.getEl('hb-do-import').dispatch('click', {});
    const req = e.calls.find(x => x.action === 'import');
    assert.deepEqual(JSON.parse(req.params.rows).map(r => r.cmd_id), [12, 13]);
    e.importResolvers.shift()({created: 2, skipped: 0});
    await flush();
});

test('départ : le raccourci ne lance rien sur un tableau déjà rempli', async () => {
    const e = makeEnv();
    e.setTiles([{
        id: 5, room_id: 0, label: 'Déjà là', kind: 'light', icon: '', size: 'normal',
        isFavorite: 0, pos: 0, eq_name: 'E', cmd_name: 'C', generic_type: '', state: '', unite: ''
    }]);
    e.load({eqId: 1});
    await flush();
    assert.equal(e.getEl('hb-start').style.display, 'none');
    e.getEl('hb-start-btn').dispatch('click', {});
    await flush();
    assert.equal(e.calls.some(x => x.action === 'scan'), false);
    assert.equal(e.opened, undefined);
});

test('départ : résumé texte, détail replié et retour au scan manuel', async () => {
    const e = await startFixture();
    e.scanResolvers.shift()([{...startRows[0], label: '<b>Lampe</b>'}, startRows[1]]);
    await flush();
    const out = e.getEl('hb-start-summary');
    assert.match(out.textContent, /Salon : <b>Lampe<\/b>/);
    assert.doesNotMatch(out.textContent, /Prise/);
    assert.equal(out.innerHTML, '');
    assert.equal(e.getEl('hb-start-details').open, false);
    e.getEl('hb-scan').dispatch('click', {});
    e.scanResolvers.shift()(startRows);
    await flush();
    assert.equal(e.getEl('hb-start-details').open, true);
    assert.equal(out.textContent, '');
    assert.match(e.getEl('hb-scan-count').textContent, /^2 /);
});

test('départ : aucune suggestion explique la suite', async () => {
    const e = await startFixture();
    e.scanResolvers.shift()([]);
    await flush();
    assert.match(e.getEl('hb-start-summary').textContent, /Tuiles/);
    assert.equal(e.getEl('hb-start-details').open, true);
});

test('départ : résumé par pièce actualisé avec saisie, coche et filtre', async () => {
    const e = await startFixture();
    const rows = [...startRows,
        {cmd_id: 14, gt: 'FLAP_STATE', kind: 'shutter', label: 'Store', room: 'Cuisine'}];
    e.scanResolvers.shift()(rows);
    await flush();
    const out = e.getEl('hb-start-summary');
    const detail = e.getEl('hb-start-details');
    assert.match(out.textContent, /Salon : Lampe/);
    assert.match(out.textContent, /Cuisine : Store/);
    assert.match(out.textContent, /1 \{\{non sélectionnée/);
    assert.equal(detail.open, false);
    e.getEl('hb-hide-imported').dispatch('change', {});
    assert.equal(detail.open, true);
    const cb = {checked: true}, label = {value: 'Lampe'}, kind = {value: 'light'};
    const tr = {
        getAttribute: a => a === 'data-i' ? '0' : null,
        querySelector: s => s === '.hb-scan-x' ? cb : (s === '.hb-scan-label' ? label : (s === '.hb-scan-kind' ? kind : null))
    };
    label.value = 'Lampe 2';
    e.fire('input', {target: {classList: {contains: c => c === 'hb-scan-label'},
        closest: s => s === 'tr[data-i]' ? tr : null}});
    assert.match(out.textContent, /Salon : Lampe 2/);
    /* Décocher la lampe : le résumé et le compteur suivent le modèle. */
    cb.checked = false;
    e.fire('change', {target: {classList: {contains: c => c === 'hb-scan-x'},
        closest: s => s === 'tr[data-i]' ? tr : null}});
    assert.doesNotMatch(out.textContent, /Salon :/);
    assert.match(out.textContent, /Cuisine : Store/);
    assert.match(out.textContent, /2 \{\{non sélectionnée/);
    assert.match(e.getEl('hb-scan-count').textContent, /^1 /);
    cb.checked = true;
    e.fire('change', {target: {classList: {contains: c => c === 'hb-scan-x'},
        closest: s => s === 'tr[data-i]' ? tr : null}});
    assert.match(out.textContent, /Salon : Lampe 2/);
    /* Le filtre de pièce ouvre le détail mais n'efface pas la sélection
       des autres pièces : l'avertissement le rappelle. */
    e.getEl('hb-filter-room').value = 'Cuisine';
    e.getEl('hb-filter-room').dispatch('change', {});
    assert.equal(detail.open, true);
    assert.match(out.textContent, /Salon : Lampe 2/);
    assert.match(out.textContent, /même filtrées/);
    assert.match(e.getEl('hb-scan-count').textContent, /^2 /);
    e.getEl('hb-filter-room').value = '*';
    e.getEl('hb-filter-room').dispatch('change', {});
    /* Une commande exclue de la proposition reste accessible et cochable. */
    const cb2 = {checked: true}, label2 = {value: 'Prise'}, kind2 = {value: 'switch'};
    const tr2 = {
        getAttribute: a => a === 'data-i' ? '1' : null,
        querySelector: s => s === '.hb-scan-x' ? cb2 : (s === '.hb-scan-label' ? label2 : (s === '.hb-scan-kind' ? kind2 : null))
    };
    e.fire('change', {target: {classList: {contains: c => c === 'hb-scan-x'},
        closest: s => s === 'tr[data-i]' ? tr2 : null}});
    assert.match(out.textContent, /Salon : Lampe 2, Prise/);
    assert.match(out.textContent, /0 \{\{non sélectionnée/);
    assert.match(e.getEl('hb-scan-count').textContent, /^3 /);
});

test('départ : gabarit du résumé, du détail et du lien de confirmation', () => {
    const php = require('node:fs').readFileSync('desktop/php/homeboard.php', 'utf8');
    assert.match(php, /<p id="hb-start-summary" role="status"/);
    assert.match(php, /<details id="hb-start-details" open>/);
    assert.match(php, /<summary[^>]*min-height:44px[^>]*>\{\{Vérifier ou modifier les tuiles\}\}<\/summary>/);
    assert.match(php, /<div style="overflow-x:auto">/);
    assert.match(php, /id="hb-do-import"[^>]*min-height:44px|min-height:44px[^>]*id="hb-do-import"/);
    assert.match(php, /<a id="hb-start-open"[^>]*style="display:none;min-height:44px"[^>]*target="_blank"[^>]*rel="noopener"/);
    const wrap = php.indexOf('<div id="hb-scan-wrap"');
    const summary = php.indexOf('id="hb-start-summary"');
    const details = php.indexOf('id="hb-start-details"');
    const table = php.indexOf('id="hb-scan-table"');
    const close = php.indexOf('</details>', details);
    const count = php.indexOf('id="hb-scan-count"');
    const importBtn = php.indexOf('id="hb-do-import"');
    const startOpen = php.indexOf('id="hb-start-open"');
    assert.ok(startOpen >= 0 && startOpen < wrap);
    assert.ok(wrap < summary && summary < details);
    assert.ok(details < table && table < close);
    assert.ok(close < count && count < importBtn);
    assert.ok(close < importBtn);
});

test('départ : import unique et lien du tableau confirmé', async () => {
    const e = await startFixture();
    e.scanResolvers.shift()(startRows);
    await flush();
    const btn = e.getEl('hb-do-import');
    btn.dispatch('click', {});
    btn.dispatch('click', {});
    assert.equal(e.calls.filter(x => x.action === 'import').length, 1);
    assert.equal(e.importResolvers.length, 1);
    assert.equal(btn.disabled, true);
    e.hold('adminData');
    e.importResolvers.shift()({created: 1, skipped: 0});
    await flush();
    const link = e.getEl('hb-start-open');
    assert.equal(link.style.display, 'none');
    assert.equal(e.adminDataResolvers.length, 1);
    link.setAttribute = (k, v) => { link[k] = v; };
    e.adminDataResolvers.shift()({tiles: [{id: 12, kind: 'light'}], rooms: [], board: {id: 1, slug: 'salon'}});
    await flush();
    assert.equal(link.href, '/pwa/?b=1');
    assert.equal(link.style.display, '');
    assert.equal(e.getEl('hb-start').style.display, 'none');
    e.window.printEqLogic({id: 2});
    assert.equal(link.style.display, 'none');
    assert.equal(btn.disabled, false);
    e.adminDataResolvers.shift()({tiles: [], rooms: [], board: {id: 2}});
    await flush();
    assert.equal(link.style.display, 'none');
});

test('départ : import en erreur laisse réessayer sans perdre la sélection', async () => {
    const e = await startFixture();
    e.scanResolvers.shift()(startRows);
    await flush();
    e.hold('adminData');
    const btn = e.getEl('hb-do-import');
    btn.dispatch('click', {});
    assert.equal(btn.disabled, true);
    assert.equal(e.importResolvers.length, 1);
    e.importResolvers.shift()({__error: 'Refus import'});
    await flush();
    assert.match(e.alerts.at(-1).message, /Refus import/);
    assert.equal(btn.disabled, false);
    assert.match(e.getEl('hb-start-summary').textContent, /Salon : Lampe/);
    assert.match(e.getEl('hb-scan-count').textContent, /^1 /);
    assert.equal(e.calls.filter(x => x.action === 'import').length, 1);
    btn.dispatch('click', {});
    assert.equal(e.importResolvers.length, 1);
    assert.equal(e.calls.filter(x => x.action === 'import').length, 2);
    assert.equal(btn.disabled, true);
    e.importResolvers.shift()({created: 1, skipped: 0});
    await flush();
    const link = e.getEl('hb-start-open');
    link.setAttribute = (k, v) => { link[k] = v; };
    assert.equal(e.adminDataResolvers.length, 1);
    e.adminDataResolvers.shift()({tiles: [{id: 12, kind: 'light'}], rooms: [], board: {id: 1}});
    await flush();
    assert.equal(link.style.display, '');
    assert.equal(link.href, '/pwa/?b=1');
});

test('départ : plus de 500 tuiles cochées sont refusées avant envoi', async () => {
    const e = makeEnv();
    e.load({eqId: 1});
    await flush();
    e.getEl('hb-filter-room').value = '*';
    e.getEl('hb-scan').dispatch('click', {});
    const rows = Array.from({length: 501}, (_, i) => ({
        cmd_id: i + 1, cmd_name: 'C' + i, eq_id: 1, eq_name: 'E', room: 'Salon', object: 'Salon',
        room_id: 1, label: 'C' + i, kind: 'auto', gt: 'LIGHT_STATE'
    }));
    e.scanResolvers.shift()(rows);
    await flush();
    const btn = e.getEl('hb-do-import');
    btn.dispatch('click', {});
    assert.equal(e.importResolvers.length, 0);
    assert.match(e.alerts.at(-1).message, /500/);
    assert.equal(btn.disabled, false);
});

test('départ : lien seulement après relecture du même tableau non vide', async () => {
    const cases = [
        {name: 'tableau relu vide', readback: {tiles: [], rooms: [], board: {id: 1}}, created: 1},
        {name: 'autre tableau relu', readback: {tiles: [{id: 12}], rooms: [], board: {id: 2}}, created: 1},
        {name: 'tableau absent de la relecture', readback: {tiles: [{id: 12}], rooms: [], board: null}, created: 1},
        {name: 'aucune création', readback: {tiles: [{id: 12}], rooms: [], board: {id: 1}}, created: 0}
    ];
    for (const c of cases) {
        const e = await startFixture();
        e.scanResolvers.shift()(startRows);
        await flush();
        e.hold('adminData');
        e.getEl('hb-do-import').dispatch('click', {});
        e.importResolvers.shift()({created: c.created, skipped: c.created ? 0 : 1});
        await flush();
        const link = e.getEl('hb-start-open');
        link.setAttribute = (k, v) => { link[k] = v; };
        e.adminDataResolvers.shift()(c.readback);
        await flush();
        assert.equal(link.style.display, 'none', c.name);
        assert.equal(link.href, undefined, c.name);
    }
});

test('départ : changement de tableau détruit le contexte du départ', async () => {
    const e = await startFixture();
    e.scanResolvers.shift()(startRows);
    await flush();
    const btn = e.getEl('hb-do-import');
    btn.dispatch('click', {});
    assert.equal(e.importResolvers.length, 1);
    assert.equal(btn.disabled, true);
    e.hold('adminData');
    e.window.printEqLogic({id: 2});
    await flush();
    assert.equal(btn.disabled, false);
    assert.equal(e.getEl('hb-start').style.display, 'none');
    assert.notEqual(e.getEl('hb-scan-wrap').style.display, '');
    /* Réponse tardive de l'import du tableau 1 : ignorée. */
    e.importResolvers.shift()({created: 1, skipped: 0});
    await flush();
    assert.equal(e.getEl('hb-start-open').style.display, 'none');
    e.adminDataResolvers.shift()({tiles: [], rooms: [], board: {id: 2}});
    await flush();
    assert.equal(e.getEl('hb-start-open').style.display, 'none');
    assert.equal(e.getEl('hb-start').style.display, '');
    /* Le nouveau tableau repart sur son propre scan, sans l'ancienne sélection. */
    e.getEl('hb-start-btn').dispatch('click', {});
    assert.equal(e.scanResolvers.length, 1);
    e.scanResolvers.shift()([{cmd_id: 77, gt: 'LIGHT_STATE', kind: 'light', label: 'Nouveau', room: 'Bureau'}]);
    await flush();
    assert.match(e.getEl('hb-start-summary').textContent, /Bureau : Nouveau/);
    assert.doesNotMatch(e.getEl('hb-start-summary').textContent, /Salon/);
});

test('départ : un scan rapide tardif est ignoré après changement de tableau', async () => {
    const e = await startFixture();
    assert.equal(e.scanResolvers.length, 1);
    e.hold('adminData');
    e.window.printEqLogic({id: 2});
    await flush();
    e.scanResolvers.shift()(startRows);
    await flush();
    assert.equal(e.getEl('hb-start-summary').textContent, '');
    assert.notEqual(e.getEl('hb-scan-wrap').style.display, '');
    assert.equal(e.getEl('hb-start').style.display, 'none');
    e.adminDataResolvers.shift()({tiles: [], rooms: [], board: {id: 2}});
    await flush();
    assert.equal(e.getEl('hb-start-summary').textContent, '');
    assert.equal(e.getEl('hb-start').style.display, '');
});

test('départ : une relecture tardive ne montre pas le lien sur le nouveau tableau', async () => {
    const e = await startFixture();
    e.scanResolvers.shift()(startRows);
    await flush();
    e.hold('adminData');
    e.getEl('hb-do-import').dispatch('click', {});
    e.importResolvers.shift()({created: 1, skipped: 0});
    await flush();
    /* Relecture du tableau 1 en vol, puis passage au tableau 2. */
    assert.equal(e.adminDataResolvers.length, 1);
    e.window.printEqLogic({id: 2});
    await flush();
    assert.equal(e.adminDataResolvers.length, 2);
    const link = e.getEl('hb-start-open');
    link.setAttribute = (k, v) => { link[k] = v; };
    e.adminDataResolvers.shift()({tiles: [{id: 12}], rooms: [], board: {id: 1}});
    await flush();
    assert.equal(link.style.display, 'none');
    assert.equal(link.href, undefined);
    assert.equal(e.getEl('hb-start').style.display, 'none');
    e.adminDataResolvers.shift()({tiles: [], rooms: [], board: {id: 2}});
    await flush();
    assert.equal(link.style.display, 'none');
    assert.equal(e.getEl('hb-start').style.display, '');
});
