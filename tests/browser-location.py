"""Exercise real Desktop location controls, trust checks and callbacks with fake sensors."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1] / 'active-system'
source = (root / 'app.js').read_text()
controls = source[source.index('let currentSession = null;'):source.index('let identityConfig = null;')]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    for phone in (False,True):
        errors,unexpected=[],[]
        page = browser.new_page(viewport={'width':390 if phone else 1366,'height':820}, has_touch=phone)
        page.set_default_timeout(3000)
        page.on('pageerror',lambda error:errors.append(str(error)))

        def serve(route):
            if route.request.url=='https://desktop.test/':
                return route.fulfill(content_type='text/html',body='<body></body>')
            if route.request.url=='https://desktop.test/assets/desktop/browser-location.mjs':
                return route.fulfill(content_type='text/javascript',path=root/'assets/desktop/browser-location.mjs')
            unexpected.append(route.request.url)
            return route.abort()

        page.route('**/*',serve)
        page.goto('https://desktop.test/')
        page.add_script_tag(path=root/'desktop-apps.js')
        page.add_script_tag(content=controls+"""
        const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
        const button=(name,fn)=>Object.assign(make('button','',name),{onclick:fn});
        const textButton=button;
        const sensor=[],cleared=[],perm=Object.assign(new EventTarget(),{state:'prompt'});
        Object.defineProperty(navigator,'permissions',{value:{query:async()=>perm}});
        Object.defineProperty(navigator,'geolocation',{value:{
          watchPosition(fix,error,options){sensor.push({fix,error,options});return sensor.length-1},
          clearWatch(id){cleared.push(id)}
        }});
        const change=state=>{perm.state=state;perm.dispatchEvent(new Event('change'))};
        const visible=show=>{
          Object.defineProperty(document,'hidden',{value:!show,configurable:true});
          document.dispatchEvent(new Event('visibilitychange'));
        };
        const switchTo=async kind=>{
          currentSession=kind?{public:{kind}}:null;
          locationSession(currentSession);
          await locationReady;
        };
        const openApp=id=>{
          const life=new AbortController(), app=locationService.consumer(id,life.signal);
          const fixes=[],errors=[];
          const remove=app.watch(value=>fixes.push(value),error=>errors.push(error.code));
          return {life,app,fixes,errors,remove};
        };
        const send=(id,accuracy,at=Date.now())=>sensor[id].fix({
          coords:{latitude:12.3456789,longitude:-23.4567891,accuracy},timestamp:at
        });
        """)
        page.evaluate('async phone=>{document.body.append(locationControl(phone));await switchTo("anonymous");}',phone)
        assert page.evaluate('sensor.length')==0
        assert page.evaluate("()=>{try{openApp('ai-chat')}catch{return true}}")
        page.evaluate("window.a=openApp('weather');window.b=openApp('weather-maps')")
        expect(page.locator('dialog')).to_have_count(1)
        allow=page.get_by_text('Allow location',exact=True)
        allow.evaluate('b=>b.click()')
        assert page.evaluate('sensor.length')==0
        allow.click()
        page.wait_for_function('sensor.length===1')
        assert page.evaluate('sensor[0].options.enableHighAccuracy===true')
        page.evaluate("change('granted');send(0,2000);send(0,4);send(0,900,Date.now()-120000)")
        assert page.evaluate('a.fixes.length===2 && b.fixes.length===2')
        assert page.evaluate('a.fixes[1].accuracy===4 && b.fixes[1].latitude===12.3456789')
        assert page.evaluate('a.app.requestOnce().then(v=>v.accuracy)')==4
        indicator=page.locator('[data-location-control]')
        indicator.click()
        expect(page.get_by_text('Using location: Weather, Weather Maps')).to_be_visible()
        page.evaluate('a.remove()')
        expect(page.get_by_text('Using location: Weather Maps',exact=True)).to_be_visible()
        page.get_by_text('Close',exact=True).click()
        page.evaluate('visible(false);send(0,3);visible(true);send(0,2);send(1,8)')
        assert page.evaluate('b.fixes.length===3 && a.fixes.length===2 && b.fixes[2].accuracy===8')
        assert page.evaluate('cleared[0]===0 && sensor.length===2')
        indicator.click()
        page.get_by_text('Turn off location').click()
        page.evaluate('send(1,1);visible(false);visible(true)')
        assert page.evaluate('sensor.length===2 && b.errors[0]===1 && b.fixes.length===3')
        page.evaluate("switchTo('registered')")
        page.wait_for_function('sensor.length===3')
        page.evaluate("window.c=openApp('weather');send(1,6)")
        assert page.evaluate('c.fixes.length')==0
        page.evaluate("send(2,6);change('denied');send(2,7);change('granted');visible(false);visible(true)")
        assert page.evaluate('c.fixes.length===1 && c.errors[0]===1 && sensor.length===3')
        page.evaluate("switchTo('anonymous')")
        page.wait_for_function('sensor.length===4')
        page.evaluate("window.d=openApp('weather');d.life.abort();send(3,4)")
        assert page.evaluate('d.fixes.length')==0
        page.evaluate('switchTo(null)')
        assert page.evaluate("JSON.stringify(cleared)==='[0,1,2,3]'")
        assert page.evaluate('!localStorage.length && !sessionStorage.length')
        assert not errors and not unexpected,(errors,unexpected)
        page.close()
        print('PASS', 'phone' if phone else 'desktop', 'consent, shared watch, accuracy, pause, revoke and account reset')
    browser.close()
