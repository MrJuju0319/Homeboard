from pathlib import Path
from shutil import which
import json
from playwright.sync_api import sync_playwright

SRC = Path('desktop/js/homeboard.js').read_text()
MARKER = "if (document.readyState === 'loading')"
assert SRC.count(MARKER) == 1
PRELUDE = SRC.split(MARKER)[0]

MAIN_FIXTURE = r'''
root = document.getElementById('hb-root');
S.home = {refresh:3, showClock:0};
var tile = {id:1,kind:'sensor',label:'Capteur',sub:'Pièce',icon:'sensor',
 caps:{state:8},state:{id:8,value:2,display:'2',unit:'W',ts:0},chart:{cmd_id:7,label:'Puissance',unit:'W'}};
var sensor2 = {id:2,kind:'sensor',label:'Sonde',sub:'Pièce',icon:'sensor',
 caps:{state:9},state:{id:9,value:21,display:'21',unit:'°C',ts:0},chart:null};
var thermo = {id:3,kind:'thermostat',label:'Chauffage',sub:'Pièce',icon:'thermometer',
 caps:{state:13,temp:10,setpoint:11,setSetpoint:12,spMin:5,spMax:25,spStep:0.25,
  modes:[{id:21,name:'Confort jour'},{id:22,name:'Éco'}]},
 state:{id:13,value:1,display:'Confort'},extra:{}};
S.tiles = {'1':tile,'2':sensor2,'3':thermo};
S.values = {
 '8':tile.state,
 '9':sensor2.state,
 '10':{id:10,value:20,display:'20',unit:'°C',ts:0},
 '11':{id:11,value:20.25,display:'20,25',unit:'°C',ts:0},
 '13':thermo.state
};
window.calls = [];
window.waiters = [];
window.sample = {points:[[1000000,1],[1060000,2]],min:1,avg:1.5,max:2,last:2,unit:'W'};
window.empty = false;
api = function(q) {
 calls.push(q);
 if (q.action !== 'history') throw Error('Action interdite');
 if (window.hold) return new Promise(function(ok,no){ waiters.push({ok:ok,no:no}); });
 if (window.empty) return Promise.resolve({points:[],min:null,avg:null,max:null,last:null,unit:'W'});
 return Promise.resolve(sample);
};
bind();
window.ui = {
 open:function(){openDetail(tile);},
 openDetail:openDetail, openSheet:openSheet, closeSheet:closeSheet,
 refresh:refreshDetail, tileHtml:tileHtml, bind:bind,
 state:S, tile:tile, sensor2:sensor2, thermo:thermo
};
ui.open();
'''
MAIN_SRC = PRELUDE + MAIN_FIXTURE + "\n})();"

BOOT_SRC = SRC.replace(
    MARKER,
    "window.__hb = { S: S, poll: poll, api: api, destroy: destroy, clockTick: clockTick, lockSession: lockSession, wall: wall };\n" + MARKER,
)

TRACK_JS = r'''() => {
  window.__active = [];
  window.__signals = [];
  var add = EventTarget.prototype.addEventListener;
  var rem = EventTarget.prototype.removeEventListener;
  function cap(o) { return !!(o && (o === true || o.capture)); }
  function tracked(t) { return t === window || t === document || (t && t.id === 'hb-root'); }
  function own(fn) {
    var s = String(fn);
    return s.indexOf('_hitTargetInterceptor') < 0 && s.indexOf('seenEvent = true') < 0;
  }
  EventTarget.prototype.addEventListener = function(type, fn, opts) {
    if (tracked(this) && own(fn)) { window.__active.push({t:this, type:type, fn:fn, c:cap(opts)}); }
    if (this instanceof AbortSignal) { window.__signals.push({t:this, type:type, fn:fn}); }
    return add.apply(this, arguments);
  };
  EventTarget.prototype.removeEventListener = function(type, fn, opts) {
    var c = cap(opts), i;
    if (tracked(this) && own(fn)) {
      for (i = 0; i < window.__active.length; i++) {
        var l = window.__active[i];
        if (l.t === this && l.type === type && l.fn === fn && l.c === c) {
          window.__active.splice(i, 1); break;
        }
      }
    }
    if (this instanceof AbortSignal) {
      for (i = 0; i < window.__signals.length; i++) {
        var s = window.__signals[i];
        if (s.t === this && s.type === type && s.fn === fn) {
          window.__signals.splice(i, 1); break;
        }
      }
    }
    return rem.apply(this, arguments);
  };
}'''

