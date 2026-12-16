"""Offline Chromium regression for the desktop's shared command dispatcher."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', lambda r: r.fulfill(content_type='text/html', body='<body></body>'))
    page.goto('https://desktop.test/')
    page.add_script_tag(path=str(root / 'active-system/desktop-apps.js'))
    page.add_script_tag(content="""
      const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
      const textButton=(text,onclick)=>Object.assign(make('button','',text),{onclick});
      const enabledApp=id=>id==='calculator',windowHasChanges=w=>!!w.dirty;
      const check=(test,label)=>{if(!test)throw Error(label);};
      function fixture(){
        const chat={id:1,app:'ai-chat',ownerSub:'member'},session={},controller=new AbortController();
        const desktop={root:document.body,windows:[chat],launch(app){
          const w={id:this.windows.length+1,app};
          this.windows.push(w);
          const element=make('section');element.dataset.window=w.id;document.body.append(element);
          w.element=element;
          return w;
        }, async requestWindowClose(w){
          f.closed.push(w);
          if(!w.veto)this.windows=this.windows.filter(item=>item!==w);
        }};
        const f={desktop,controller,session,closed:[],entries:[],calls:[],approvals:[],
          context:{signal:controller.signal},policy:{key:'a',calculator:true,applications:false}};
        window.codiDesktopCommands={
          list:()=>f.entries,execute:async input=>{f.calls.push(input);return f.result??42;}
        };
        f.register=(w,id='calculate',documentToken)=>f.entries.push({
          windowId:String(w.id),id,appId:w.app,documentToken,parameters:{},description:'test'
        });
        const host={desktop,w:chat,session:()=>session,storage:{signedInSubject:()=>'member'},
          signal:new AbortController().signal,assistantCommands,ui:{confirm:async (msg,options)=>{
            f.approvals.push(options);return f.approved;
          }}};
        const dispatch=host.assistantCommands(async()=>f.policy);
        f.list=()=>dispatch('list',null,f.context);
        f.run=(list,args={expression:'6*7'},index=0)=>dispatch('execute',{id:list.id,index,args},f.context);
        return f;
      }
    """)
    page.evaluate("""async()=>{
      const f=fixture();
      f.policy.calculator=false;
      check(!await f.list(),'default denial');
      f.policy.calculator=true;
      const first=await f.list();
      check(first.commands[0].id==='calculate'&&f.desktop.windows.length===1,'lazy discovery');
      const pending=f.run(first);
      setTimeout(()=>f.register(f.desktop.windows[1]),40);
      check(await pending===42&&f.calls[0].windowId==='2'&&!f.closed.length,'lazy exact target');
      check(await f.run(await f.list())===42&&f.desktop.windows.length===2,'reuse');
      f.policy.key='b';
      check(await f.run(first)===null&&f.calls.length===2,'stale list');
      const plot=fixture(),options=await plot.list();
      check(options.commands[1].id==='plot'&&options.commands[1].windowId==='new','idle plot');
      const attempt=plot.run(options,{expression:'sin(x)'},1);
      setTimeout(()=>plot.register(plot.desktop.windows[1],'plot'),40);
      check((await attempt).error&&plot.calls.length===0&&plot.approvals.length===1,'plot requires consent');
      const w=plot.desktop.launch('calculator');
      plot.entries=[];plot.register(w,'plot');
      plot.policy.applications=true;plot.policy.calculator=false;
      check(!await plot.list(),'application access cannot grant plot');
      plot.policy.calculator=true;plot.approved=true;
      check(await plot.run(await plot.list(),{expression:'sin(x)'})===42&&plot.calls[0].command==='plot','approved plot');
      const g=fixture(),offer=await g.list();
      g.register(g.desktop.launch('calculator'));
      check((await g.run(offer)).error&&!g.calls.length,'unrelated calculator');
      const h=fixture();
      h.policy={key:'a',applications:true};
      h.register(h.desktop.launch('text'),'read','secret');
      h.register(h.desktop.launch('spreadsheet'),'unknown','secret');
      h.register(h.desktop.launch('document-editor'),'inspect');
      check(!await h.list(),'unsupported or unguarded documents hidden');
      h.entries=[];
      h.register(h.desktop.launch('sample'),'read','secret');
      const list=await h.list();
      check(!('documentConsent' in list)&&!list.commands[0].documentToken,'hidden token, no consent capability');
      check((await h.run(list,{})).error&&!h.calls.length&&h.approvals[0].requireTrustedClick,'denial');
      h.approved=true;
      check(await h.run(list,{})===42&&h.calls[0].expectedDocumentToken==='secret','confirmed');
      h.entries[0].documentToken='different';
      check((await h.run(list,{})).error&&h.calls.length===1,'stale document');
      const i=fixture();
      i.register(i.desktop.launch('calculator'));
      i.result=new Promise(resolve=>setTimeout(()=>{i.policy.key='revoked';resolve(123);},20));
      check(await i.run(await i.list())===null,'suppressed revoked response');
    }""")
    for mode in ['cancel', 'veto', 'edited', 'touched', 'abort', 'dispatched']:
        page.evaluate("""async mode=>{
          window.f=fixture();
          f.result=new Promise(()=>{});
          f.pending=f.run(await f.list());
          f.mode=mode;
        }""", mode)
        page.wait_for_function('f.desktop.windows.length===2')
        page.evaluate("""()=>{
          const w=f.desktop.windows[1];
          if(f.mode==='veto')w.veto=true;
          if(f.mode==='edited')w.dirty=true;
          if(f.mode==='touched')w.element.dispatchEvent(new Event('input',{bubbles:true}));
          if(f.mode==='dispatched')f.register(w);
        }""")
        if mode == 'dispatched':
            page.wait_for_function('f.calls.length===1')
        if mode == 'abort':
            page.evaluate('f.controller.abort()')
        else:
            page.get_by_text('Cancel', exact=True).click()
        assert page.evaluate('f.pending') is None
        assert page.evaluate('f.closed.length') == int(mode in ['cancel','abort','veto'])
        assert page.evaluate('f.desktop.windows.length') == (1 if mode in ['cancel','abort'] else 2)
        assert not page.locator('.assistant-command-progress').count()
    page.evaluate("""async()=>{
      for(const app of ['ai-chat','open-webui']){
        document.body.replaceChildren();
        const f=fixture(),d=f.desktop,chat=d.windows[0],w=d.launch('image-editor');
        f.session.public={kind:'registered',sub:'member'};
        f.policy={key:'scope',applications:true};
        chat.app=app;chat.workspace=w.workspace=d.current=1;d.active=chat.id;
        d.singleApp=app==='open-webui';
        const render=()=>d.windows.forEach(win=>recordReviewVisibility(d,win));
        render();
        w.launchContext={path:'/private.png',owner:'member',storage:'mirror'};
        w.imageEditor={path:'/private.png',edits:0,dirty:false};
        w.element.appView={element:w.element,lifecycle:{snapshot:()=>({revision:1})}};
        const grant=new AbortController();
        f.context.turn='a'.repeat(32);
        f.context.guardSignal=grant.signal;
        f.register(w,'inspect','legacy');
        check(!await f.list(),'legacy image inspection must stay hidden');
        f.register(w,'inspect-size-v1','binding');
        const list=await f.list();
        check(list.commands.length===1&&!JSON.stringify(list).includes('private'),'opaque offer');
        f.entries[1].documentToken='replacement';
        check((await f.run(list,{})).error&&!f.approvals.length,'no changed preview');
        for(const key of ['minimized','rolled','workspace']){
          const offer=await f.list(),previous=w[key];
          w[key]=key==='workspace'?2:true;render();
          check(!await f.list(),'hidden target');
          w[key]=previous;render();
          check((await f.run(offer,{})).error&&!f.approvals.length,'no restored grant');
        }
        const paused=await f.list();
        d.active=w.id;render();d.active=chat.id;render();
        check((await f.run(paused,{})).error&&!f.approvals.length,'chat left foreground');
        const before=await f.list();
        grant.abort();
        f.context.guardSignal=new AbortController().signal;
        check((await f.run(before,{})).error&&!f.approvals.length,'old turn');
        f.approved=true;
        f.result={width:420,height:30,dirty:true,path:'/private.png',fileNotice:'private'};
        const fresh=await f.list();
        const result=await f.run(fresh,{});
        check(result.width===420&&result.height===30&&result.dirty&&Object.keys(result).length===3,
          'strict metadata only');
        const review=f.approvals[0];
        check(review.requireTrustedClick&&review.review.rows[0][1]==='/private.png','local trusted preview');
        check((await f.run(fresh,{})).error&&f.approvals.length===1,'no replay');
        f.session.public.kind='anonymous';
        check(!await f.list(),'no guest sharing');
        f.controller.abort();
      }
    }""")
    assert not errors, errors
    browser.close()
    print('PASS lazy registration, reuse, stale targets, consent, revocation, cancellation and safe closure')
