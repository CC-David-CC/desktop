"""Offline desktop approvals against a real registry and controlled document lifetimes."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
runtime = Path(os.getenv('WEBOS_RUNTIME',root.parent/'runtime'))
origin = 'https://desktop.test/'
fixture = """
const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
const textButton=(text,onclick)=>Object.assign(make('button','',text),{onclick});
const notices=[],feedback=msg=>notices.push(msg);
const enabledApp=id=>['text','document-editor','spreadsheet'].includes(id);
let subject='member',session={public:{sub:subject,kind:'registered'}},policy={key:'first',applications:true},thread=new AbortController();
const chat={id:1,app:'ai-chat',ownerSub:subject,workspace:0},root=document.body;
const desktop={active:1,current:0,nextId:6,windows:[chat],root};
const host={w:chat,desktop,session:()=>session,storage:{signedInSubject:()=>subject},
  signal:new AbortController().signal,assistantCommands,ui:{confirm:confirmDesktop}};
const dispatch=host.assistantCommands(async()=>policy);
let registry,listing,response,afterCall=null;
const entries={},calls=[];
function register(id,app,path){
  const w={id,app,workspace:0,ownerSub:subject},state={path,edits:0,version:null,loaded:true,dirty:true};
  const item=entries[id]={w,state,controller:new AbortController()};
  desktop.windows.push(w);
  if(app==='document-editor')w.documentEditor=state;
  if(app==='spreadsheet')w.spreadsheet=state;
  const win=make('section');win.dataset.window=id;root.append(win);
  item.view=win.appView={lifecycle:{snapshot:()=>({revision:state.edits,dirty:state.dirty,pending:!state.loaded})},
    inspect:async()=>({...state})};
  const commands=registry.scope({windowId:String(id),appId:app,owner:subject,isOpen:()=>desktop.windows.includes(w),guardDocumentResults:true});
  item.bind=()=>commands.bindDocument(()=>state.loaded?item.controller.signal:null);
  item.unbind=item.bind();
  item.switchTo=path=>{item.controller.abort();item.controller=new AbortController();state.path=path;state.edits++;};
  for(const command of app==='document-editor'?['inspect','append-paragraph']:app==='spreadsheet'?['inspect','set-cell','read-cell']:['inspect-document','review-save-copy','unsupported']){
    commands.register({id:command,description:'A document command'},args=>{
      calls.push({id,command,args});
      const reply=app==='spreadsheet'&&command==='inspect'?
        {path:state.path,revision:state.edits,sheets:[{index:0,name:'July <&> sales'}]}:
        command==='review-save-copy'?{committed:true,path:'private destination'}:{text:'private '+id};
      if(command==='append-paragraph'||command==='set-cell')state.edits++;
      if(command==='review-save-copy')item.switchTo('private destination');
      if(afterCall){const f=afterCall;afterCall=null;queueMicrotask(f);}
      return reply;
    });
  }
}
let turn='b'.repeat(32);
const blankContext=()=>({signal:thread.signal,turn});
const freshDispatch=()=>host.assistantCommands(async()=>policy);
const replayList=(app='spreadsheet')=>freshDispatch()('list',{explicitBlank:app,turn},blankContext());
async function blankList(explicitBlank){
  turn=crypto.randomUUID().replaceAll('-','');
  listing=await dispatch('list',{turn,explicitBlank},blankContext());
  return listing;
}
function blankRun(extra={}){
  response=dispatch('execute',{id:listing.id,index:0,args:{},turn,explicitBlank:listing.commands[0].appId,...extra},blankContext());
}
desktop.launch=(app,title,record,parent)=>{
  if(title!==undefined||record!==undefined||parent!==chat)throw Error('Unexpected launch context');
  const id=desktop.nextId++;
  register(id,app,app==='spreadsheet'?'/Untitled.codisheet':'/Untitled.codidoc');
  entries[id].state.dirty=false;
  const win=root.querySelector('[data-window="'+id+'"]');
  win.innerHTML=app==='spreadsheet'?'<table class="spreadsheet-grid"><tr><td data-x="0" data-y="0">A</td></tr></table>':
    '<div class="ProseMirror" contenteditable="true">Edit</div>';
  return entries[id].w;
};
async function discover(){
  listing=await dispatch('list',null,{signal:thread.signal});
  if(listing&&listing.documentConsent!==1)throw Error('Missing consent capability');
  if(/Beacon|Secret|July|documentToken|Untitled|private|path/.test(JSON.stringify(listing)))throw Error('Private metadata in list');
  return listing?.commands.map(x=>[x.windowId,x.id]);
}
function run(id,command,args={}){
  const index=listing.commands.findIndex(x=>x.windowId===String(id)&&x.id===command);
  if(index<0)throw Error('No offered command');
  response=dispatch('execute',{id:listing.id,index,args},{signal:thread.signal});
}
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    for app,width in [('ai-chat',1366),('open-webui',390)]:
        page=browser.new_page(viewport={'width':width,'height':740},has_touch=width==390,service_workers='block')
        page.set_default_timeout(4000)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.route('**/*',lambda r:r.fulfill(content_type='text/html',body='<body></body>') if r.request.url==origin else r.abort())
        page.route(origin+'registry.mjs',lambda r:r.fulfill(path=runtime/'active-system/assets/desktop/command-registry.mjs',content_type='text/javascript'))
        page.goto(origin)
        page.add_style_tag(path=str(root/'active-system/style.css'))
        page.add_script_tag(path=str(root/'active-system/desktop-apps.js'))
        page.add_script_tag(content=fixture)
        js=page.evaluate
        js("""async app=>{
          chat.app=app;
          const {createCommandRegistry}=await import('/registry.mjs');
          registry=window.codiDesktopCommands=createCommandRegistry({currentSession:()=>session,currentSubject:()=>subject});
        }""",app)
        dialog=page.locator('dialog[open]')
        def stale():
            result=js('response')
            assert result is None or 'error' in result,result
            expect(dialog).to_have_count(0)
        assert not js("dispatch('list',{turn},blankContext())")
        assert not js("blankList('text')")
        assert not js("dispatch('list',{turn,explicitBlank:'spreadsheet',args:{path:'Secret'}},blankContext())")
        assert not js("policy.applications=false;blankList('document-editor')")
        js('policy.applications=true')
        assert not js("replayList()")
        # Reserve once even if the list never reaches the caller, a separate
        # dispatcher races it or a session changes and the old one is restored.
        assert js("blankList('spreadsheet')")
        assert not js("replayList('document-editor')")
        assert js("""async()=>{
          const reply=await freshDispatch()('execute',{id:listing.id,index:0,args:{},turn,
            explicitBlank:'spreadsheet'},blankContext());
          return !!reply?.error;
        }""")
        assert not js("replayList()")
        assert js('''async()=>{
          const original=session;
          session={public:{...original.public}};
          try{return !!await replayList();}finally{session=original;}
        }''')
        assert not js("replayList()")
        assert js('''async()=>{
          const lost=turn;
          for(let i=0;i<70;i++)if(!await blankList('document-editor'))return false;
          turn=lost;
          return !await replayList();
        }''')
        assert js('''async()=>{
          const first=blankList('spreadsheet'),second=replayList();
          return !!await first&&!await second;
        }''')
        js("thread.abort();thread=new AbortController();blankRun()")
        stale()
        assert not js("replayList()")
        assert js("blankList('spreadsheet')")
        js("window.dispatchEvent(new Event('webos:assistant-tools-changed'));blankRun()")
        stale()
        assert not js("replayList()")
        assert js("blankList('document-editor')")
        js("performance.now=()=>Number.MAX_SAFE_INTEGER;blankRun()")
        stale()
        js("delete performance.now")
        assert not js("replayList()")
        # Prune only expired turns, including at the session cap.
        assert js("""()=>{
          const testSession={};
          let now=0;
          performance.now=()=>now;
          try{
            if(!reserveBlankTurn(testSession,'first'))return false;
            now=61000;
            if(reserveBlankTurn(testSession,'first'))return false;
            for(let i=0;i<4095;i++)if(!reserveBlankTurn(testSession,i))return false;
            if(reserveBlankTurn(testSession,'overflow'))return false;
            now=7200000;
            return reserveBlankTurn(testSession,'first')&&!reserveBlankTurn(testSession,0)&&
              !reserveBlankTurn(testSession,'overflow');
          }finally{delete performance.now;}
        }""")
        # Registered commands cannot opt in to this reserved name.
        assert js('''async()=>{
          const old=window.codiDesktopCommands;
          window.codiDesktopCommands={list:()=>[{appId:chat.app,id:'new-blank',windowId:'1'}]};
          try{return !(await dispatch('list',null,blankContext()))?.commands.some(c=>c.id==='new-blank');}
          finally{window.codiDesktopCommands=old;}
        }''')
        print('PASS',app,'one list per session and turn, lost reply, concurrency, expiry and stale thread')
        for target,kind,wid in [('document-editor','document',6),('spreadsheet','workbook',7)]:
            discover_blank="blankList('"+target+"')"
            offer=js(discover_blank)
            assert len(offer['commands'])==1 and 'documentConsent' not in offer
            c=offer['commands'][0]
            assert (c['windowId'],c['appId'],c['id'])==('new',target,'new-blank')
            assert c['parameters']==dict(type='object',properties={},additionalProperties=False)
            for bad in ["args:{path:'Secret'}","args:{text:'insert'}","explicitBlank:'text'",
                        "explicitBlank:undefined","turn:'c'.repeat(32)","file:'other'"]:
                js('blankRun({'+bad+'})')
                stale()
                js('blankRun()')
                stale()
                assert not js("replayList()")
                assert js(discover_blank)
            js('blankRun()')
            approve_blank=dialog.get_by_role('button',name='Open blank '+kind,exact=True)
            expect(approve_blank).to_be_visible()
            assert not js("dispatch('list',{turn,explicitBlank:'spreadsheet'},blankContext())")
            approve_blank.evaluate('b=>b.click()')
            expect(dialog).to_be_visible()
            dialog.get_by_role('button',name='Cancel',exact=True).click()
            stale()
            js('blankRun()')
            stale()
            assert not js("replayList()")
            for interrupt,reset in [
                ("window.dispatchEvent(new Event('webos:assistant-tools-changed'))",""),
                ("thread.abort()","thread=new AbortController()"),
                ("desktop.active=42","desktop.active=1"),
                ("desktop.nextId++","desktop.nextId--"),
                ("desktop.current=1","desktop.current=0"),
                ("desktop.windows.push({app:'"+target+"',workspace:1,minimized:true})","desktop.windows.pop()"),
            ]:
                assert js(discover_blank)
                js('blankRun()')
                expect(approve_blank).to_be_visible()
                js(interrupt)
                stale()
                if reset:js(reset)
                assert not js("replayList()")
            assert js(discover_blank)
            js('blankRun()')
            expect(approve_blank).to_be_visible()
            js("policy.key+='x'")
            approve_blank.click()
            stale()
            assert not js("desktop.windows.some(w=>w.app==='"+target+"')")
            assert js(discover_blank)
            js('blankRun()')
            approve_blank.click()
            assert js('response')==dict(status='opened',appId=target,windowId=str(wid))
            js('window.previousBlank=listing;window.previousTurn=turn')
            assert not js(discover_blank)
            assert 'already open' in js('notices.at(-1)')
            assert js("calls.length===0")
            js("desktop.windows.at(-1).minimized=true")
            assert not js(discover_blank)
            js("desktop.windows.pop();listing=previousBlank;turn=previousTurn;blankRun()")
            stale()
            assert not js("dispatch('list',{turn,explicitBlank:'"+target+"'},blankContext())")
            assert js("desktop.windows.length===1")
            assert not js("replayList()")
        # Keep local phone navigation even when launch cannot be confirmed.
        if width==390:
            js("""()=>{
              window.originalLaunch=desktop.launch;
              desktop.singleApp=true;
              desktop.activateWindow=w=>{desktop.active=w.id};
              desktop.launch=(...args)=>{
                const w=originalLaunch(...args),state=w.documentEditor||w.spreadsheet;
                const node=root.querySelector('[data-window="'+w.id+'"]');
                const bar=make('div','window-caption');
                bar.append(make('div','window-controls'));node.prepend(bar);
                desktop.active=w.id;
                state.loaded=false;
                return w;
              };
            }""")
            back=page.get_by_role('button',name='Back to chat')
            for target,kind in [('document-editor','document'),('spreadsheet','workbook')]:
                assert js("blankList('"+target+"')")
                js("""()=>{
                  window.command=new AbortController();
                  window.navigation=new AbortController();
                  window.confirmedRequest={id:listing.id,index:0,args:{},turn,explicitBlank:listing.commands[0].appId};
                  response=dispatch('execute',confirmedRequest,
                    {turn,signal:command.signal,navigationSignal:navigation.signal});
                }""")
                dialog.get_by_role('button',name='Open blank '+kind,exact=True).tap()
                expect(back).to_be_visible()
                js('()=>{const w=desktop.windows.at(-1);(w.documentEditor||w.spreadsheet).loaded=true}')
                assert js('response')['status']=='opened'
                js('command.abort()')
                assert js("dispatch('execute',confirmedRequest,blankContext())").get('error')
                expect(back).to_be_visible()
                back.tap()
                assert js('desktop.active===chat.id')
                js('navigation.abort()')
                expect(back).to_have_count(0)
                js("""()=>{
                  const w=desktop.windows.pop();
                  root.querySelector('[data-window="'+w.id+'"]').remove();
                }""")
            for cause in ['typing','delayed','revoked','changed','workspace','closed']:
                assert js("blankList('document-editor')")
                js('blankRun()')
                dialog.get_by_role('button',name='Open blank document',exact=True).tap()
                expect(back).to_be_visible()
                if cause=='typing':
                    js("""()=>{
                        const w=desktop.windows.at(-1);
                        Object.assign(w.documentEditor,{loaded:true,dirty:true,edits:1});
                        const target=document.querySelector('[data-window="'+w.id+'"] .ProseMirror');
                        target.textContent='Manual edit';target.dispatchEvent(new Event('input'));
                    }""")
                elif cause=='delayed':
                    js('performance.now=()=>Number.MAX_SAFE_INTEGER')
                elif cause=='revoked':
                    js("window.dispatchEvent(new Event('webos:assistant-tools-changed'))")
                elif cause=='changed':
                    js('thread.abort();thread=new AbortController()')
                elif cause=='workspace':
                    js("desktop.current=1;document.querySelector('.window-caption').parentNode.hidden=true")
                else:
                    js('desktop.windows.shift();root.append(make("hr"))')
                stale()
                js('delete performance.now')
                assert not js("replayList()")
                if cause in ('typing','delayed'):
                    js('desktop.windows.at(-1).documentEditor.loaded=true')
                    back.evaluate('b=>b.click()')
                    assert js('desktop.active!==chat.id')
                    back.tap()
                    assert js('desktop.active===chat.id')
                    if cause=='typing':
                        assert js("document.querySelector('.window-caption').parentNode.querySelector('.ProseMirror').textContent")=='Manual edit'
                else:
                    expect(page.locator('.window-caption button')).to_have_count(0)
                js("""()=>{
                  const w=desktop.windows.pop();
                  root.querySelector('[data-window="'+w.id+'"]').remove();
                  desktop.active=chat.id;desktop.current=0;
                  if(!desktop.windows.includes(chat))desktop.windows.push(chat);
                }""")
            js("desktop.launch=originalLaunch;desktop.singleApp=false")
            print('PASS',app,'early typing and delayed readiness retain local return, stale navigation retires')
        # A manual close during mount must suppress the pending result.
        # Replaying the approved request cannot open a replacement.
        prior_id=js('desktop.nextId')
        js("""()=>{
          const launch=desktop.launch;
          desktop.launch=(...args)=>{
            const w=launch(...args);
            w.documentEditor.loaded=false;
            queueMicrotask(()=>desktop.windows.pop());
            return w;
          };
        }""")
        assert js("blankList('document-editor')")
        js('blankRun()')
        dialog.get_by_role('button',name='Open blank document',exact=True).click()
        stale()
        js('blankRun()')
        stale()
        assert js("desktop.windows.length===1 && desktop.nextId")==prior_id+1
        js("""()=>{
          register(2,'document-editor','/Beacon.codidoc');
          register(3,'document-editor','/Beacon.codidoc');
          register(4,'spreadsheet','/Untitled.codisheet');
          register(5,'text',null);
        }""")
        print('PASS',app,width,'explicit blank launch, replay, cancellation, closed-only and permission guards')
        def approve():
            dialog.get_by_role('button',name='Run',exact=True).click()
            return js('response')
        assert len(js('discover()'))==9
        js("entries[2].switchTo('/Secret.codidoc'); run(2,'inspect')")
        stale()
        js("entries[2].switchTo('/Beacon.codidoc'); run(2,'inspect')")
        stale()
        assert js('calls.length')==0
        js("run(3,'inspect',{limit:15})")
        expect(dialog).to_contain_text('/Beacon.codidoc')
        expect(dialog).to_contain_text('Window 3')
        expect(dialog).to_contain_text('15 characters')
        expect(dialog).to_contain_text('Unsaved')
        expect(dialog.locator('pre')).to_be_hidden()
        dialog.locator('summary').click()
        expect(dialog.locator('pre')).to_contain_text('inspect')
        js("document.querySelector('dialog .codi-confirm-actions button:last-child').click()")
        assert js('calls.length')==0
        assert approve()=={'text':'private 3'}
        js("run(3,'inspect')")
        dialog.wait_for()
        js('entries[3].state.edits++')
        stale()
        assert js('calls.length')==1
        js("run(3,'append-paragraph',{revision:1,text:'<b>Literal</b> & more'})")
        expect(dialog).to_contain_text('<b>Literal</b> & more')
        expect(dialog.locator('b')).to_have_count(0)
        dialog.get_by_role('button',name='Cancel').click()
        stale()
        assert js('calls.length')==1
        js("run(3,'append-paragraph',{revision:1,text:'literal new paragraph'})")
        assert approve()=={'text':'private 3'}
        js("run(3,'inspect')")
        dialog.wait_for()
        js("entries[3].switchTo('/Secret.codidoc')")
        stale()
        assert js('calls.length')==2
        js("run(4,'set-cell',{sheet:0,column:26,row:1,value:'=SUM(A1:B1)',revision:0})")
        for label in ['Untitled.codisheet','July <&> sales','AA2','=SUM(A1:B1)','New formula']:
            expect(dialog).to_contain_text(label)
        assert js("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth")
        assert approve()=={'text':'private 4'}
        js("run(4,'read-cell',{sheet:0,column:0,row:0,revision:0})")
        stale()
        js("run(4,'read-cell',{sheet:0,column:0,row:0,revision:1})")
        dialog.wait_for()
        js("policy.applications=false;window.dispatchEvent(new Event('webos:assistant-tools-changed'))")
        stale()
        assert not js("calls.some(c=>c.command==='read-cell')")
        js("policy.applications=true;entries[2].unbind()")
        assert all(id!='2' for id,cmd in js('discover()'))
        js("run(5,'review-save-copy',{editToken:'editor-private-token'})")
        expect(dialog).to_contain_text('Untitled document')
        expect(dialog).not_to_contain_text('editor-private-token')
        assert approve()=={'committed':True}
        js("run(5,'inspect-document')")
        stale()
        js("entries[2].bind();entries[2].state.loaded=false")
        assert all(id!='2' for id,cmd in js('discover()'))
        js("entries[2].state.loaded=true")
        js("discover()")
        js("afterCall=()=>entries[2].switchTo('/Secret.codidoc');run(2,'inspect')")
        assert approve() is None
        js("run(3,'inspect')")
        dialog.wait_for()
        js("thread.abort()")
        stale()
        assert not errors,errors
        print('PASS',app,width,'approval, exact document lifetime, stale result, edit, cancellation and copy')
        page.close()
    browser.close()
