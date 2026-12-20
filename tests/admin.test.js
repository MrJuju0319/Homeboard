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
    const ctx = {HB:{eqId:1}, pickedEl:null, SCAN:[], scanGen:0, loadSeq:0,
        document:{getElementById:id=>id==='hb-scan'?btn:{style:{}}},
        call:()=>new Promise(resolve=>pending.push(resolve)), ko:assert.fail,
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
