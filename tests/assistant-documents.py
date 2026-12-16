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
const enabledApp=id=>['text','document-editor','spreadsheet'].includes(id);
let subject='member',session={},policy={key:'first',applications:true},thread=new AbortController();
const chat={id:1,app:'ai-chat',ownerSub:subject,workspace:0},root=document.body;
const desktop={active:1,current:0,windows:[chat],root};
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
          register(2,'document-editor','/Beacon.codidoc');
          register(3,'document-editor','/Beacon.codidoc');
          register(4,'spreadsheet','/Untitled.codisheet');
          register(5,'text',null);
        }""",app)
        dialog=page.locator('dialog[open]')
        def approve():
            dialog.get_by_role('button',name='Run',exact=True).click()
            return js('response')
        def stale():
            result=js('response')
            assert result is None or 'error' in result,result
            expect(dialog).to_have_count(0)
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
