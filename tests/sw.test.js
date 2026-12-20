// Node 20+, réseau et CacheStorage simulés : aucune requête réelle.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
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