FETCH_STUB = r'''() => {
  window.__mode = 'ok';
  function json(o, status) {
    return new Response(JSON.stringify(o), {status: status || 200,
      headers: {'Content-Type': 'application/json'}});
  }
  function layout() {
    return json({state:'ok', result:{
      rooms: [{id:1, name:'Salon', icon:'home', tiles:[
        {id:1, kind:'sensor', label:'Capteur', sub:'Sonde', icon:'sensor',
         caps:{state:8}, state:{id:8, value:2, display:'2', unit:'W'}, chart:null}
      ]}],
      favorites: [], charts: [],
      home: {homeName:'Maison', showClock:0, refresh:60, wallMode:0}
    }});
  }
  window.fetch = function(url, opts) {
    if (window.__mode === 'json403') return Promise.resolve(json({state:'error', result:'403 Droits insuffisants sur ce tableau'}));
    if (window.__mode === 'http403') return Promise.resolve(new Response('', {status:403, headers:{'Content-Type':'text/html'}}));
    if (window.__mode === 'http401') return Promise.resolve(new Response('', {status:401, headers:{'Content-Type':'text/html'}}));
    var u = new URL(url, 'http://local.test');
    var action = u.searchParams.get('action');
    if (action === 'layout') return Promise.resolve(layout());
    if (action === 'values') return Promise.resolve(json({state:'ok', result:{8:{id:8, value:2, display:'2', unit:'W', ts:0}}}));
    if (action === 'history') return Promise.resolve(json({state:'ok', result:{points:[[1000000,1],[1060000,2]], min:1, avg:1.5, max:2, last:2, unit:'W'}}));
    return Promise.resolve(json({state:'ok', result:null}));
  };
}'''

CONTRAST_JS = r'''([bgSel, fgSel]) => {
  function rgb(s) {
    var m = s.match(/\d+(\.\d+)?/g) || ['0','0','0'];
    return m.slice(0, 3).map(Number);
  }
  function lum(c) {
    var a = c.map(function(v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  var bgEl = document.querySelector(bgSel);
  var fgEl = document.querySelector(fgSel);
  if (!bgEl || !fgEl) return -1;
  var l1 = lum(rgb(getComputedStyle(bgEl).backgroundColor));
  var l2 = lum(rgb(getComputedStyle(fgEl).color));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}'''


def check_contrast(page, bg_sel, fg_sel, minimum=4.5):
    ratio = page.evaluate(CONTRAST_JS, [bg_sel, fg_sel])
    assert ratio >= minimum, (bg_sel, fg_sel, ratio)


