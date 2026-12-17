"""Sealed Chromium checks for the shared chat layout, privacy and permission scopes."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1] / 'active-system'
TEST = 'https://desktop.test/'
FIXTURE = """
const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
const textButton=(label,handler,cls='')=>{
  const button=make('button',cls,label);
  button.type='button';
  button.setAttribute('aria-label',label);
  button.addEventListener('click',handler);
  return button;
};
const viewerProfile={backgroundTools:['ffmpeg']};
const applicationIds={Weather:'weather','Open WebUI':'open-webui','AI Chat':'ai-chat',
  FFmpeg:'ffmpeg',Toggle:'toggle',WordCraft:'wordcraft',Placeholder:'placeholder'};
const desktopMenu=[{name:'Weather'},{name:'Office',children:[
  {name:'Open WebUI'},{name:'AI Chat'},{name:'WordCraft'},{name:'Weather'}]},
  {name:'FFmpeg'},{name:'Placeholder',disabled:true},{name:'Toggle',action:()=>{}},{separator:true}];
const visibleMenuEntries=x=>x,enabledApp=()=>true,menuDisabledTitle=()=>false,applicationName=(_,title)=>title;
const hostStop=new AbortController(), events=[], writes=[], requests=[], launches=[];
const host={signal:hostStop.signal,desktop:{launch:id=>launches.push(id)},w:{}};
const element=make('div','window-content'), frame=make('iframe');
element.style.cssText='display:flex;flex-direction:column;height:100%;overflow:hidden;padding:0';
frame.style.cssText='width:100%;height:100%;flex:1;min-height:0;border:0';
const resource=location.hash.slice(1);
let count=0, shown, offline=false, delay, resume, invalid=false, unmounted=false, highlights=0;
const valid=()=>!unmounted && !host.signal.aborted;
const scopes={}, A=crypto.randomUUID(), B=crypto.randomUUID();
const get=key=>scopes[key]??={
  options:{preferences:true,search:true},tools:{calculator:false,applications:false,revision:'0'}
};
const ctx={files:{request:async(op,p)=>{
  if(p.resource!==resource)throw Error('Wrong client');
  requests.push(op);
  if(op==='assistant-read')return {profile:{name:'Demo',instructions:''},memories:[],skills:{}};
  if(!p.thread)throw Error('No scope');
  const scope=get(p.thread);
  const group=op.endsWith('options')?'options':'tools';
  const data={...scope[group]};
  if(delay===op){
    delay=null;
    await new Promise(resolve=>resume=resolve);
    resume=null;
  }
  if(offline)throw Error('Disconnected');
  if(op.startsWith('assistant-set-')){
    if(group==='tools' && p.revision!==scope.tools.revision)throw Error('Stale revision');
    if(group==='options' && (p.expected?.search!==scope.options.search ||
       p.expected?.preferences!==scope.options.preferences))throw Error('Stale context');
    writes.push([p.thread,group]);
    for(const k of Object.keys(data))data[k]=k==='revision'?crypto.randomUUID():p[k];
    scope[group]={...data};
  }
  return data;
}}};
const bar=chatAssistantBar(host,ctx,valid,resource,options=>{
  if(!options?.settingsOnly)highlights++;
  return invalid?{}:{thread:shown};
});
const meter=make('details'), status=make('div'), cost=make('summary','','Chat cost');
meter.append(cost);
frame.addEventListener('load',()=>count++);
element.append(bar);
if(resource==='ai-chat')element.append(meter,status);
element.append(frame);
document.body.append(element);
frame.contentDocument.body.innerHTML='<textarea aria-label="Message">Unsent</textarea>';
bar.attachLayout(element,frame);
const add=textButton('Add a document',()=>bar.closeMenu());
const names=make('bdi','','Itinerary.docx');
bar.sources.append(add,names);
bar.sources.addEventListener('webos:sources-refresh',()=>events.push('files'));
bar.setSourceCount(1);
bar.contextReady();
function navigate(to){
  shown=to;
  bar.clearContext();
  bar.contextReady();
}
"""


def check(browser, client, width):
    page = browser.new_page(viewport={'width': width, 'height': 820}, has_touch=True)
    page.set_default_timeout(3000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.abort())
    page.route(TEST, lambda r: r.fulfill(content_type='text/html', body='<!doctype html><body></body>'))
    page.goto(TEST + '#' + client)
    page.add_style_tag(path=str(ROOT / 'style.css'))
    page.add_script_tag(path=str(ROOT / 'desktop-apps.js'))
    page.add_script_tag(content=FIXTURE)
    run = page.evaluate
    other = ('ai-chat', 'AI Chat') if client == 'open-webui' else ('open-webui', 'Open WebUI')
    labels = run('bar.launchApps()')
    assert labels == [{'id': other[0], 'name': other[1]}, {'id': 'weather', 'name': 'Weather'},
                      {'id': 'wordcraft', 'name': 'WordCraft', 'hint': 'Live text editing'}]
    assert run('launches') == [] and run('highlights') == 0
    run("bar.runCommand('/open ' + resource)")
    run("bar.runCommand('/open FFmpeg')")
    assert not page.locator('dialog[open]').count()
    menu = page.locator('.chat-menu-panel')
    switch = lambda name: menu.get_by_role('switch', name=name, exact=True)
    button = lambda name: page.get_by_role('button', name=name, exact=True)
    search = switch('OpenViking search')
    preferences = switch('Saved information')
    apps = switch('Ask to use apps')
    calc = switch('Calculator')
    scope = page.locator('.chat-menu-scope')
    toggle = button('Sources and tools')
    narrow = width < 980
    if narrow:
        expect(menu).to_be_hidden()
        expect(toggle).to_have_attribute('aria-expanded', 'false')
        expect(page.locator('.chat-menu-count')).to_have_text('1 file')
        assert run('requests') == []
        toggle.tap()
        expect(button('Close')).to_be_focused()
        expect(menu).to_have_attribute('role', 'dialog')
        assert run('frame.inert && (resource!=="ai-chat" || meter.inert)')
        page.keyboard.press('Shift+Tab')
        expect(button('Open')).to_be_focused()
        page.keyboard.press('Tab')
        expect(button('Close')).to_be_focused()
        button('Refresh').click()
        expect(button('Refresh')).to_be_enabled()
        expect(button('Refresh')).to_be_focused()
        page.keyboard.press('Escape')
        expect(toggle).to_be_focused()
        assert run('!frame.inert && !meter.inert')
        toggle.click()
    else:
        expect(menu).to_be_visible()
        expect(toggle).to_be_hidden()
        assert run('frame.offsetWidth>=660 && frame.getBoundingClientRect().right<=bar.getBoundingClientRect().left')
        assert not run('frame.inert')
    expect(scope).to_have_text(('Open WebUI' if client == 'open-webui' else 'AI Chat')+' defaults')
    expect(search).to_be_checked()
    expect(preferences).to_be_checked()
    expect(calc).not_to_be_checked()
    expect(apps).not_to_be_checked()
    assert run('!highlights && !requests.includes("assistant-read")')
    assert run('bar.scrollWidth<=bar.clientWidth && frame.offsetHeight>=650')
    assert menu.evaluate('(n)=>n.scrollWidth<=n.clientWidth && n.getBoundingClientRect().right<=innerWidth')
    if client == 'ai-chat':
        expect(page.locator('summary')).to_have_text('Chat cost')
    if os.getenv('SIDEBAR_PROOF'):
        page.screenshot(path=str(Path(os.environ['SIDEBAR_PROOF']) / f'{client}-{width}.png'))
    button('Tools').click()
    expect(calc).to_be_in_viewport()
    button('Settings').click()
    expect(search).to_be_in_viewport()
    button('Files').click()
    expect(button('Add a document')).to_be_in_viewport()

    # Never reparent or reload the chat when the layout changes.
    loads = run('count')
    button('Add a document').tap()
    if narrow:
        expect(menu).to_be_hidden()
        toggle.click()
    else:
        expect(menu).to_be_visible()
    search.click()
    expect(search).not_to_be_checked()
    assert run('get("default").options.preferences && !get("default").options.search')
    calc.click()
    expect(calc).to_be_checked()
    assert run('get("default").tools.calculator && !get("default").tools.applications')
    run('navigate(A)')
    if narrow:
        expect(menu).to_be_hidden()
        toggle.click()
    expect(scope).to_have_text('This conversation only')
    expect(calc).not_to_be_checked()
    expect(search).to_be_checked()
    apps.click()
    expect(apps).to_be_checked()
    apps.click()
    preferences.click()
    assert run('!get(A).tools.applications && !get(A).options.preferences && get("default").options.preferences')
    assert run('writes.map(x=>x[0]).join()===["default","default",A,A,A].join()')
    assert not run('highlights')
    for w, h in [(1140,820), (320,568), (640,325), (1090,750)]:
        page.set_viewport_size({'width': w, 'height': h})
        if w < 980:
            expect(toggle).to_be_visible()
            expect(menu).to_be_hidden()
            toggle.tap()
            expect(menu).to_be_visible()
            if w > 360:
                page.locator('.chat-menu-backdrop').click(position={'x':5,'y':80})
            else:
                button('Close').tap()
            expect(menu).to_be_hidden()
        else:
            expect(toggle).to_be_hidden()
            expect(menu).to_have_attribute('role','complementary')
            expect(menu).to_be_visible()
            expect(preferences).not_to_be_checked()
    assert run('frame.contentDocument.querySelector("textarea").value') == 'Unsent'
    assert run('count') == loads
    button('Hide').click()
    expect(toggle).to_be_visible()
    run('bar.setSourceCount(null)')
    expect(page.locator('.chat-menu-count')).to_be_empty()
    run("bar.setSourceCount(null,'checking')")
    expect(page.locator('.chat-menu-count')).to_have_text('Checking…')
    run("bar.setSourceCount(0,'shared')")
    expect(page.locator('.chat-menu-count')).to_have_text('0 shared')
    run('bar.setSourceCount(2)')
    expect(page.locator('.chat-menu-count')).to_have_text('2 files')
    toggle.click()
    expect(menu).to_be_visible()
    assert run('events.length>=2')

    # An older read or consent operation must not survive a thread change,
    # including navigation back to the same URL.
    run('delay="assistant-tools"')
    button('Refresh').click()
    page.wait_for_function('!!resume')
    run('navigate(B); get(A).options.preferences=true; navigate(A)')
    expect(preferences).to_be_checked()
    run('resume()')
    expect(preferences).to_be_checked()
    run('delay="assistant-options"')
    preferences.click()
    page.wait_for_function('!!resume')
    run('navigate(B); navigate(A); resume()')
    expect(preferences).to_be_checked()
    assert run('writes.length') == 5
    run('delay="assistant-set-tools"')
    apps.click()
    page.wait_for_function('!!resume')
    run('navigate(B); resume()')
    expect(scope).to_have_text('This conversation only')
    expect(apps).not_to_be_checked()
    assert run('get(A).tools.applications && !get(B).tools.applications')
    assert 'is on' not in menu.inner_text()

    # Disconnected, ambiguous and stale choices must be recoverable without
    # accidentally writing defaults or overwriting the other editor's choice.
    for setup in ['offline=true','invalid=true','shown="00000000-0000-0000-0000-000000000000"','shown="bad"']:
        run(setup)
        button('Refresh').click()
        expect(scope).to_have_text('Settings unavailable')
        expect(search).to_be_disabled()
        expect(calc).to_be_disabled()
        run('shown=B; invalid=false; offline=false')
        button('Refresh').click()
        expect(calc).to_be_enabled()
    for change, control in [('get(B).options.preferences=false', search),
                            ('get(B).tools.revision="updated"', calc)]:
        run(change)
        control.click()
        expect(page.locator('.chat-menu-status')).to_contain_text('Could not confirm')
        expect(control).to_be_disabled()
        button('Refresh').click()
        expect(control).to_be_enabled()
    assert run('writes.length') == 6
    run('get(B).options.preferences=true; window.dispatchEvent(new Event("webos:assistant-options-changed"))')
    expect(preferences).to_be_checked()
    run('get(B).tools.calculator=true; window.dispatchEvent(new Event("webos:assistant-tools-changed"))')
    expect(calc).to_be_checked()
    button('Assistant').click()
    dialog = page.locator('dialog[open]')
    expect(dialog).to_contain_text('Assistant for both chats')
    assert run('highlights') > 0
    run('get(B).options.preferences=false')
    dialog.get_by_label('Search attached documents').click()
    expect(dialog.get_by_role('status').first).to_contain_text('Could not verify')
    assert run('!get(B).options.preferences && get(B).options.search && writes.length===6')
    run('navigate(A)')
    expect(dialog).to_have_count(0)
    button('Assistant').click()
    dialog.get_by_label('Search attached documents').click()
    expect(search).not_to_be_checked()
    assert run('!get(A).options.search && writes.length===7')
    dialog.get_by_role('button', name='Close').click()

    # Reopening while an old read is pending must recheck values saved
    # elsewhere, even when the menu was hidden during the notification.
    for item, field, ctrl in [('options', 'preferences', preferences), ('tools', 'applications', apps)]:
        run(f'delay="assistant-{item}"')
        button('Refresh').click()
        page.wait_for_function('!!resume')
        button('Hide').click()
        run(f'get(A).{item}.{field}=false; window.dispatchEvent(new Event("webos:assistant-{item}-changed"))')
        toggle.click()
        run('resume()')
        expect(ctrl).to_be_enabled()
        expect(ctrl).not_to_be_checked()
        run(f'delay="assistant-set-{item}"')
        ctrl.click()
        page.wait_for_function('!!resume')
        run('navigate(B); navigate(A)')
        expect(ctrl).to_be_enabled()
        expect(ctrl).not_to_be_checked()
        run('resume()')
        expect(ctrl).to_be_checked()
        assert run(f'get(A).{item}.{field}')
    page.get_by_role('combobox', name='App name').fill('Weather')
    button('Open').click()
    expect(dialog).to_contain_text('Open Weather?')
    run('navigate(B)')
    expect(dialog).to_have_count(0)
    assert run('launches') == []
    expect(page.get_by_role('combobox', name='App name')).to_have_value('')
    # An app whose title begins with "Open" must keep its full name.
    page.evaluate("title => { void bar.runCommand('/open ' + title); }", other[1])
    expect(dialog).to_contain_text('Open ' + other[1] + '?')
    dialog.get_by_role('button', name='Open', exact=True).click()
    assert run('launches') == [other[0]]
    page.set_viewport_size({'width': 390, 'height': 760})
    toggle.click()
    expect(menu).to_be_visible()
    run('hostStop.abort()')
    assert run('bar.launchApps()') == []
    assert run('!frame.inert && !bar.sources.childElementCount && !meter.inert')
    assert not errors, errors
    page.close()
    print(client, width, 'passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        for app in ['open-webui', 'ai-chat']:
            for size in [1280, 390]:
                check(browser, app, size)
        browser.close()
