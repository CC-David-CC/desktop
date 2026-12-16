"""Exercise both Desktop entry paths against a local Weather build and real command registry."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
weather = root.parents[1]/'apps/pohoda'
origin = 'https://desktop.test/'
setup = """
const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
const textButton=(text,onclick)=>Object.assign(make('button','',text),{onclick});
const enabledApp=id=>id==='weather',windowHasChanges=()=>false;
const session={},chat={id:1,app:'ai-chat',workspace:0,ownerSub:'member'};
const life=new AbortController(),queries=[],visits=[],policy={applications:false,revision:'v1'};
const sessionHost={w:chat,session:()=>session,signal:life.signal,storage:{signedInSubject:()=>'member'},
  assistantCommands,ui:{confirm:confirmDesktop}};
const thread=crypto.randomUUID(), context={thread,signal:life.signal};
const ctx={files:{request:async (op,p)=>{
  if(op!=='assistant-tools'||p.thread!==thread)throw Error('Invalid policy read');
  return policy;
}}};
let bar,dispatch,release;
"""
mount = """async()=>{
  const {createCommandRegistry}=await import('/registry.mjs');
  const {createApp}=await import('/dist/pohoda.mjs');
  const registry=window.codiDesktopCommands=createCommandRegistry({currentSession:()=>session,currentSubject:()=>'member'});
  const mount=createApp({initialPrefs:{motion:'off',locale:'en'},services:{
    async places(city,locale,signal){
      queries.push(city);
      if(city==='Slow')await new Promise(resolve=>{release=resolve;signal.addEventListener('abort',()=>window.stopped=true)});
      return ['Oregon','Maine'].map((admin1,i)=>({name:'Portland',id:'fixture'+i,lat:45-i,lon:-120+i,admin1,countryCode:'US'}));
    },
    async weather({place}){
      visits.push(place.name);
      const now=new Date().toISOString(),current={time:now,temperature:18,kind:'clear',isDay:true,feelsLike:18,humidity:50,
        precipitationProbability:10,windSpeed:10,windGust:15,windDirection:135,pressure:1012,cloudCover:0,precipitation:0,
        visibility:24000,uvIndex:3,dewPoint:8};
      return {place,provider:'nws',fetchedAt:now,timezone:'UTC',utcOffsetSeconds:0,current,hourly:[current],
        daily:[{date:now.slice(0,10),kind:'clear',max:21,min:9,source:'forecast',sunrise:null,sunset:null,precipitation:0}],
        climateDays:0,forecastDays:1,notes:[]};
    },async history(){return []}
  }});
  const desktop=sessionHost.desktop={windows:[chat],current:0,root:document.body,
    launch(app,title,recordContext,beside){
      if(app!=='weather'||!recordContext.assistantForecast||beside!==chat)throw Error('Bad launch');
      const w={id:2,app,workspace:0,recordContext};
      this.windows.push(w);
      const commands=registry.scope({appId:app,windowId:'2',owner:'member',isOpen:()=>this.windows.includes(w)});
      const view=mount({w,commands,signal:life.signal,storage:{signedInSubject:()=>null},
        location:{watch(){window.locationRequested=true;}}});
      view.element.style.cssText='height:680px;width:960px;display:block';
      document.body.append(view.element);
      return w;
    }};
  dispatch=sessionHost.assistantCommands(async()=>({...policy,key:policy.revision}));
  bar=chatAssistantBar(sessionHost,ctx,()=>true,'ai-chat',async()=>({thread}));
  document.body.prepend(bar);
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page=browser.new_page(service_workers='block')
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    def serve(route):
        path=route.request.url.removeprefix(origin)
        if not path:
            return route.fulfill(content_type='text/html',body='<body></body>')
        assets={'registry.mjs':root.parent/'runtime/active-system/assets/desktop/command-registry.mjs',
                'dist/pohoda.mjs':weather/'dist/pohoda.mjs',
                'weather-locations.mjs':root.parents[1]/'assembly/viewer/weather-locations.mjs'}
        if path in assets:
            return route.fulfill(content_type='text/javascript',path=assets[path])
        errors.append(path)
        return route.abort()
    page.route('**/*',serve)
    page.goto(origin)
    page.add_script_tag(path=root/'active-system/desktop-apps.js')
    page.add_script_tag(content=setup)
    page.evaluate(mount)
    assert page.evaluate("dispatch('list',null,context)") is None
    page.evaluate("policy.applications=true")
    def begin(city):
        page.evaluate("""async city=>{
          const list=await dispatch('list',null,context);
          window.pending=dispatch('execute',{id:list.id,index:list.commands.findIndex(c=>c.id==='forecast'),args:{city}},context);
        }""",city)
    begin('Portland')
    approve=page.get_by_role('button',name='Get forecast')
    expect(approve).to_be_visible()
    approve.evaluate('button=>button.click()')
    assert page.evaluate("sessionHost.desktop.windows.length===1&&!queries.length")
    page.get_by_text('Cancel',exact=True).last.click()
    assert page.evaluate("pending")['error']
    assert page.evaluate("sessionHost.desktop.windows.length===1&&!queries.length")
    begin('Portland')
    approve.click()
    assert page.evaluate('pending')=={'choices':['Portland, Oregon, US','Portland, Maine, US']}
    assert page.evaluate("queries.length===1&&!visits.length&&!window.locationRequested")
    page.evaluate("()=>{window.direct=bar.runCommand('/weather Portland, Maine')}")
    approve.click()
    page.evaluate('direct')
    expect(page.locator('.chat-assistant-bar')).to_contain_text('Portland, Maine')
    expect(page.locator('.place-pill .place-name')).to_have_text('Portland, Maine')
    assert page.evaluate('visits.length===1&&sessionHost.desktop.windows.length===2')
    begin('Slow')
    approve.click()
    page.wait_for_function("typeof release==='function'")
    page.evaluate("window.dispatchEvent(new Event('webos:assistant-tools-changed'));release()")
    assert page.evaluate('pending') is None
    assert page.evaluate('window.stopped&&visits.length===1')
    assert not errors,errors
    browser.close()
    print('PASS lazy Weather, trusted approval, disambiguation, direct command reuse, revocation and no device access')
