"""Offline touchscreen checks for the account settings window and shared editor."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page(viewport={'width':390, 'height':844}, has_touch=True)
    page.set_default_timeout(3000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.abort())
    page.route('https://desktop.test/', lambda r: r.fulfill(content_type='text/html', body='<body></body>'))
    page.route('https://desktop.test/window.mjs', lambda r: r.fulfill(
        content_type='text/javascript', path=root / 'assistant.mjs'))
    page.goto('https://desktop.test/')
    page.add_script_tag(path=str(root / 'active-system/desktop-apps.js'))
    page.add_script_tag(content="""
      const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
      const textButton=(title,onclick)=>Object.assign(make('button','',title),{onclick});
      const stop=new AbortController(), session={}, settings={}, policies={}, calls=[];
      let owner=null, offline=false, pause=false, resume;
      let profile={name:'Original',instructions:''};
      const ctx={valid:()=>!!owner,files:{request:async(op,p)=>{
        calls.push(op);
        if (op==='assistant-read' && offline) throw Error('Disconnected');
        if (op==='assistant-profile') profile={name:p.name,instructions:p.instructions};
        if (op==='assistant-profile'||op==='assistant-read') return {revision:1,profile,memories:[],skills:{}};
        if (p.thread!=='default') throw Error('Unexpected thread');
        const app=p.resource;
        if (op==='assistant-options') return settings[app]||{preferences:true,search:true};
        if (op==='assistant-set-options') {
          const prior=settings[app]||{preferences:true,search:true};
          if(p.expected?.preferences!==prior.preferences || p.expected?.search!==prior.search)throw Error('Conflict');
          return settings[app]={preferences:p.preferences,search:p.search};
        }
        if (op==='assistant-tools') return policies[app]||{revision:'0',calculator:false,applications:false};
        if (op==='assistant-set-tools') {
          if (pause) await new Promise(resolve=>{resume=resolve;});
          if (p.revision!==(policies[app]?.revision||'0')) throw Error('Conflict');
          return policies[app]={revision:crypto.randomUUID(),calculator:p.calculator,applications:p.applications};
        }
        throw Error('Unexpected request');
      }}};
      const host={session:()=>session,signal:stop.signal,w:{ownerSub:'member'},ui:{make,textButton},
        assistantEditor,browserTools,storage:{signedInSubject:()=>owner,accountFileContext:async()=>ctx}};
    """)
    page.evaluate("""async()=>{
        const {mount}=await import('/window.mjs');
        let denied=false;
        try {mount(host);}catch(e){denied=e.message.includes('Sign in');}
        if(!denied || calls.length)throw Error('Guest access');
        owner='member';
        const view=mount(host);
        document.body.append(view.element);
        await view.ready;
    }""")
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not page.evaluate("calls.includes('assistant-tools')")
    refresh = page.get_by_role('button', name='Reload saved settings', exact=True)
    name = page.get_by_label('Assistant name')
    expect(name).to_have_value('Original')
    page.evaluate('offline=true')
    refresh.tap()
    expect(page.get_by_text('Disconnected')).to_be_visible()
    page.evaluate('offline=false')
    name.fill('Edited')
    page.get_by_text('Save profile').tap()
    expect(page.get_by_text('Saved for both chats.')).to_be_visible()
    ai = page.get_by_role('group', name='AI Chat')
    web = page.get_by_role('group', name='Open WebUI')
    ai.get_by_label('Search attachments').tap()
    expect(web.get_by_label('Search attachments')).to_be_checked()
    assert page.evaluate("settings['ai-chat']?.search===false")
    # Another window revoked use of saved information after this editor opened.
    page.evaluate("settings['open-webui']={preferences:false,search:true}")
    web.get_by_label('Search attachments').tap()
    expect(page.get_by_text('Unable to save Open WebUI', exact=False)).to_be_visible()
    assert page.evaluate("!settings['open-webui'].preferences && settings['open-webui'].search")
    refresh.tap()
    expect(web.get_by_label('Use profile')).not_to_be_checked()
    web.get_by_label('Search attachments').tap()
    assert page.evaluate("!settings['open-webui'].preferences && !settings['open-webui'].search")
    ai.get_by_text('Browser tools').tap()
    calc = ai.get_by_label('Allow Calculator')
    expect(calc).not_to_be_checked()
    page.evaluate('pause=true')
    calc.tap()
    expect(refresh).to_be_disabled()
    page.evaluate('pause=false;resume()')
    expect(refresh).to_be_enabled()
    expect(calc).to_be_checked()
    calc.tap()
    expect(calc).not_to_be_checked()
    assert not page.evaluate("policies['ai-chat'].calculator")
    page.evaluate("policies['ai-chat']={...policies['ai-chat'],revision:'changed'}")
    calc.tap()
    expect(ai.get_by_text('Reopen browser tools', exact=False)).to_be_visible()
    expect(calc).not_to_be_checked()
    ai.get_by_label('Search attachments').tap()
    expect(refresh).to_be_enabled()
    refresh.tap()
    expect(name).to_have_value('Edited')
    assert page.evaluate("profile.name==='Edited' && !policies['open-webui']")
    page.evaluate('stop.abort()')
    expect(name).to_have_count(0)
    assert not errors, errors
    browser.close()
    print('PASS standalone profile retry, independent defaults, tool grants, revocation and stale writes')