def make_boot_page(browser, w, h):
    page = browser.new_page(viewport={'width': w, 'height': h}, has_touch=True, offline=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content('<meta name="viewport" content="width=device-width"><div id="hb-root" data-api="/api.php"></div>')
    page.evaluate(FETCH_STUB)
    page.add_script_tag(content=BOOT_SRC)
    page.wait_for_selector('.hb-tile', timeout=3000)
    assert not errors, errors
    return page, errors


def check_lock_page(page, mode, w):
    # Un polling est déjà en vol quand le verrouillage survient : sa réponse
    # tardive ne doit réintroduire aucune mesure, même si le fetch simulé
    # ignore l'abandon.
    page.wait_for_function('!window.__hb.S.polling', timeout=3000)
    page.evaluate("""() => {
      window.__realFetch = window.fetch;
      window.__holdLeft = 1;
      window.__heldSig = null;
      window.__releaseLate = null;
      window.fetch = function(url, opts) {
        var u = String(url);
        if (window.__holdLeft > 0 && u.indexOf('action=values') >= 0) {
          window.__holdLeft--;
          if (opts && opts.signal) { window.__heldSig = opts.signal; }
          return new Promise(function(ok) {
            window.__releaseLate = function() {
              ok(new Response(JSON.stringify({state:'ok', result:{8:{id:8, value:99, display:'99', unit:'W', ts:123}}}),
                {headers: {'Content-Type': 'application/json'}}));
            };
          });
        }
        return window.__realFetch(url, opts);
      };
    }""")
    page.evaluate('window.__hb.poll()')
    page.wait_for_function('typeof window.__releaseLate === "function"', timeout=2000)
    page.locator('.hb-tile').first.click()
    page.wait_for_selector('.hb-sheet', timeout=2500)
    page.evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))")
    page.wait_for_selector('#hb-search', timeout=1500)
    page.evaluate("(m) => { window.__mode = m; }", mode)
    page.evaluate("window.__hb.api({action:'values', ids:'8'}).catch(function () {})")
    page.wait_for_selector('#hb-locked', timeout=3000)
    assert page.evaluate('window.__hb.S.locked'), (w, mode)
    assert page.evaluate('window.__heldSig && window.__heldSig.aborted === true'), (w, mode)
    page.evaluate('window.__releaseLate()')
    page.wait_for_timeout(60)
    assert page.evaluate('Object.keys(window.__hb.S.values).length === 0'), (w, mode)
    assert page.evaluate('!document.body.textContent.includes("99 W")'), (w, mode)
    assert page.evaluate('document.querySelector("#hb-summary").textContent === ""'), (w, mode)
    assert page.evaluate("document.querySelector('#hb-sections').textContent.trim() === ''"), (w, mode)
    assert page.evaluate("!document.querySelector('#hb-sections [data-tile]')"), (w, mode)
    assert page.evaluate("!document.querySelector('.hb-sheet')"), (w, mode)
    assert page.evaluate("!document.getElementById('hb-search')"), (w, mode)
    assert page.evaluate("""(() => {
      var s = window.__hb.S;
      return s.rooms.length === 0 && s.favorites.length === 0 && s.charts.length === 0 &&
        Object.keys(s.tiles).length === 0 && Object.keys(s.values).length === 0 &&
        Object.keys(s.pending).length === 0 && Object.keys(s.detailCharts).length === 0 &&
        Object.keys(s.sparks).length === 0 && Object.keys(s.sparkTs).length === 0 &&
        Object.keys(s.favById).length === 0;
    })()"""), (w, mode)
    assert page.evaluate("""(() => {
      var h = window.__hb;
      return h.S.timer === null && h.S.clockTimer === null &&
        h.wall.clockTimer === null && h.wall.driftTimer === null && h.wall.timer === null &&
        h.wall.el === null && h.wall.asleep === false;
    })()"""), (w, mode)
    assert page.evaluate("document.getElementById('hb-root').hasAttribute('inert') && document.getElementById('hb-root').getAttribute('aria-hidden') === 'true'"), (w, mode)
    page.evaluate('window.__hb.clockTick()')
    assert page.evaluate('Object.keys(window.__hb.S.values).length === 0 && document.querySelector("#hb-summary").textContent === ""'), (w, mode)
    page.evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))")
    assert page.evaluate("!document.getElementById('hb-search')"), (w, mode)
    page.evaluate("""() => {
      window.__apiState = 'pending';
      window.__hb.api({action:'values', ids:'8'}).then(function () {
        window.__apiState = 'ok';
      }, function (e) {
        window.__apiState = 'rejected:' + ((e && e.message) || '');
      });
    }""")
    page.wait_for_function('window.__apiState.indexOf("rejected") === 0', timeout=2000)
    assert page.evaluate("""(() => {
      var ov = document.getElementById('hb-locked');
      var btn = ov.querySelector('.hb-locked__btn');
      return !!btn && !btn.hasAttribute('onclick') && !btn.hasAttribute('style') && !ov.hasAttribute('style');
    })()"""), (w, mode)
    assert page.evaluate("document.querySelector('#hb-locked').textContent.indexOf('403') >= 0 || window.__mode.indexOf('http') === 0"), (w, mode)


