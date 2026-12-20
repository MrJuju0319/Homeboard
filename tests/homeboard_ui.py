from pathlib import Path
from playwright.sync_api import sync_playwright

src = Path('desktop/js/homeboard.js').read_text()
marker = "if (document.readyState === 'loading')"
assert src.count(marker) == 1
src = src.split(marker)[0] + r'''
root = document.getElementById('hb-root');
S.home = {refresh:3};
var tile = {id:1,kind:'sensor',label:'Capteur',sub:'Pièce',icon:'sensor',
 caps:{},state:{value:2,display:'2',unit:'W'},chart:{cmd_id:7,label:'Puissance',unit:'W'}};
S.tiles = {'1':tile};
window.calls = [];
window.waiters = [];
window.sample = {points:[[1000000,1],[1060000,2]],min:1,avg:1.5,max:2,last:2,unit:'W'};
api = function(q) {
 calls.push(q);
 if (q.action !== 'history') throw Error('Action interdite');
 if (window.hold) return new Promise(function(ok,no){ waiters.push({ok:ok,no:no}); });
 return Promise.resolve(sample);
};
window.ui = {open:function(){openDetail(tile);}, refresh:refreshDetail, state:S, tile:tile};
ui.open();
})();'''
with sync_playwright() as pw:
    from shutil import which
    browser = pw.chromium.launch(executable_path=which('chromium'))
    for w,h in [(393,852),(768,1024),(1536,960)]:
        page = browser.new_page(viewport={'width':w,'height':h},has_touch=True,offline=True)
        errors = []
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.set_content('<meta name="viewport" content="width=device-width"><div id="hb-root"></div>')
        page.add_style_tag(path='desktop/css/homeboard.css')
        page.add_script_tag(content=src)
        def check(expr):
            assert not errors, errors
            assert page.evaluate(expr), (w,expr)
        tap = lambda s: page.locator(s).tap(timeout=2500)
        page.wait_for_selector('[data-dchart-stats] b',timeout=2500)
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
        page.wait_for_selector('[data-dchart-stats] b',timeout=2500)
        tap('.hb-sheet__close')
        page.evaluate('ui.open(); ui.state.detailCharts["7|week"].ts=0; window.hold=true')
        tap('[data-dperiod="week"]')
        check('!document.querySelector("[data-dchart-stats]").textContent')
        page.evaluate('waiters.shift().no(Error("Indisponible"))')
        page.get_by_text('Indisponible',exact=True).first.wait_for(timeout=2500)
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
        for selector in ('data-dperiod','data-period'):
            if selector == 'data-period':
                tap('.hb-detail__expand')
            buttons=page.locator('['+selector+']')
            assert buttons.evaluate_all('bs=>bs.map(b=>b.getAttribute("aria-pressed"))') == ['false','false','true']
            assert buttons.evaluate_all('bs=>bs.every(b=>b.offsetWidth>=44 && b.offsetHeight>=44)')
            check('document.querySelector(".hb-sheet__panel").scrollWidth <= document.querySelector(".hb-sheet__panel").clientWidth+1')
        tap('.hb-sheet__close')
        page.evaluate('ui.open()')
        check('getComputedStyle(document.querySelector(".hb-detail__charthead")).flexWrap === "wrap"')
        tap('.hb-sheet__close')

        check('calls.every(q => q.action === "history")')
        page.close()
        print(w,h,'OK')
    browser.close()