def check_csp_lock(browser, w, h):
    page = browser.new_page(viewport={'width': w, 'height': h})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    hits = {'html': 0}
    src = PRELUDE + (
        "\nAPI = '/api.php';\nwindow.__cspApi = api;\n"
        "window.__lockNow = function(){ lockSession('Session expirée'); };\n"
        "})();"
    )
    css = Path('desktop/css/homeboard.css').read_text()
    csp = ("default-src 'self'; script-src 'self'; script-src-attr 'none'; "
           "style-src 'self'; style-src-attr 'none'; img-src 'self' data:; "
           "font-src 'self' data:; connect-src 'self'; worker-src 'self'; "
           "object-src 'none'; form-action 'self'; base-uri 'self'")

    def handle(route):
        url = route.request.url
        if url.endswith('/app.js'):
            route.fulfill(status=200, headers={'Content-Type': 'application/javascript'}, body=src)
        elif url.endswith('/app.css'):
            route.fulfill(status=200, headers={'Content-Type': 'text/css'}, body=css)
        elif '/api.php' in url:
            route.fulfill(status=200, headers={'Content-Type': 'application/json'},
                          body=json.dumps({'state': 'error', 'result': '403 Droits insuffisants'}))
        elif url.endswith('/') or url.endswith('/index.html'):
            hits['html'] += 1
            route.fulfill(status=200, headers={
                'Content-Type': 'text/html; charset=utf-8',
                'Content-Security-Policy': csp,
            }, body='<!doctype html><meta name="viewport" content="width=device-width">' +
                    '<link rel="stylesheet" href="/app.css">' +
                    '<div id="hb-root" data-api="/api.php"></div><script src="/app.js"></script>')
        else:
            route.fulfill(status=404, body='')

    page.route('**/*', handle)
    page.goto('http://homeboard.test/', wait_until='load')
    page.wait_for_function("typeof window.__cspApi === 'function' && typeof window.__lockNow === 'function'")
    page.evaluate("window.__cspApi({action:'values', ids:'8'}).catch(function () {})")
    page.wait_for_selector('#hb-locked', timeout=3000)
    assert page.evaluate("""(() => {
      var ov = document.getElementById('hb-locked');
      var btn = ov.querySelector('button');
      var cs = getComputedStyle(ov);
      return !!btn && cs.position === 'fixed' && !btn.hasAttribute('onclick') &&
        !btn.hasAttribute('style') && !ov.hasAttribute('style');
    })()"""), w
    assert not errors, errors
    with page.expect_navigation(wait_until='load'):
        page.locator('#hb-locked .hb-locked__btn').click()
    assert hits['html'] >= 2, (w, hits)
    assert not errors, errors
    page.close()


def check_listener_cleanup(browser, w, h):
    page = browser.new_page(viewport={'width': w, 'height': h}, has_touch=True, offline=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content('<meta name="viewport" content="width=device-width"><div id="hb-root" data-api="/api.php"></div>')
    page.evaluate(TRACK_JS)
    page.evaluate(FETCH_STUB)
    page.evaluate('window.__base = window.__active.length')
    page.add_script_tag(content=BOOT_SRC)
    page.wait_for_selector('.hb-tile', timeout=3000)
    assert page.evaluate('window.__active.length > window.__base'), w
    assert page.evaluate('window.__signals.length === 0'), w
    page.evaluate("""() => {
      window.__realFetch = window.fetch;
      window.__resolveFetch = null;
      window.__hold = true;
      window.fetch = function(url, opts) {
        if (window.__hold && String(url).indexOf('action=history') >= 0) {
          return new Promise(function(ok) {
            window.__resolveFetch = function() {
              ok(new Response(JSON.stringify({state:'ok', result:{points:[], min:null, avg:null, max:null, last:null, unit:'W'}}),
                {headers:{'Content-Type':'application/json'}}));
            };
          });
        }
        return window.__realFetch(url, opts);
      };
    }""")
    for _ in range(3):
        page.evaluate("() => { window.__req = window.__hb.api({action:'history', cmd_id:7, period:'day'}); }")
        assert page.evaluate('window.__signals.length') == 1, w
        page.evaluate('window.__resolveFetch()')
        page.wait_for_function('window.__signals.length === 0', timeout=2000)
    page.evaluate('window.__hb.destroy()')
    assert page.evaluate('window.__active.length === window.__base'), (w, page.evaluate('window.__active.slice(window.__base).map(function(l){return l.type})'))
    assert page.evaluate('window.__signals.length === 0'), w
    assert page.evaluate('window.__hb.S.listeners.length === 0'), w
    assert not errors, errors
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    for w, h in [(393, 852), (768, 1024), (1536, 960)]:
        page = browser.new_page(viewport={'width': w, 'height': h}, has_touch=True, offline=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_content('<meta name="viewport" content="width=device-width"><div id="hb-root"></div>')
        page.add_style_tag(path='desktop/css/homeboard.css')
        page.add_script_tag(content=MAIN_SRC)

        def check(expr):
            assert not errors, errors
            assert page.evaluate(expr), (w, expr)

        tap = lambda s: page.locator(s).tap(timeout=2500)
        page.wait_for_selector('[data-dchart-stats] b', timeout=2500)
        tap('[data-dperiod="week"]')
        tap('.hb-detail__expand')
        check('ui.state.sheet.period === "week"')
        check('document.querySelector("[data-period].is-active").dataset.period === "week"')
        tap('.hb-sheet__close')
        check('!document.querySelector(".hb-sheet") && !document.body.classList.contains("hb-noscroll")')
        check('calls.map(q=>q.period).join() === "day,week"')
        page.evaluate('ui.open(); window.hold=true')
        tap('[data-dperiod="month"]')
        tap('[data-dperiod="month"]')
        check('waiters.length === 1')
        page.evaluate('waiters.shift().ok(sample); window.hold=false')
        page.wait_for_selector('[data-dchart-stats] b', timeout=2500)
        tap('.hb-sheet__close')
        page.evaluate('ui.open(); ui.state.detailCharts["7|week"].ts=0; window.hold=true')
        tap('[data-dperiod="week"]')
        check('!document.querySelector("[data-dchart-stats]").textContent')
        page.evaluate('waiters.shift().no(Error("Indisponible"))')
        page.get_by_text('Indisponible', exact=True).first.wait_for(timeout=2500)
        tap('[data-dperiod="week"]')
        check('waiters.length === 1')
        tap('[data-dperiod="day"]')
        page.evaluate('waiters.shift().ok({...sample,max:999})')
        check('!document.querySelector("[data-dchart-stats]").textContent.includes("999")')
        tap('.hb-detail__expand')
        page.evaluate('ui.state.detailCharts["7|month"].ts=0')
        tap('[data-period="month"]')
        check('!document.querySelector("[data-stats]").textContent && document.querySelector("[data-value]").textContent === "—"')
        tap('.hb-sheet__close')
        page.evaluate('waiters.shift().ok(sample); window.hold=false')
        check('!ui.state.sheet')
        page.evaluate('ui.open()')
        tap('[data-dperiod="week"]')
        page.evaluate('''() => {
          window.oldClose=document.querySelector('.hb-sheet__close');
          window.oldChart=document.querySelector('[data-dchart-body]').firstElementChild;
          window.count=calls.length;
          for(let i=0;i<20;i++) ui.refresh();
        }''')
        check('oldClose.isConnected && oldChart.isConnected && calls.length === count')
        page.evaluate('ui.tile.label="Capteur renommé"; ui.refresh()')
        check('document.querySelector(".hb-detail__title").textContent === "Capteur renommé"')
        check('document.querySelector("[data-dperiod].is-active").dataset.dperiod === "week"')
        page.evaluate('ui.state.detailCharts["7|week"].ts=0; ui.refresh()')
        check('calls.length === count+1')
        tap('.hb-sheet__close')
        page.evaluate('ui.open()')
        tap('[data-dperiod="month"]')
        for selector in ('data-dperiod', 'data-period'):
            if selector == 'data-period':
                tap('.hb-detail__expand')
            buttons = page.locator('[' + selector + ']')
            assert buttons.evaluate_all('bs=>bs.map(b=>b.getAttribute("aria-pressed"))') == ['false', 'false', 'true']
            assert buttons.evaluate_all('bs=>bs.every(b=>b.offsetWidth>=44 && b.offsetHeight>=44)')
            check('document.querySelector(".hb-sheet__panel").scrollWidth <= document.querySelector(".hb-sheet__panel").clientWidth+1')
        tap('.hb-sheet__close')
        page.evaluate('ui.open()')
        check('getComputedStyle(document.querySelector(".hb-detail__charthead")).flexWrap === "wrap"')
        tap('.hb-sheet__close')

        # P1.2 — rafraîchir valeurs + courbe sans perdre le focus clavier.
        page.evaluate('''() => {
          ui.open();
          window.oldClose = document.querySelector('.hb-sheet__close');
          ui.state.values['8'] = {id:8, value:4.2, display:'4,2', unit:'W', ts:Date.now()};
          ui.state.detailCharts['7|day'].ts = 0;
          ui.refresh();
        }''')
        page.wait_for_function("document.querySelector('[data-dchart-stats]').textContent.indexOf('dernier') >= 0", timeout=2000)
        check('document.activeElement === document.querySelector(".hb-sheet__close")')
        check('!oldClose.isConnected')
        check('document.querySelector(".hb-detail__value").textContent.includes("4,2")')
        page.evaluate('''() => {
          ui.openDetail(ui.thermo);
          document.querySelector('.hb-sheet [data-act="mode"][data-cmd="21"]').focus();
          ui.state.values['10'] = {id:10, value:21.5, display:'21,5', unit:'°C', ts:Date.now()};
          ui.refresh();
        }''')
        check('document.activeElement === document.querySelector(".hb-sheet [data-act=mode][data-cmd=\\"21\\"]")')
        check('document.querySelector(".hb-sheet .hb-detail__value").textContent.includes("21,5")')
        page.evaluate('ui.closeSheet()')
        # Appui en cours : le panneau n'est pas reconstruit avant le lever.
        page.evaluate('''() => {
          ui.openDetail(ui.tile);
          window.panel = document.querySelector('.hb-sheet__panel');
          panel.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true}));
          ui.state.values['8'] = {id:8, value:5.5, display:'5,5', unit:'W', ts:Date.now()};
          ui.refresh();
        }''')
        check('document.querySelector(".hb-sheet .hb-detail__value").textContent.includes("4,2")')
        page.evaluate("panel.dispatchEvent(new PointerEvent('pointerup', {bubbles:true}))")
        page.wait_for_function("document.querySelector('.hb-sheet .hb-detail__value').textContent.includes('5,5')", timeout=2500)
        check('document.activeElement === document.querySelector(".hb-sheet__close")')
        page.evaluate('ui.closeSheet()')

        # P2.1 — courbe vide : aucune reprise de la mesure principale.
        page.evaluate('''() => {
          window.empty = true;
          ui.state.values['7'] = {id:7, value:99, display:'99', unit:'W', ts:Date.now()};
          if (ui.state.detailCharts['7|day']) { ui.state.detailCharts['7|day'].ts = 0; }
          ui.open();
        }''')
        page.wait_for_function("document.querySelector('[data-dchart-body]').textContent.includes('Pas encore')", timeout=2000)
        tap('.hb-detail__expand')
        page.wait_for_function("document.querySelector('[data-chart]').textContent.includes('Pas encore')", timeout=2000)
        check('document.querySelector("[data-value]").textContent.charAt(0) === "—"')
        check('!document.querySelector("[data-value]").textContent.includes("5,5")')
        check('!document.querySelector("[data-value]").textContent.includes("99")')
        tap('.hb-sheet__close')
        page.evaluate('window.empty = false')

        # P2.2 — clavier sur sondes et thermostats, piège de Tab, Échap.
        page.evaluate("document.getElementById('hb-root').innerHTML = '<div class=\"hb-grid\">' + ui.tileHtml(ui.tile) + ui.tileHtml(ui.sensor2) + ui.tileHtml(ui.thermo) + '</div>'")
        page.locator('[data-tile="2"]').focus()
        page.keyboard.press('Enter')
        page.wait_for_selector('.hb-detail__title', timeout=2000)
        check('document.querySelector(".hb-detail__title").textContent === "Sonde"')
        page.keyboard.press('Tab')
        check('document.querySelector(".hb-sheet__panel").contains(document.activeElement)')
        page.keyboard.press('Escape')
        check('!document.querySelector(".hb-sheet")')
        page.locator('[data-tile="3"]').focus()
        page.keyboard.press('Space')
        page.wait_for_selector('.hb-detail__title', timeout=2000)
        check('document.querySelector(".hb-detail__title").textContent === "Chauffage"')
        page.keyboard.press('Escape')
        page.locator('[data-tile="1"]').focus()
        page.keyboard.press('Enter')
        page.wait_for_selector('.hb-sheet', timeout=2000)
        check('!document.querySelector(".hb-detail")')
        page.keyboard.press('Escape')

        # P2.8 — modes : seul le candidat concerné s'active ; pas de 0,25.
        page.evaluate('''() => {
          ui.thermo.caps.modes = [{id:21, name:'Confort jour'}, {id:22, name:'Éco'}];
          document.getElementById('hb-root').innerHTML = '<div class="hb-grid">' + ui.tileHtml(ui.thermo) + '</div>';
        }''')
        check('Array.from(document.querySelectorAll(".hb-mode.is-active")).map(b=>b.dataset.cmd).join() === "21"')
        check('document.querySelector("[data-setpoint]").textContent.indexOf("20,25") === 0')
        page.evaluate("var inp=document.querySelector('.hb-tile input[data-range=setpoint]'); inp.value='20.5'; inp.dispatchEvent(new Event('input',{bubbles:true}));")
        check('document.querySelector("[data-setpoint]").textContent.indexOf("20,50") === 0')
        page.evaluate('ui.state.dragging = false')
        page.evaluate('ui.openDetail(ui.thermo)')
        check('document.querySelector("[data-target]").textContent.indexOf("20,25") === 0')
        page.evaluate("var inp=document.querySelector('.hb-sheet [data-range=setpoint]'); inp.value='20.5'; inp.dispatchEvent(new Event('input',{bubbles:true}));")
        check('document.querySelector("[data-target]").textContent.indexOf("20,50") === 0')
        page.evaluate('ui.state.dragging = false; ui.closeSheet()')

        # Modes normalisés homonymes : l'égalité exacte doit rester unique.
        page.evaluate('''() => {
          ui.thermo.caps.modes = [
            {id:21, name:'Confort jour'}, {id:22, name:'Confort-jour'}, {id:23, name:'Éco'}
          ];
          ui.state.values['13'] = {id:13, value:1, display:'Confort jour', unit:'', ts:0};
          ui.thermo.state = ui.state.values['13'];
          document.getElementById('hb-root').innerHTML =
            '<div class="hb-grid">' + ui.tileHtml(ui.thermo) + '</div>';
        }''')
        check('document.querySelectorAll(".hb-mode.is-active").length === 0')
        page.evaluate('''() => {
          ui.thermo.caps.modes = [{id:21, name:'Confort jour'}, {id:22, name:'Éco'}];
          document.getElementById('hb-root').innerHTML =
            '<div class="hb-grid">' + ui.tileHtml(ui.thermo) + '</div>';
        }''')
        check('Array.from(document.querySelectorAll(".hb-mode.is-active")).map(b=>b.dataset.cmd).join() === "21"')

        # Précision calculée sur le minimum et le pas (min 5,25 + pas 0,5).
        page.evaluate('''() => {
          ui.thermo.caps.spMin = 5.25;
          ui.thermo.caps.spMax = 25.25;
          ui.thermo.caps.spStep = 0.5;
          ui.state.values['11'] = {id:11, value:20.25, display:'20,25', unit:'°C', ts:0};
          document.getElementById('hb-root').innerHTML =
            '<div class="hb-grid">' + ui.tileHtml(ui.thermo) + '</div>';
        }''')
        check('document.querySelector("[data-setpoint]").textContent.indexOf("20,25") === 0')
        page.evaluate('ui.openDetail(ui.thermo)')
        check('document.querySelector("[data-target]").textContent.indexOf("20,25") === 0')
        page.evaluate("var inp=document.querySelector('.hb-sheet [data-range=setpoint]'); inp.value='20.75'; inp.dispatchEvent(new Event('input',{bubbles:true}));")
        check('document.querySelector("[data-target]").textContent.indexOf("20,75") === 0')
        page.evaluate('ui.state.dragging = false; ui.closeSheet();')
        page.evaluate('''() => {
          ui.thermo.caps.spMin = 5;
          ui.thermo.caps.spMax = 25;
          ui.thermo.caps.spStep = 0.25;
          ui.state.values['11'] = {id:11, value:20.25, display:'20,25', unit:'°C', ts:0};
        }''')

        # Focus rendu au préréglage de luminosité précis, pas au premier.
        page.evaluate('''() => {
          window.lamp = {id:4, kind:'light', label:'Lampe', sub:'Pièce', icon:'light',
            caps:{state:30, bri:31, briSet:32, briMin:0, briMax:100, briStep:1},
            state:{id:30, value:1, display:'Allumé'}};
          ui.state.tiles['4'] = window.lamp;
          ui.state.values['30'] = {id:30, value:1, display:'Allumé', on:true, ts:0};
          ui.state.values['31'] = {id:31, value:50, display:'50', unit:'%', ts:0};
          ui.openDetail(window.lamp);
          document.querySelector('.hb-sheet [data-act="preset"][data-value="75"]').focus();
          ui.state.sheet.markup = '';
          ui.refresh();
        }''')
        check('document.querySelectorAll(".hb-sheet [data-act=preset]").length === 4')
        check("""document.activeElement === document.querySelector('.hb-sheet [data-act="preset"][data-value="75"]')""")
        page.evaluate('ui.closeSheet()')

        # P3.1 — contraste et retour à la ligne avec de nombreux modes.
        page.evaluate('''() => {
          ui.thermo.caps.modes = [
            {id:21, name:'Confort jour'}, {id:22, name:'Éco'}, {id:23, name:'Confort nuit'},
            {id:24, name:'Hors gel'}, {id:25, name:'Absence'}, {id:26, name:'Boost'},
            {id:27, name:'Déshumidifier'}, {id:28, name:'Ventilation'}
          ];
          document.getElementById('hb-root').innerHTML = '<div class="hb-grid">' + ui.tileHtml(ui.thermo) + '</div>';
        }''')
        check('''(() => {
          var box = document.querySelector('.hb-thermo__modes');
          var bs = Array.from(document.querySelectorAll('.hb-mode'));
          return bs.length === 8 && box.scrollWidth <= box.clientWidth + 1 &&
            bs.every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44 &&
              getComputedStyle(b).whiteSpace !== 'nowrap');
        })()''')
        check_contrast(page, '.hb-thermo__modes', '.hb-mode', 4.5)
        check_contrast(page, '.hb-tile', '.hb-thermo__state', 4.5)
        check_contrast(page, '.hb-tile', '.hb-thermo__name', 4.5)
        page.evaluate('ui.openDetail(ui.thermo)')
        check('''(() => {
          var box = document.querySelector('.hb-sheet .hb-seg');
          var bs = Array.from(box.querySelectorAll('.hb-seg__btn'));
          return getComputedStyle(box).flexWrap === 'wrap' && bs.length === 8 &&
            bs.every(b => b.offsetWidth >= 44 && b.offsetHeight >= 44 &&
              getComputedStyle(b).whiteSpace !== 'nowrap') &&
            document.querySelector('.hb-sheet__panel').scrollWidth <=
              document.querySelector('.hb-sheet__panel').clientWidth + 1;
        })()''')
        check_contrast(page, '.hb-sheet .hb-seg', '.hb-sheet .hb-seg__btn', 4.5)
        page.evaluate('ui.closeSheet()')
        page.evaluate('ui.openDetail(ui.tile)')
        check_contrast(page, '.hb-sheet__panel', '[data-dperiod="week"]', 4.5)
        check_contrast(page, '.hb-sheet__panel', '.hb-detail__expand', 4.5)
        tap('.hb-sheet__close')

        check('calls.every(q => q.action === "history")')
        assert not errors, errors
        page.close()

        # P1.1 — droits retirés au polling : verrouillage et purge du DOM.
        for mode in ('json403', 'http401', 'http403'):
            p, errs = make_boot_page(browser, w, h)
            check_lock_page(p, mode, w)
            assert not errs, errs
            p.close()

        # P2.3 — voile de reconnexion sous CSP stricte (sans inline).
        check_csp_lock(browser, w, h)

        # P2.6 — écouteurs globaux et d'annulation libérés.
        check_listener_cleanup(browser, w, h)

        print(w, h, 'OK')
    browser.close()
