"""Offline checks for the signed terminal's Desktop adapter and native command scope."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
runtime = Path(os.environ.get("WEBOS_RUNTIME",root.parent / "runtime"))
origin = 'https://desktop.test/'
fixture = r"""
const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
const textButton=(text,onclick)=>Object.assign(make('button','',text),{onclick});
const check=(test,label='check failed')=>{if(!test)throw Error(label)};
const feedback=()=>{};
const desktopMenu=[{children:[{name:'WordCraft'},{name:'Files'},{name:'qcodex'},{name:'Worker'},
  {name:'Off',disabled:true},{name:'Menu action',action:true},{name:'Unavailable'}]}];
const applicationIds={'WordCraft':'wordcraft',Files:'files',qcodex:'qcodex',Off:'off',
  'Menu action':'action',Worker:'worker',Unavailable:'absent'};
const viewerProfile={backgroundTools:['worker']};
const visibleMenuEntries=menu=>menu,applicationName=(id,name)=>name,menuDisabledTitle=()=>false;
const unavailable=new Set(['absent']),enabledApp=id=>!unavailable.has(id);
let currentSession={public:{kind:'registered',sub:'member'}};
const owner='member',signedInSubject=()=>currentSession?.public.sub;
const life=new AbortController(),{signal}=life;
const terminal={id:1,app:'qcodex',workspace:0,ownerSub:owner};
const launches=[];
const desktop={active:1,current:0,root:document.body,windows:[terminal],
  launch(app){launches.push(app);const w={id:100+launches.length,app,workspace:0};this.windows.push(w);return w;},
  accountFileLocation(){return null;},openAccountFile(){throw Error('unexpected launch')}};
recordReviewVisibility(desktop,terminal);
let sha='a'.repeat(64),calls=0,dialogs=0,versions=0;
const host={w:terminal,signal,desktop,session:()=>currentSession,ui:{confirm(){dialogs++;throw Error('unexpected dialog')}},
  storage:{signedInSubject,accountFileContext:async()=>({owner,valid:()=>true,
    files:{version:async()=>({sha256:versions++?sha:'b'.repeat(64)})}})}};
const accountRevision=value=>value.acceptedRevision?{acceptedRevision:value.acceptedRevision}:{};
let registry,api,red,blue,task,gate;
const arm=()=>{let release;const promise=new Promise(r=>{release=r});return {release,promise}};
const run=fn=>{task=fn().then(value=>({value}),e=>({error:e.message}))};
const link=()=>api.state().linked?.link;
const action=(l=link(),s=signal)=>api.run(l,'insert-text',{mode:'at-cursor',text:'X'},s);
const rejected=async f=>{let failed=false;try{await f()}catch{failed=true}check(failed,'expected rejection')};
function editor(id,path,app='wordcraft',account=owner,writer=false) {
  const w={id,ownerSub:account,workspace:0,app};
  const node=make('section','window');
  node.style.cssText='left:400px;top:20px;height:200px;width:320px';
  node.dataset.window=id;
  node.appView={element:node,signal};
  desktop.windows.push(w);
  document.body.append(node);
  const t={w,node,text:'',file:{path},version:1,life:new AbortController(),input:new EventTarget()};
  const control={w,signal};
  const scope=registry.scope({windowId:String(id),appId:app,owner:account,guardDocumentResults:true,isOpen:()=>desktop.windows.includes(w)});
  scope.bindDocument(()=>t.life.signal);
  const bridge={resource:()=>t.file,stamp:()=>scope.documentToken()+'-'+t.version,
    capture:async()=>{
      if(t.capturing){t.capturing.entered=true;await t.capturing.promise;}
      return {key:bridge.stamp(),stamp:'selection-'+(t.selection||0),dirty:false,
        documentId:id,resourceId:t.file.path,signal:t.life.signal};
    },
    review:async()=>{
      if(gate){gate.entered=true;await gate.promise;}
      if(t.reject){
        if(t.reject==='stale')t.selection=1;
        throw Error('private review detail');
      }
      return {path:t.file.path,dirty:false,review:{details:'Insert one word',rows:[],mutation:true}};
    },onInput:(handler,signal)=>t.input.addEventListener('change',handler,{signal})};
  if(writer){
    if(app==='pdfcraft'){t.actions=[];t.angles=[0,0,0];t.copies=[];}
    if(app==='deckcraft')t.actions=[];
    if(app==='solidcraft'){t.actions=[];t.distance=0;t.saved=[];}
    if(app==='gridcraft'){
      t.actions=[];
      for(const id of craftTools.gridcraft)
        scope.register({id,description:'Fixture workbook action'},()=>{throw Error('wrong writer path')});
    }
    bridge.mcp=async(args,signal)=>{
      const command=app+'-mcp';
      if(['gridcraft','deckcraft','pdfcraft','solidcraft'].includes(app))check(!control.claimCraftReview(signal,'wordcraft-mcp',args));
      if(app==='deckcraft'||app==='pdfcraft'||app==='solidcraft')check(!control.claimCraftReview(signal,command,{...args,name:'unrelated'}));
      const grant=control.claimCraftReview(signal,command,args);
      check(grant?.writer===t.writer);
      check(!control.claimCraftReview(signal,command,args));
      check(!Object.hasOwn(args.arguments,'doc'));
      if(t.waiting){t.waiting.entered=true;t.waiting.started?.release();await t.waiting.promise}
      grant.check();
      if(t.changed){
        t.changed=false;grant.finish();
        return {status:'document-changed',applied:false};
      }
      if(app==='gridcraft'){
        const {name,arguments:input}=args;
        check(!Object.hasOwn(input,'window'));
        t.actions.push(args);
        if(name==='save_workbook'){
          const path=input.path?.slice(11)??t.file.path;
          check(path);
          grant.saved();
          if(path!==t.file.path){
            t.file={path};
            window.dispatchEvent(new Event('webos:craft-windows'));
          }
          return {status:'saved',savedPath:path,isError:false,content:[{type:'text',text:'Saved'}]};
        }
        if(name==='set_cell'){t.text=input.input;t.version++;}
        grant.finish();
        return {content:[{type:'text',text:t.text}],isError:false,binding:'private fixture binding'};
      }
      if(app==='deckcraft'){
        const {name,arguments:input}=args;
        check(!Object.hasOwn(input,'window'));
        t.actions.push(args);
        const text=data=>({type:'text',text:JSON.stringify(data)});
        if(name==='save_presentation'){
          const path=input.path?.slice(11)??t.file.path;
          check(path);
          grant.saved();
          if(path!==t.file.path){
            t.file={path};
            window.dispatchEvent(new Event('webos:craft-windows'));
          }
          return {status:'saved',savedPath:path,isError:false,content:[text({saved:true,path:'/workspace/'+path})]};
        }
        if(name==='set_text'){t.text=input.text;t.version++;}
        grant.finish();
        // Exercise the two larger result allowances without rendering an image.
        if(name==='render_slide'||name==='screenshot'){
          const data='iVBORw0KGgoA'+'A'.repeat(70000);
          return {isError:false,content:[{type:'image',mimeType:'image/png',data},text({width:1,height:1,slide:input.slide})]};
        }
        if(name==='export')return {isError:false,content:[text({width:1,height:1,slide:input.slide,path:input.path})]};
        return {isError:false,content:[text({text:t.oversize?'X'.repeat(70000):t.text})]};
      }
      if(app==='solidcraft'){
        const {name,arguments:input}=args;
        check(!Object.hasOwn(input,'window'));
        t.actions.push(args);
        const done=value=>({isError:false,content:[{type:'text',text:JSON.stringify(value)}]});
        if(name==='save'){
          const path=input.path??t.file.path;
          check(path&&path.endsWith('.sc')&&!path.startsWith('/'));
          grant.saved();
          t.saved.push({path,distance:t.distance});
          if(t.file.path!==path){
            t.file={path};
            window.dispatchEvent(new Event('webos:craft-windows'));
          }
          return {...done({path}),status:'saved',savedPath:path};
        }
        if(name==='execute'){
          check(input.command==='solid.extrude'&&input.params.distance>0);
          t.distance=input.params.distance;t.version++;
        }
        grant.finish();
        return done({distance:t.distance});
      }
      if(app==='pdfcraft'){
        const {name,arguments:input}=args;
        check(!Object.hasOwn(input,'window'));
        t.actions.push(args);
        const text=value=>({type:'text',text:JSON.stringify(value)});
        const doc={doc:42,dirty:t.version>1,historyMode:'Separate'};
        const done=value=>({isError:false,content:[text(value)]});
        if(name==='doc_save_copy'){
          await rejected(()=>grant.saved());
          grant.check();
          t.copies.push({path:input.path,angles:t.angles.slice()});
          grant.finish();
          return {...done({doc:42,path:input.path,savedCopy:true,bytes:137}),status:'copied'};
        }
        if(name==='page_rotate'){
          check(input.pages.length===1&&input.pages[0]===2&&input.degrees===90);
          t.angles[1]+=90;t.version++;
        }
        grant.finish();
        if(['page_render','render_preview','model_render','comment_image_preview','ui_screenshot'].includes(name)){
          const data='iVBORw0KGgoA'+'A'.repeat(70000);
          return {isError:false,content:[{type:'image',mimeType:'image/png',data},text({width:1,height:1})]};
        }
        if(name==='doc_list'||name==='doc_open')return done({documents:[doc],currentPage:1});
        if(name==='doc_inspect')return done({document:doc,currentPage:2,pages:t.angles.map(rotation=>({rotation}))});
        if(name==='edit_undo')return done({undone:'Rotate page',document:doc});
        if(name==='edit_redo')return done({redone:'Rotate page',document:doc});
        return done(t.oversize?'x'.repeat(70000):{count:1,matches:[{page:2}]});
      }
      if(args.name==='save_document'){
        grant.saved();
        return {status:'saved',savedPath:t.file.path,content:[],isError:false};
      }
      if(args.name==='type_text'){t.text+=args.arguments.text;t.version++;}
      grant.finish();
      return {content:[{type:'text',text:t.text}],isError:false};
    };
    bridge.openWriter=async(offer,session,request)=>{
      check(!request.aborted&&session.valid()&&offer.key===bridge.stamp());
      t.writer=session;
    };
    if(app!=='deckcraft'&&app!=='pdfcraft'&&app!=='solidcraft')scope.register({id:'read-document',description:'Read a page'},async(args,{signal})=>{
      const grant=control.claimCraftReview(signal,'read-document',args);
      check(grant?.writer===t.writer&&args.scope==='body');
      grant.check();
      grant.finish();
      return {text:t.text};
    });
  }
  attachCraftHost(control,currentSession);
  t.dispose=control.connectCraft(bridge,signal);
  if(app==='cadcraft')scope.register({id:'cad-inspect',description:'Count shapes'},async(args,{signal})=>{
    const grant=control.claimCraftReview(signal,'cad-inspect',args);
    check(grant&&await grant.verified());
    grant.check();
    grant.finish(bridge.stamp(),await bridge.capture());
    return {entityCount:id};
  });
  if(app!=='deckcraft'&&app!=='pdfcraft'&&app!=='solidcraft')scope.register({id:'insert-text',description:'Insert text'}, async(args,{signal})=>{
    const grant=control.claimCraftReview(signal,'insert-text',args);
    if(writer){
      check(grant?.writer===t.writer);
      if(t.waiting){t.waiting.entered=true;await t.waiting.promise}
      grant.check();
      if(t.changed){
        t.changed=false;grant.finish();
        return {status:'document-changed',applied:false};
      }
      t.text+=args.text;t.version++;
      grant.finish();
      return {status:'inserted'};
    }
    check(grant&&await grant.verified());
    grant.check();
    if(t.uncertain)throw Error('editor did not confirm');
    t.text+=args.text;t.version++;calls++;
    grant.finish(bridge.stamp(),await bridge.capture());
    return {status:'inserted'};
  });
  if(app!=='deckcraft'&&app!=='pdfcraft'&&app!=='solidcraft')scope.register({id:'private',description:'Unrelated'},()=>{throw Error('unsupported operation')});
  t.scope=scope;t.control=control;t.bridge=bridge;
  recordReviewVisibility(desktop,w);
  return t;
}
async function boot(){
  const {createCommandRegistry}=await import('/registry.mjs');
  registry=window.codiDesktopCommands=createCommandRegistry({currentSubject:signedInSubject,currentSession:()=>currentSession});
  red=editor(2,'Documents/Red.docx');
  blue=editor(3,'Documents/Blue.docx');
  editor(4,'Other.docx','wordcraft','other');
  editor(5,'Python','notebook');
  api=qcodexDesktop(host,currentSession,{signal,notify(){}});
  api.model('first');
  check(api.catalog().map(x=>x.id).join(' ')==='wordcraft files');
  check(api.choices().map(x=>x.window).join(' ')==='2 3');
  check(document.elementFromPoint(440,120).dataset.window!=='2');
}
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), chromium_sandbox=True)
    page = browser.new_page(service_workers="block")
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.route('**/*',lambda r:r.fulfill(content_type='text/html',body='<body></body>') if r.request.url==origin else r.abort())
    page.route(origin+'registry.mjs',lambda r:r.fulfill(path=runtime/'active-system/assets/desktop/command-registry.mjs',content_type='text/javascript'))
    page.goto(origin)
    page.add_style_tag(path=str(root/'active-system/style.css'))
    page.add_script_tag(path=str(root/'active-system/desktop-apps.js'))
    page.add_script_tag(content=fixture)
    js=page.evaluate
    js("boot()")
    js("""async()=>{
      const n=editor(90,null,'notebook');
      for(const id of ['notebook-read','notebook-write','notebook-run','notebook-output','notebook-cells']){
        const parameters={type:'object',properties:{action:{type:'string'},source:{type:'string'}},additionalProperties:false};
        n.scope.register({id,description:'Notebook test',parameters},async(args,{signal})=>{
          const grant=n.control.claimCraftReview(signal,id,args);
          check(grant&&await grant.verified());grant.check();
          if(args.action==='write'){n.text=args.source;n.version++;}
          grant.finish(n.bridge.stamp(),await n.bridge.capture());
          return {action:args.action,text:n.text};
        });
      }
      viewerProfile.qcodexEditors=[];
      const disabled=qcodexDesktop(host,currentSession,{signal,notify(){}});
      check(disabled.directory().find(x=>x.window==='90')?.access==='none','profile must disable an unpackaged notebook');
      delete viewerProfile.qcodexEditors;
      const row=api.directory().find(x=>x.window==='90');
      check(row?.app==='notebook'&&row.access==='read-write','notebook discovery');
      const shared=await api.share('90',signal);
      check(shared.app==='notebook','notebook connected');
      check((await api.run(shared.link,'notebook-cells',{action:'list'},signal)).action==='list');
      check((await api.run(shared.link,'notebook-cells',{action:'write',source:'print(2)'},signal)).text==='print(2)');
      check((await api.run(shared.link,'notebook-cells',{action:'list'},signal)).text==='print(2)');
      api.stop();n.dispose();n.node.remove();desktop.windows=desktop.windows.filter(w=>w.id!==90);
      delete viewerProfile.qcodexEditors;
    }""")
    print('PASS Notebook listing, connection, revisioned actions and repeated calls')
    js("""async () => {
      const snapshot={...desktop}, records=desktop.windows.map(w=>({...w}));
      const data=(id,extra={})=>Object.assign(desktop.windows.find(w=>w.id===id),extra);
      const origin=data(1),a=data(2),b=data(3,{workspace:1});
      let paints=0,saves=0;
      const rect=w=>({x:w.x,y:w.y,w:w.w,h:w.h});
      for(const item of desktop.windows)Object.assign(item,{x:30,y:42,w:470,h:420});
      Object.assign(desktop,{singleApp:false,workWidth:()=>1200,viewport:{clientHeight:750},
        config:{titleHeight:30},activateWindow(w){this.active=w.id;w.minimized=false;},
        saveLayout(){saves++;},render(){paints++;},
        clearWindowArrangement(w){delete w.tileSide;delete w.restore;},
        toggleMaximize(w){
          if(w.restore){Object.assign(w,w.restore);delete w.restore;}
          else w.restore=rect(w);
        },fitWindow(w){
          if(w.restore)Object.assign(w,{x:0,y:0,w:1200,h:750});
          else if(w.tileSide)Object.assign(w,{x:w.tileSide==='right'?600:0,y:0,w:600,h:750});
        }
      });
      const act=(name,args={},sig=signal)=>api.manageWindow(name,args,sig);
      const list=async()=> (await act('list_windows')).windows;
      const get=async w=>(await list()).find(x=>x.window===String(w.id));
      const initial=await list();
      check((await act('list_apps',{filter:'word'})).apps.map(x=>x.id).join(' ')==='wordcraft');
      check(!JSON.stringify(initial).includes('.docx')&&!initial.some(x=>x.window==='4'));
      check(initial.find(w=>w.window==='3').workspace===2);
      check(initial.find(w=>w.window==='3').access==='none');
      check(initial.find(w=>w.window==='2').width===470);
      check(initial.filter(w=>w.target).every(w=>typeof w.canFocus==='boolean'&&typeof w.canArrange==='boolean'));
      const arrange=(target,layout,extra={})=>act('arrange_window',{target,layout,...extra});
      const focus=target=>act('focus_window',{target});
      const ob=await get(b);
      check((await focus(ob.target)).error&&desktop.current===0);
      const bg=await arrange(ob.target,'left');
      check(bg.width===600&&bg.x===0&&desktop.active===1&&paints===0&&saves===1);
      check((await arrange(ob.target,'right')).error);
      const oa=await get(a);
      a.x++;
      check((await arrange(oa.target,'minimize')).error&&!a.minimized);
      const rebinding=await get(a);
      a.launchContext={};
      check((await focus(rebinding.target)).error&&desktop.active===1);
      delete a.launchContext;
      let item=await get(a);
      check((await arrange(item.target,'bounds',{x:-1,y:50,width:300,height:300})).error);
      check((await arrange(item.target,'bounds',{x:500,y:50,width:800,height:300})).error);
      check((await arrange(item.target,'right',{x:1})).error);
      const custom=await arrange(item.target,'bounds',{x:380,y:10,width:560,height:440});
      check(custom.width===560&&custom.y===10&&custom.x===380&&custom.height===440&&desktop.active===1);
      check((await arrange((await get(a)).target,'maximize')).maximized);
      check((await arrange((await get(a)).target,'restore')).x===380);
      check((await arrange((await get(a)).target,'minimize')).minimized);
      check((await focus((await get(a)).target)).focused&&desktop.active===a.id&&!a.minimized);
      check((await arrange((await get(a)).target,'left')).error);
      check(!(await get(a)).canArrange);
      desktop.active=1;
      item=await get(a);
      desktop.singleApp=true;
      check((await arrange(item.target,'left')).error);
      check((await arrange((await get(a)).target,'left')).error);
      desktop.singleApp=false;
      item=await get(a);
      const aborted=new AbortController();aborted.abort();
      await rejected(()=>act('focus_window',{target:item.target},aborted.signal));
      check(desktop.active===1);
      api.model('unrelated');
      check((await focus(item.target)).error);
      api.model('first');
      check((await act('launch_app',{app:'/workspace/Documents/Red.docx'})).error);
      check((await act('launch_app',{app:'qcodex'})).error&&!launches.length);
      check(!link()&&!calls&&!dialogs);
      const originalRoot=desktop.root;
      desktop.root=document.createElement('div');
      document.body.append(desktop.root);
      const available=await get(a);
      const dialog=document.createElement('dialog');
      document.body.append(dialog);
      dialog.showModal();
      check((await act('launch_app',{app:'files'})).error&&!launches.length,'no modal launch');
      check((await focus(available.target)).error&&desktop.active===1);
      check((await arrange(available.target,'minimize')).error&&!a.minimized);
      check(!(await get(a)).target,'dialog on body blocks layout');
      dialog.close();dialog.remove();
      const pending=await get(a);
      const field=document.createElement('input');
      desktop.root.append(field);field.focus();
      check((await focus(pending.target)).error&&desktop.active===1);
      check((await arrange(pending.target,'minimize')).error&&!a.minimized);
      check((await act('launch_app',{app:'files'})).error&&!launches.length);
      const focused=await get(a);
      check(!focused.canFocus&&!focused.canArrange);
      field.remove();
      const conflict=await get(a);
      const collision={...a};
      desktop.windows.push(collision);
      check((await focus(conflict.target)).error&&desktop.active===1);
      check(!(await get(a)));
      desktop.windows.pop();
      const afterDialog=await get(a);
      check(!!afterDialog.target);
      const popup=document.createElement('div');
      popup.className='popup';
      desktop.root.append(popup);
      check((await focus(afterDialog.target)).error&&desktop.active===1);
      check(!(await get(a)).target,'popup inside desktop blocks layout');
      desktop.root.remove();desktop.root=originalRoot;
      const onlyRemote=await get(b);
      desktop.active=a.id;
      check((await arrange(onlyRemote.target,'right')).x===600);
      check(desktop.active===a.id&&desktop.current===0);
      desktop.active=1;
      const stale=await get(a);
      const temp={...a};
      desktop.windows[desktop.windows.indexOf(a)]=temp;
      check((await arrange(stale.target,'left')).error,'same id must not transfer a target');
      desktop.windows[desktop.windows.indexOf(temp)]=a;
      api.choices();
      red.version++;
      await list();
      await rejected(()=>api.share('2',signal));
      red.version--;
      const opened=await act('launch_app',{app:'files'});
      check(opened.status==='Launched'&&opened.app==='files'&&launches.join(' ')==='files');
      check(desktop.windows.pop().app==='files');
      launches.length=0;
      const savedSession=currentSession,target=await get(a);
      currentSession={public:{...savedSession.public}};
      await rejected(()=>focus(target.target));
      currentSession=savedSession;
      check(!link()&&!calls&&!dialogs);
      for(const key of Object.keys(desktop))if(!(key in snapshot))delete desktop[key];
      Object.assign(desktop,snapshot);
      for(const [n,w] of desktop.windows.entries()){
        for(const key of Object.keys(w))if(!(key in records[n]))delete w[key];
        Object.assign(w,records[n]);
      }
    }""")
    print('PASS stable Desktop targets, bounds, other workspaces, cancellation, privacy and session changes')
    assert js("""()=>new Promise(resolve=>{
      const type='codi-guest-files-changed', seen=[];
      const observe=event=>{
        seen.push(event.detail?.reason||'change');
        if(seen.length===2){window.removeEventListener(type,observe);resolve(seen);}
      };
      window.addEventListener(type,observe);
      guestFiles.changed();
      setTimeout(()=>resolve(seen),5000);
    })""")==['change','poll']
    print('PASS a desktop poll and a Files write are distinguishable')
    modal=page.locator('dialog[open]')
    def share(number="2"):
        js("id=>{api.choices();run(()=>api.share(id,signal))}",number)
        expect(modal).to_have_count(0)
        result=js("task")
        assert result['value']['window']==number
        return result['value']['link']

    js("""async()=>{
      for(const name of ['qcodex','absent','/workspace/../fail.docx','/workspace//a.pdf',
        '/workspace/file.txt','/workspace/a\\u202eb.pdf','/workspace/Documents/Space .docx/..'])
        await rejected(()=>api.open(name,signal));
      for(const id of ['4','5','999'])await rejected(()=>api.share(id,signal));
      unavailable.add('files');
      await rejected(()=>api.open('Files',signal));
      check(launches.length===0);
      unavailable.clear();
      check((await api.open('Files',signal)).editor===false);
      await rejected(()=>api.open('/workspace/Documents/file.docx',signal));
      check(versions===2&&launches.join(' ')==='files');
      api.choices();
      red.file={path:'Documents/New.docx'};
      api.choices(true);
      await rejected(()=>api.share('2',signal));
      red.file={path:red.file.path};
      await rejected(()=>api.share('2',signal,true));
      api.choices();
      red.version++;
      await rejected(()=>api.share('2',signal));
      api.choices();
      red.capturing=arm();
      run(()=>api.share('2',signal));
    }""")
    page.wait_for_function("()=>red.capturing.entered")
    js("""async()=>{
      red.file={path:red.file.path};
      red.capturing.release();
      red.capturing=null;
      check((await task).error&&!link()&&!dialogs);
      api.choices(true);
      const active=await api.share('2',signal,true);
      await rejected(()=>api.release('wrong'));
      check(active.link===link());
      api.release(active.link);
      check(!api.state().paused&&!link()&&!craftOwners.has(red.w));
      await rejected(()=>api.share('3',signal));
    }""")
    print('PASS automatic launch, version, exact listed or picked editor, release and same-name replacement')
    js("""async()=>{
      const oldInput=red.file;
      const readOnly=editor(81,'Read.xlsx','gridcraft');
      const reader=registry.scope({windowId:'81',appId:'gridcraft',owner,guardDocumentResults:true,isOpen:()=>desktop.windows.includes(readOnly.w)});
      reader.bindDocument(()=>readOnly.life.signal);
      reader.register({id:'grid-read-cells',description:'Read cells'},()=>({}));
      const legacy=editor(84,'Old.pdf','pdfcraft');
      const older=registry.scope({windowId:'84',appId:'pdfcraft',owner,guardDocumentResults:true,isOpen:()=>desktop.windows.includes(legacy.w)});
      older.bindDocument(()=>legacy.life.signal);
      for(const id of ['pdf-inspect-pages','pdf-go-to-page','pdf-rotate-page','pdf-history'])
        older.register({id,description:'Old PDF action'},()=>{throw Error('legacy route')});
      const extra=editor(82,'Elsewhere.xlsx','gridcraft');
      extra.w.workspace=1;
      const disabled=editor(83,'Unmounted.docx');
      disabled.dispose();
      const peek=(id,rows=api.directory(true))=>rows.find(row=>row.window===String(id));
      const menu=api.directory(true);
      check(!peek(4,menu)&&!peek(1,menu),'self and other owner');
      check(peek(81,menu).access==='read'&&peek(81,menu).use,'read-only cell tools');
      check(peek(84,menu).access==='none'&&!peek(84,menu).use,'legacy PDF cannot connect');
      check(!api.choices().some(row=>row.window==='84'));
      await rejected(()=>api.share('84',signal));
      check(!link());
      check(peek(82,menu).access==='none'&&!peek(82,menu).use,'other workspace');
      check(peek(83,menu).access==='none','unmounted');
      check(peek(5,menu).access==='none','program controls excluded');
      const rows=api.directory();
      check(!peek(82,rows)&&!JSON.stringify(rows).includes('docx'),'no other workspace or path in guest');
      check(peek(2,menu).access==='write','only insert registered');
      const old=peek(2,menu);
      red.file={path:red.file.path};
      check(!peek(2).same(old),'same-name replacement');
      await rejected(()=>old.use(signal));
      await rejected(()=>api.share('2',signal));
      const fresh=peek(2);
      check(peek(2).same(fresh));
      await fresh.use(signal);
      check(peek(2).linked&&peek(3).reason==='Another editor linked'&&!peek(3).use);
      const before=link();
      check((await api.share('2',signal)).link===before);
      red.w.minimized=true;
      check(peek(2).minimized&&peek(2).linked);
      red.w.minimized=false;
      api.release(link());
      red.file=oldInput;
      desktop.windows=desktop.windows.filter(w=>![81,82,83,84].includes(w.id));
      for(const item of [readOnly,extra,disabled,legacy]){item.dispose();item.node.remove();}
      check(!peek(81)&&!peek(82)&&!peek(83)&&!peek(84)&&!link());
    }""")
    print('PASS windows, access, other workspace and owner, minimization, stale listing and close')


    previous=share()
    js("""async()=>{
      check(document.elementFromPoint(440,120).closest('.window')===red.node,'wrong visible window');
      check(api.tools(link()).map(t=>t.id).join(' ')==='insert-text');
      await rejected(()=>api.run(link(),'private',{},signal));
      await rejected(()=>api.run(link(),'notebook-run',{},signal));
      await rejected(()=>api.share('3',signal));
      const original=link();
      red.reject=true;
      const error=await action().then(()=>'',e=>e.message);
      check(error.includes('No edit was made')&&error.includes('move-cursor')&&!error.includes('private'));
      check(!api.state().paused&&link()===original&&calls===0&&!red.text);
      red.reject=false;
      await action();
      check(red.text==='X'&&!blue.text&&calls===1);
      api.stop();
      check(!link()&&!craftOwners.has(red.w)&&!red.node.classList.contains('qcodex-companion'));
      await rejected(()=>api.share('3',signal));
      check(!api.state().paused);
    }""")
    assert share('3')!=previous
    js("async id=>{await rejected(()=>action(id));check(!blue.text);api.stop()}",previous)
    print('PASS native dispatch, foreground companion, one target, stale link and explicit restart')
    js("""()=>{
      check(!chatEditor('cadcraft')&&chatEditor('gridcraft'));
      editor(6,'Documents/Part.dxf','cadcraft');
      editor(7,'Documents/Second.dxf','cadcraft');
    }""")
    drawing=share('6')
    js("""async()=>{
      check(api.tools(link()).map(t=>t.id).join(' ')==='cad-inspect');
      await rejected(()=>action());
      await rejected(()=>api.run(link(),'grid-set-cell',{cell:'A1',input:'2'},signal));
      const id=link();
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      terminal.minimized=true;
      desktop.active=7;desktop.current=1;
      document.dispatchEvent(new Event('visibilitychange'));
      check(link()===id);
      check((await api.run(id,'cad-inspect',{},signal)).entityCount===6);
      delete document.hidden;
      terminal.minimized=false;
      desktop.active=1;desktop.current=0;
      check(link()===id);
      check((await api.run(id,'cad-inspect',{},signal)).entityCount===6);
      api.stop()
    }""")
    assert share('7')!=drawing
    js("""async prior=>{
      await rejected(()=>api.run(prior,'cad-inspect',{},signal));
      check((await api.run(link(),'cad-inspect',{},signal)).entityCount===7);
      api.stop();
    }""",drawing)
    print('PASS CADCraft permissions, exact drawing window, old link, unrelated commands refused')
    for case in ('stale','uncertain'):
        share()
        js("""async which=>{
          red.reject=which==='stale'?'stale':false;
          red.uncertain=which==='uncertain';
          await rejected(()=>action());
          check(!link()&&!api.state().paused&&calls===1&&red.text==='X');
          red.reject=red.uncertain=false;
        }""",case)
    print('PASS unchanged review rejection can recover, changed selection and uncertain execution invalidates the old link')
    js("""()=>{
      window.draft=editor(40,'Documents/Shared.docx','wordcraft',owner,true);
      window.other=editor(41,'Documents/Other.docx','wordcraft',owner,true);
      other.w.workspace=1;
      window.switchTo=(workspace,id)=>{
        desktop.current=workspace;desktop.active=id;
        for(const w of desktop.windows)recordReviewVisibility(desktop,w);
        window.dispatchEvent(new Event('webos:craft-windows'));
      };
      switchTo(0,1);
      check(!api.choices().some(w=>w.window==='41'));
    }""")
    share("40")
    js("""async()=>{
      applicationIds.Weather='weather';
      desktopMenu.push({name:'Weather'});
      const stamp='2026-12-19T23:45:00-05:00',before=link(),calls=[];
      const response={place:'Portland, ME, US',provider:'nws',timezone:'America/New_York',issuedAt:stamp,
        today:'2026-12-19',tomorrow:'2026-12-20',stale:true,settings:'private',lat:34,lon:-85,
        current:{time:stamp,temperatureC:-1,summary:'clear',token:'private'},
        daily:[0,70,null,100,101].map((value,i)=>({date:'2026-12-2'+i,minC:-7,maxC:5,summary:'rain',
          precipitationProbability:value,lat:34,extra:'private'}))};
      let pending;
      const add=id=>{
        const item={app:'weather',id,workspace:0};
        desktop.windows.push(item);
        const root=make('section','window');root.dataset.window=String(id);document.body.append(root);
        const commands=registry.scope({appId:item.app,windowId:String(id),owner,isOpen:()=>desktop.windows.includes(item)});
        const off=commands.register({id:'forecast',description:'Weather'},async ({city},{signal})=>{
          calls.push([id,city]);
          if(city==='Private')return {...response,place:'Private, 34.70, -85.3'};
          if(city==='Secret')throw Error('private settings');
          if(city==='Portland')return {choices:['Portland, ME, US','Portland, OR, US','Private (1.23, 4.56)']};
          if(city==='Slow'){
            pending=arm();
            pending.signal=signal;
            await pending.promise;
          }
          return response;
        });
        return {item,root,off};
      };
      const a=add(120),b=add(121);
      const ask=(place='Portland, ME',window='120')=>api.weather(place,window,signal);
      await rejected(()=>api.weather('Portland',undefined,signal));
      for(const valid of ['Rome, 07, IT','Moscow, 48, RU','Tokyo, 40, JP','Paris, 11, FR',
        'London, 08, CA (2)','Athens, ESYE31, GR','Auckland, E7, NZ','‘Aiea HI','ʻAiea, HI, US',
        'Hawai‘i Kai, HI, US','Hawai’i Kai, HI, US','Hawaiʻi Kai, HI, US','6th of October City, 08, EG',
        'Sector 3, 10, RO','Seen (Kreis 3), ZH, CH','Zürich (Kreis 11) / Seebach, ZH, CH',
        'Mianzhu, Deyang, Sichuan, 32, CN','Al ‘Aqīq, 02, SA (1)','Al ‘Aqīq, 02, SA (2)',
        'Choi Wan Estate (I & II), KWT, HK','St. John’s, NL, CA','Biel/Bienne, BE, CH',
        'North St.James Town, ON, CA','Al-\\x60Ula, 05, SA','Town, 12345678, IT']){
        check(weatherName(valid),valid);
        check(terminalForecast({...response,place:valid}).place===valid);
        check(JSON.stringify(terminalForecast({choices:['Bad (1.23, 4.56)',valid,'example.invalid']}).choices)===
          JSON.stringify([valid]));
      }
      for(const invalid of ['Rome, 07','Rome, 41, 12','Rome, 41.3, IT','Rome, +17, IT','Rome, -17, IT',
        'Rome, 123456789, IT','Rome, 1, 2, IT','41.9028, 12.4964, IT','34.70, -85.3','123','Rio\\nOslo',
        '41N,75W,US','Town, 52N, 4E, NL','N 41, W75, US','Town 45N 2E','/workspace/Files','São,,US',
        'Town (1) (2)','Town (0)','Town (open','Town // code','Town \\x60echo\\x60','Town\\u202etext',
        'https://example.org','www.example.invalid','example.invalid/x','Town (example.invalid)',
        'Redford DUPLICATE OF https://example.org','x'.repeat(121)])
        await rejected(()=>ask(invalid));
      await rejected(()=>ask('Rome','40'));
      await rejected(()=>api.share('120',signal));
      check(!calls.length&&link()===before);
      b.item.workspace=1;
      const data=await api.weather('Portland, Maine',undefined,signal);
      check(data.window==='120'&&data.stale&&data.place===response.place&&data.current.temperatureF===30.2);
      check(data.current.time===stamp&&data.today===response.today&&data.tomorrow===response.tomorrow);
      check(data.daily[0].minF===19.4&&data.daily[0].maxF===41);
      check(JSON.stringify(data.daily.map(d=>d.precipitationProbability))==='[0,70,null,100,null]');
      check(!/private|settings|lat|lon/.test(JSON.stringify(data)));
      check(calls.length===1&&link()===before&&!dialogs);
      const places=(await ask('Portland')).choices;
      check(places.length===2);
      check(Object.isFrozen(places)&&places===api.state().choices.labels);
      check(api.state().choices.labels.join('|')==='Portland, ME, US|Portland, OR, US');
      a.item.minimized=true;
      recordReviewVisibility(desktop,a.item);
      check(!api.state().choices);
      await rejected(()=>ask());
      a.item.minimized=false;
      for(const city of ['Private','Secret']){
        let message;
        try{await ask(city);}catch(e){message=e.message;}
        check(message&&!/private|settings|34.70/i.test(message));
      }
      for(const field of ['workspace','minimized','rolled','source','switch','cancel','moveSource']){
        run(()=>ask('Slow'));
        check(api.state().forecast&&pending);
        if(field==='cancel')api.cancelForecast();
        else if(field==='switch'){switchTo(1,41);switchTo(0,1);}
        else{
          const w=['source','moveSource'].includes(field)?terminal:a.item;
          const attr=field==='source'?'minimized':field==='moveSource'?'workspace':field;
          w[attr]=1;recordReviewVisibility(desktop,w);
          w[attr]=0;recordReviewVisibility(desktop,w);
        }
        check(pending.signal.aborted,'not cancelled on '+field);
        pending.release();
        check((await task).error&&!api.state().busy,'forecast interruption failed for '+field);
        // Moving just the terminal away from its document deliberately ends
        // the editor link. Merely switching workspaces or hiding it must not.
        if(field==='moveSource'){
          check(!link());
          api.choices();
          await api.share('40',signal);
          check(link()&&link()!==before);
        }else check(link()===before,'unexpected disconnect on '+field);
        pending=null;
      }
      for(const {item,root,off} of [a,b]){
        off();root.remove();desktop.windows=desktop.windows.filter(w=>w!==item);
      }
      check(link()&&!draft.text&&!dialogs);
    }""")
    print('PASS exact Weather target, redaction, rain percentages, local dates, cancellation and intact WordCraft link')
    js("draft.waiting=arm();run(()=>action())")
    page.wait_for_function("()=>draft.waiting.entered")
    js("""async()=>{
      const old=link();
      switchTo(0,40);
      draft.input.dispatchEvent(new Event('change'));
      switchTo(1,41);
      check(api.choices().every(w=>w.window==='40'));
      draft.waiting.release();draft.waiting=null;
      check((await task).value.status==='inserted'&&link()===old&&draft.text==='X'&&!other.text);
      await action();
      check(draft.text==='XX'&&desktop.current===1&&desktop.active===41);
      draft.text='human';draft.changed=true;
      const stale=await action();
      check(stale.applied===false&&stale.current.text==='human'&&link()!==old);
      await rejected(()=>action(old));
      await action();
      check(draft.text==='humanX'&&!other.text&&!api.state().paused);
      api.release(link());
      await rejected(()=>api.share('41',signal));
      switchTo(0,1);
      api.stop();
    }""")
    for case in ('stop','replace','move','cancel','thread','minimize'):
        share("40")
        js("draft.waiting=arm();window.client=new AbortController();run(()=>action(link(),client.signal))")
        page.wait_for_function("()=>draft.waiting.entered")
        js("""async which=>{
          switchTo(1,41);
          if(which==='stop')api.stop();
          if(which==='replace')draft.file={path:draft.file.path};
          if(which==='move')draft.w.workspace=1;
          if(which==='minimize')terminal.minimized=true;
          if(which==='cancel')client.abort();
          if(which==='thread')api.model('changed');
          switchTo(1,41);
          draft.w.workspace=0;terminal.minimized=false;
          switchTo(0,1);
          draft.waiting.release();draft.waiting=null;
          if(which==='cancel'){
            check((await task).error&&link()&&draft.text==='humanX'&&!other.text);
            api.stop();
            return;
          }
          if(which==='minimize'){
            check(!(await task).error&&link()&&draft.text==='humanXX'&&!other.text);
            api.stop();
            return;
          }
          check((await task).error&&!link()&&draft.text==='humanX'&&!other.text);
          api.model('first');
        }""",case)
    print('PASS isolated WordCraft cursor, workspace switches during and between writes, fresh read, revocation and ABA')
    js("""async()=>{
      const previous=desktop.launch;
      const call=name=>Object.freeze({tool:'mcp__wordcraft__'+name,
        operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const scoped=qcodexDesktop(host,currentSession,{signal,notify(){}});
      const fresh=()=>scoped.newWordcraft(signal,call('new_document'));
      const text=(s,request=call('type_text'),doc=53)=>scoped.wordcraft(
        scoped.state().linked.link,'type_text',{doc,text:s},signal,request);
      let blank;
      switchTo(0,1);
      desktop.launch=()=>{throw Error('unexpected launch')};
      await rejected(fresh);
      scoped.model('thread','pending',{limit:{check:()=>({folder:'North'})}});
      await rejected(fresh);
      scoped.model('thread','clicked',{limit:{check:()=>({ordinary:true})}});
      desktop.launch=()=>draft.w;
      await rejected(fresh);
      scoped.model('thread','new');
      desktop.launch=()=>{
        blank=editor(53,null,'wordcraft',owner,true);
        return blank.w;
      };
      const launched=await fresh();
      check(launched.linked&&launched.window==='53'&&scoped.state().linked.separateCursor);
      desktop.launch=previous;
      await rejected(fresh);
      const saved=scoped.state().linked.link;
      await rejected(()=>text('wrong id',call('type_text'),40));
      await rejected(()=>text('wrong action',call('get_text')));
      const request=call('type_text');
      switchTo(1,41);
      await text('Draft',request);
      await rejected(()=>text('duplicate',request));
      check(blank.text==='Draft'&&!other.text);
      switchTo(0,53);
      blank.changed=true;
      blank.text+=' Human';
      const conflict=await text('stale');
      check(conflict.applied===false&&blank.text==='Draft Human');
      check(scoped.state().linked.link!==saved);
      await rejected(()=>scoped.wordcraft(saved,'get_text',{},signal,call('get_text')));
      const read=await scoped.wordcraft(scoped.state().linked.link,'get_text',{},signal,call('get_text'));
      check(read.content[0].text==='Draft Human');
      blank.waiting=arm();
      run(()=>text('too late'));
      await new Promise(resolve=>setTimeout(resolve,0));
      check(blank.waiting.entered);
      scoped.stop();
      blank.waiting.release();
      check((await task).error&&!scoped.state().linked&&blank.text==='Draft Human');
      blank.dispose();blank.node.remove();
      desktop.windows.splice(desktop.windows.indexOf(blank.w),1);
      switchTo(0,1);
    }""")
    print('PASS WordCraft MCP blank, exact target, human typing, other workspace, stale input, one-use and Stop')
    js("""async()=>{
      const lifetime=new AbortController();
      const scoped=qcodexDesktop(host,currentSession,{signal:lifetime.signal,notify(){}});
      const request=name=>Object.freeze({tool:'mcp__gridcraft__'+name,
        operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const current=()=>scoped.state().linked?.link;
      const fresh=(token=request('new_workbook'))=>scoped.newGridcraft(signal,token);
      const invoke=(name,args={},token=request(name),id=current(),cancel=signal)=>
        scoped.gridcraft(id,name,args,cancel,token);
      const set=(input,token,id,cancel)=>invoke('set_cell',{cell:'A1',input},token,id,cancel);
      const launch=desktop.launch;
      applicationIds.GridCraft='gridcraft';
      desktopMenu.push({name:'GridCraft'});
      switchTo(0,1);
      const second=editor(55,'Documents/Elsewhere.xlsx','gridcraft',owner,true);
      let sheet,unexpected=0;
      try{
        const forbidden=()=>{unexpected++;throw Error('unexpected launch')};
        desktop.launch=forbidden;
        await rejected(fresh);
        scoped.model('grid','choice',{limit:{check:()=>({folder:'North'})}});
        await rejected(fresh);
        scoped.model('grid','fresh',{limit:{check:()=>({ordinary:true})}});
        desktop.launch=()=>second.w;
        await rejected(fresh);
        second.w.workspace=1;
        desktop.launch=app=>{
          check(app==='gridcraft'&&!sheet);
          sheet=editor(54,null,app,owner,true);
          return sheet.w;
        };
        const create=request('new_workbook'),opened=await fresh(create);
        desktop.launch=forbidden;
        check(opened.app==='gridcraft'&&opened.linked&&opened.window==='54'&&opened.status==='Ready');
        check(scoped.state().linked.path==='Untitled'&&scoped.state().linked.separateCursor);
        check(scoped.tools(current()).length===6);
        await rejected(fresh);
        await rejected(()=>scoped.share('55',signal));
        await rejected(()=>scoped.wordcraft(current(),'get_text',{},signal,
          Object.freeze({...request('get_text'),tool:'mcp__wordcraft__get_text'})));
        await rejected(()=>set('wrong token',request('read_range')));
        await rejected(()=>set('unfrozen',{...request('set_cell')}));
        await rejected(()=>invoke('get_cell',{cell:'A1',doc:55}));
        await rejected(()=>invoke('get_cell',{cell:'A1',window:55}));
        const spent=request('set_cell');
        await rejected(()=>set('stale link',spent,'other'));
        await rejected(()=>set('retry',spent));
        check(!sheet.actions.length&&!second.actions.length);

        const token=request('set_cell'),initial=current();
        await set('Initial',token);
        await rejected(()=>set('replay',token));
        check(sheet.text==='Initial'&&sheet.actions.length===1);
        const hold=async(input,cancel)=>{
          const wait=sheet.waiting=arm();
          wait.started=arm();
          const pending=set(input,undefined,current(),cancel).then(value=>({value}),e=>({error:e.message}));
          await Promise.race([wait.started.promise,pending]);
          check(wait.entered&&scoped.state().busy,'writer did not reach held command');
          return ()=>{sheet.waiting=null;wait.release();return pending;};
        };
        let finish=await hold('Background');
        switchTo(1,55);
        await rejected(()=>set('overlap'));
        check(!(await finish()).error&&sheet.text==='Background'&&current()===initial);
        check((await invoke('get_cell',{cell:'A1'})).content[0].text==='Background');
        check(desktop.current===1&&desktop.active===55&&!second.actions.length);
        switchTo(0,54);
        finish=await hold('stale');
        sheet.text='Human edit';sheet.version++;sheet.changed=true;
        sheet.input.dispatchEvent(new Event('change'));
        const conflict=(await finish()).value;
        check(conflict.applied===false&&conflict.status==='document-changed'&&current()!==initial);
        check(conflict.link===current()&&!conflict.current&&sheet.text==='Human edit');
        await rejected(()=>set('old',request('set_cell'),initial));
        check((await invoke('read_range',{range:'A1'})).content[0].text==='Human edit');

        // Existing shell shortcuts use the reviewed writer, with no grant for
        // an arbitrary native operation. The private file binding stays local.
        for(const [id,args,name,params] of [
          ['grid-read-cells',{range:'A1'},'read_range',{range:'A1',formatted:true,formulas:false}],
          ['grid-set-cell',{cell:'A1',input:'Manual'},'set_cell',{cell:'A1',input:'Manual'}],
          ['grid-set-cells',{range:'B1:C1',values:[['1','2']]},'write_range',{range:'B1:C1',values:[['1','2']],parse:true}],
          ['grid-format-cells',{range:'B1',style:'bold',enabled:true},'format_range',{range:'B1',bold:true}],
          ['grid-select-cells',{range:'C1'},'select',{range:'C1'}],
          ['grid-history',{direction:'undo'},'undo',{}],['grid-history',{direction:'redo'},'redo',{}]
        ]){
          const n=sheet.actions.length;
          const answer=await scoped.run(current(),id,args,signal);
          check(answer.isError===false&&!Object.hasOwn(answer,'binding'));
          check(sheet.actions.length===n+1&&sheet.actions[n].name===name&&
            JSON.stringify(sheet.actions[n].arguments)===JSON.stringify(params),id);
        }
        await rejected(()=>scoped.run(current(),'save_workbook',{},signal));
        const controller=new AbortController(),prior=current();
        finish=await hold('cancelled',controller.signal);
        controller.abort();
        check((await finish()).error&&current()&&current()!==prior&&sheet.text==='Manual');
        await rejected(()=>set('old link',request('set_cell'),prior));
        const path='Documents/Costs.xlsx';
        const saved=await invoke('save_workbook',{path:'/workspace/'+path});
        check(saved.status==='saved'&&saved.savedPath===path&&!current()&&!craftOwners.has(sheet.w));
        await rejected(()=>fresh(create));
        check(!unexpected,'a refused request attempted a launch');
        const join=async()=>{scoped.choices();await scoped.share('54',signal);check(current());};
        await join();
        const retained=current();
        check((await invoke('save_workbook')).savedPath===path&&current()===retained);
        for(const reason of ['replace','move','thread','stop']){
          if(!current())await join();
          finish=await hold('too late');
          if(reason==='replace')sheet.file={path};
          if(reason==='move')sheet.w.workspace=1;
          if(reason==='thread')scoped.model('next','resume');
          if(reason==='stop')scoped.stop();
          switchTo(1,55);
          sheet.w.workspace=0;
          switchTo(0,1);
          check((await finish()).error&&!current()&&sheet.text==='Manual'&&!second.actions.length,reason);
        }
      }finally{
        scoped.stop();lifetime.abort();desktop.launch=launch;
        desktopMenu.pop();delete applicationIds.GridCraft;
        for(const item of [sheet,second])if(item){
          item.dispose();item.node.remove();
          desktop.windows=desktop.windows.filter(w=>w!==item.w);
        }
        switchTo(0,1);
      }
    }""")
    print('PASS GridCraft MCP creation, exact writer, workspace switch, human edit, shortcuts, cancellation and save adoption')
    js("""async()=>{
      const lifetime=new AbortController();
      const scoped=qcodexDesktop(host,currentSession,{signal:lifetime.signal,notify(){}});
      const request=name=>Object.freeze({tool:'mcp__deckcraft__'+name,
        operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const current=()=>scoped.state().linked?.link;
      const fresh=(token=request('new_presentation'))=>scoped.newDeckcraft(signal,token);
      const invoke=(name,args={},token=request(name),id=current(),cancel=signal)=>
        scoped.deckcraft(id,name,args,cancel,token);
      const write=(text,token,id,cancel)=>invoke('set_text',{id:7,text},token,id,cancel);
      const launch=desktop.launch;
      applicationIds.DeckCraft='deckcraft';
      desktopMenu.push({name:'DeckCraft'});
      switchTo(0,1);
      const second=editor(57,'Documents/Other.pptx','deckcraft',owner,true);
      const waiting=editor(58,'Documents/Loading.pptx','deckcraft');
      const mounted=craftEditors.get(waiting.w);
      let deck,unexpected=0;
      try{
        check(!chatEditor('deckcraft')&&scoped.catalog().some(app=>app.id==='deckcraft'&&app.editor));
        check(!registry.list().some(item=>item.appId==='deckcraft'));
        for(const part of [null,'mcp','openWriter']){
          if(part)mounted[part]=()=>{throw Error('incomplete mount')};
          const row=scoped.directory(true).find(r=>r.window==='58');
          check(row.access==='none'&&!row.use&&row.reason==='Editor not ready');
          check(!scoped.choices().some(r=>r.window==='58'),'incomplete presentation listed for use');
          await rejected(()=>scoped.share('58',signal));
          check(!current()&&!craftOwners.has(waiting.w));
          if(part)delete mounted[part];
        }
        const ready=scoped.directory(true).find(r=>r.window==='57');
        check(ready.access==='read-write'&&ready.use&&ready.path==='Documents/Other.pptx');
        second.version++;
        await rejected(()=>ready.use(signal));
        const forbidden=()=>{unexpected++;throw Error('unexpected launch')};
        desktop.launch=forbidden;
        await rejected(fresh);
        scoped.model('deck','choice',{limit:{check:()=>({folder:'South'})}});
        await rejected(fresh);
        scoped.model('deck','new',{limit:{check:()=>({ordinary:true})}});
        desktop.launch=()=>second.w;
        await rejected(fresh);
        desktop.launch=app=>{
          check(app==='deckcraft'&&!deck);
          deck=editor(56,null,app,owner,true);
          return deck.w;
        };
        const create=request('new_presentation'),opened=await fresh(create);
        desktop.launch=forbidden;
        check(opened.app==='deckcraft'&&opened.linked&&opened.window==='56'&&opened.status==='Ready');
        const linked=scoped.state().linked;
        check(linked.separateCursor&&linked.path==='Untitled'&&scoped.tools(current()).length===0);
        check(scoped.directory().some(r=>r.window==='56'&&r.linked&&r.access==='read-write'));
        await rejected(fresh);
        await rejected(()=>scoped.share('57',signal));
        await rejected(()=>scoped.gridcraft(current(),'get_cell',{cell:'A1'},signal,
          Object.freeze({...request('get_cell'),tool:'mcp__gridcraft__get_cell'})));
        await rejected(()=>write('wrong tool',request('inspect_document')));
        await rejected(()=>write('unfrozen',{...request('set_text')}));
        for(const extra of [{doc:56},{window:56},{window:57}])
          await rejected(()=>invoke('set_text',{id:7,text:'wrong window',...extra}));
        const spent=request('set_text');
        await rejected(()=>write('stale',spent,'other'));
        await rejected(()=>write('retry',spent));
        for(const id of ['deckcraft-mcp','slide.notes','edit.undo','deck-history','grid-history','insert-text'])
          await rejected(()=>scoped.run(current(),id,{},signal));
        check(!deck.actions.length&&!second.actions.length);

        const token=request('set_text'),first=current();
        await write('Initial',token);
        await rejected(()=>write('replay',token));
        check(deck.text==='Initial'&&deck.actions.length===1);
        const hold=async(text,cancel)=>{
          const wait=deck.waiting=arm();
          wait.started=arm();
          const pending=write(text,undefined,current(),cancel).then(value=>({value}),e=>({error:e.message}));
          await Promise.race([wait.started.promise,pending]);
          check(wait.entered&&scoped.state().busy);
          return ()=>{deck.waiting=null;wait.release();return pending;};
        };
        second.w.workspace=1;
        let finish=await hold('Background');
        switchTo(1,57);
        await rejected(()=>write('overlap'));
        check(!(await finish()).error&&deck.text==='Background'&&current()===first);
        check(desktop.current===1&&desktop.active===57&&!second.actions.length);
        switchTo(0,56);
        finish=await hold('stale');
        deck.text='Human';deck.version++;deck.changed=true;
        deck.input.dispatchEvent(new Event('change'));
        const changed=(await finish()).value;
        check(changed.applied===false&&changed.status==='document-changed'&&changed.link===current());
        check(current()!==first&&deck.text==='Human'&&!changed.current);
        await rejected(()=>write('old',request('set_text'),first));
        check(JSON.parse((await invoke('inspect_document')).content[0].text).text==='Human');
        for(const [name,args] of [['render_slide',{slide:0}],['screenshot',{}]]){
          const result=await invoke(name,args);
          check(!result.isError&&result.content[0].type==='image'&&result.content[0].data.length>65536);
        }
        deck.oversize=true;
        check((await invoke('inspect_slide',{index:0})).isError===true);
        deck.oversize=false;
        const png='/workspace/Documents/First.png';
        const exported=await invoke('export',{slide:0,path:png});
        check(JSON.parse(exported.content[0].text).path===png&&current()===changed.link);
        const controller=new AbortController(),prior=current();
        finish=await hold('cancelled',controller.signal);
        controller.abort();
        check((await finish()).error&&current()&&current()!==prior&&deck.text==='Human');
        await rejected(()=>write('old link',request('set_text'),prior));

        const path='Documents/Review.pptx';
        const saved=await invoke('save_presentation',{path:'/workspace/'+path});
        check(saved.status==='saved'&&saved.savedPath===path&&!current()&&!craftOwners.has(deck.w));
        await rejected(()=>fresh(create));
        check(!unexpected,'a refused request attempted a launch');
        const join=async()=>{
          const row=scoped.directory(true).find(r=>r.window==='56');
          check(row.path===path&&row.access==='read-write');
          await row.use(signal);
          check(current());
        };
        await join();
        const retained=current();
        check((await invoke('save_presentation')).savedPath===path&&current()===retained);
        for(const reason of ['replace','move','thread','stop']){
          if(!current())await join();
          finish=await hold('too late');
          if(reason==='replace')deck.file={path};
          if(reason==='move')deck.w.workspace=1;
          if(reason==='thread')scoped.model('other','resume');
          if(reason==='stop')scoped.stop();
          switchTo(1,57);
          deck.w.workspace=0;
          switchTo(0,1);
          check((await finish()).error&&!current()&&deck.text==='Human'&&!second.actions.length,reason);
        }
      }finally{
        scoped.stop();lifetime.abort();desktop.launch=launch;
        desktopMenu.pop();delete applicationIds.DeckCraft;
        for(const item of [deck,second,waiting])if(item){
          item.dispose();item.node.remove();
          desktop.windows=desktop.windows.filter(w=>w!==item.w);
        }
        switchTo(0,1);
      }
    }""")
    print('PASS DeckCraft MCP writer availability, exact link, separate cursor, no aliases, pictures, cancellation and save adoption')
    js("""async()=>{
      const lifetime=new AbortController();
      const scoped=qcodexDesktop(host,currentSession,{signal:lifetime.signal,notify(){}});
      const request=name=>Object.freeze({tool:'mcp__pdfcraft__'+name,
        operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const current=()=>scoped.state().linked?.link;
      const invoke=(name,args={},token=request(name),id=current(),cancel=signal)=>
        scoped.pdfcraft(id,name,args,cancel,token);
      const doc=71,rotate={doc,pages:[2],degrees:90};
      const turn=(token,id,cancel)=>invoke('page_rotate',rotate,token,id,cancel);
      applicationIds.PdfCraft='pdfcraft';
      desktopMenu.push({name:'PdfCraft'});
      switchTo(0,1);
      const source='Documents/Orchard.pdf';
      const pdf=editor(doc,source,'pdfcraft',owner,true);
      const second=editor(72,'Documents/Other.pdf','pdfcraft',owner,true);
      const waiting=editor(73,'Documents/Offline.pdf','pdfcraft');
      const row=id=>scoped.directory(true).find(r=>r.window===String(id));
      const join=async()=>{
        const choice=row(doc);
        check(choice.path===source&&choice.access==='read-write'&&choice.use);
        await choice.use(signal);
        check(current());
      };
      try{
        check(!chatEditor('pdfcraft')&&scoped.catalog().some(app=>app.id==='pdfcraft'&&app.editor));
        check(!registry.list().some(entry=>entry.appId==='pdfcraft'));
        const partial=craftEditors.get(waiting.w);
        for(const part of [null,'mcp','openWriter']){
          if(part)partial[part]=()=>{throw Error('incomplete writer')};
          check(row(73).access==='none'&&!row(73).use);
          check(!scoped.choices().some(r=>r.window==='73'));
          await rejected(()=>scoped.share('73',signal));
          check(!current()&&!craftOwners.has(waiting.w));
          if(part)delete partial[part];
        }
        scoped.model('pdf','first');
        const stale=row(doc);
        pdf.version++;
        await rejected(()=>stale.use(signal));
        await join();
        const linked=scoped.state().linked,first=current();
        check(linked.sharedView&&!linked.separateCursor&&linked.path===source&&linked.window==='71');
        check(scoped.tools(first).length===0&&row(doc).linked&&!row(72).use);
        await rejected(()=>scoped.share('72',signal));
        await rejected(()=>scoped.deckcraft(current(),'inspect_document',{},signal,
          Object.freeze({...request('inspect_document'),tool:'mcp__deckcraft__inspect_document'})));
        await rejected(()=>turn(request('doc_inspect')));
        await rejected(()=>turn({...request('page_rotate')}));
        for(const extra of [{doc:42},{doc:72},{doc:'71'},{window:71}])
          await rejected(()=>invoke('page_rotate',{...rotate,...extra}));
        const spent=request('page_rotate');
        await rejected(()=>turn(spent,'wrong'));
        await rejected(()=>turn(spent));
        for(const id of ['pdf-inspect-pages','pdf-go-to-page','pdf-rotate-page','pdf-history','pdfcraft-mcp',
          'page_rotate','doc_save_copy','undo_human_edit','text_find','grid-history'])
          await rejected(()=>scoped.run(current(),id,{doc},signal));
        for(const args of [{},{doc:72},{doc:'71'},{doc,path:'other'}])
          await rejected(()=>scoped.run(current(),'doc_inspect',args,signal));
        await scoped.history('undo',new Event('click'));
        check(!pdf.actions.length&&!second.actions.length&&current()===first);

        const contents=result=>JSON.parse(result.content.at(-1).text);
        await invoke('doc_list');
        await invoke('doc_inspect',{doc});
        const search=await invoke('text_find',{doc,query:'Orchard'});
        check(contents(search).matches[0].page===2);
        const token=request('page_rotate');
        await turn(token);
        await rejected(()=>turn(token));
        check(pdf.angles.join()==='0,90,0'&&pdf.actions.at(-1).arguments.pages[0]===2);
        const copyPath='/workspace/Documents/Orchard copy.pdf';
        const copy=request('doc_save_copy'),save=()=>invoke('doc_save_copy',{doc,path:copyPath},copy);
        const receipt=await save();
        check(receipt.status==='copied'&&contents(receipt).path===copyPath&&contents(receipt).savedCopy);
        await rejected(save);
        check(current()===first&&craftOwners.has(pdf.w)&&pdf.file.path===source&&pdf.copies.length===1);
        for(const name of ['doc_inspect','edit_undo','edit_redo']){
          const result=await scoped.run(current(),name,{doc},signal);
          const sent=pdf.actions.at(-1);
          check(result.isError===false&&result.content.length===1&&sent.name===name&&!Object.keys(sent.arguments).length);
        }
        for(const [name,args] of [['page_render',{doc,page:2}],['model_render',{doc,page:1}],
          ['render_preview',{doc,page:2}],['comment_image_preview',{doc,id:'item'}],['ui_screenshot',{}]]){
          const image=await invoke(name,args);
          check(!image.isError&&image.content[0].type==='image'&&image.content[0].data.length>65536);
        }
        pdf.oversize=true;
        check((await invoke('text_find',{doc,query:'Orchard'})).isError===true);
        pdf.oversize=false;

        const hold=async cancel=>{
          const wait=pdf.waiting=arm();
          wait.started=arm();
          const pending=turn(undefined,current(),cancel).then(value=>({value}),e=>({error:e.message}));
          await Promise.race([wait.started.promise,pending]);
          check(wait.entered&&scoped.state().busy);
          return ()=>{pdf.waiting=null;wait.release();return pending;};
        };
        second.w.workspace=1;
        let finish=await hold();
        switchTo(1,72);
        await rejected(()=>turn());
        check(!(await finish()).error&&pdf.angles.join()==='0,180,0'&&current()===first);
        check(desktop.current===1&&desktop.active===72&&!second.actions.length);
        switchTo(0,71);
        finish=await hold();
        pdf.angles[0]=90;pdf.version++;pdf.changed=true;
        pdf.input.dispatchEvent(new Event('change'));
        const changed=(await finish()).value;
        check(changed.applied===false&&changed.status==='document-changed'&&changed.link===current());
        check(current()!==first&&pdf.angles.join()==='90,180,0'&&pdf.copies[0].angles.join()==='0,90,0');
        await rejected(()=>turn(request('page_rotate'),first));
        check(contents(await invoke('doc_inspect',{doc})).pages[0].rotation===90);
        const controller=new AbortController(),prior=current();
        finish=await hold(controller.signal);
        controller.abort();
        check((await finish()).error&&current()&&current()!==prior&&pdf.angles.join()==='90,180,0');
        for(const reason of ['replace','move','thread','stop']){
          if(!current())await join();
          finish=await hold();
          if(reason==='replace')pdf.file={path:source};
          if(reason==='move')pdf.w.workspace=1;
          if(reason==='thread')scoped.model('other','resume');
          if(reason==='stop')scoped.stop();
          switchTo(1,72);
          pdf.w.workspace=0;
          switchTo(0,1);
          check((await finish()).error&&!current()&&pdf.angles.join()==='90,180,0'&&!second.actions.length,reason);
        }
      }finally{
        scoped.stop();lifetime.abort();desktopMenu.pop();delete applicationIds.PdfCraft;
        for(const item of [pdf,second,waiting]){
          item.dispose();item.node.remove();
          desktop.windows=desktop.windows.filter(w=>w!==item.w);
        }
        switchTo(0,1);
      }
    }""")
    print('PASS PdfCraft MCP shared view, one-use grants, exact PDF, separate copy, shell controls, images and staleness')
    js("""async()=>{
      const lifetime=new AbortController();
      const scoped=qcodexDesktop(host,currentSession,{signal:lifetime.signal,notify(){}});
      const request=name=>Object.freeze({tool:'mcp__solidcraft__'+name,
        operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const current=()=>scoped.state().linked?.link;
      const fresh=(token=request('new_design'))=>scoped.newSolidcraft(signal,token);
      const invoke=(name,args={},token=request(name),id=current(),cancel=signal)=>
        scoped.solidcraft(id,name,args,cancel,token);
      const extrude=distance=>({command:'solid.extrude',params:{distance}});
      const write=(distance,token,id,cancel)=>invoke('execute',extrude(distance),token,id,cancel);
      const contents=reply=>JSON.parse(reply.content[0].text);
      const row=id=>scoped.directory(true).find(r=>r.window===String(id));
      const launch=desktop.launch,source='Documents/Plate.sc',copy='Documents/Plate copy.sc';
      applicationIds.SolidCraft='solidcraft';
      desktopMenu.push({name:'SolidCraft'});
      switchTo(0,1);
      const second=editor(92,'Documents/Other.sc','solidcraft',owner,true);
      const waiting=editor(93,'Documents/Offline.sc','solidcraft');
      const partial=craftEditors.get(waiting.w);
      const field=make('textarea');
      let part,unexpected=0;
      try{
        check(!chatEditor('solidcraft')&&scoped.catalog().some(app=>app.id==='solidcraft'&&app.editor));
        check(!registry.list().some(entry=>entry.appId==='solidcraft'));
        for(const method of [null,'mcp','openWriter']){
          if(method)partial[method]=()=>{throw Error('incomplete part')};
          check(row(93).access==='none'&&!row(93).use);
          check(!scoped.choices().some(r=>r.window==='93'));
          await rejected(()=>scoped.share('93',signal));
          check(!current()&&!craftOwners.has(waiting.w));
          if(method)delete partial[method];
        }
        const stale=row(92);
        check(stale.access==='read-write'&&stale.path==='Documents/Other.sc');
        second.version++;
        await rejected(()=>stale.use(signal));
        const forbidden=()=>{unexpected++;throw Error('unexpected launch')};
        desktop.launch=forbidden;
        await rejected(fresh);
        scoped.model('solid','choice',{limit:{check:()=>({folder:'South'})}});
        await rejected(fresh);
        scoped.model('solid','first',{limit:{check:()=>({ordinary:true})}});
        desktop.launch=()=>second.w;
        await rejected(fresh);
        const title='桜 — Harbor 7';
        desktop.launch=forbidden;
        for(const name of ['',null,'..','bad/path','bad:name','bad\u200e','🌊'.repeat(61)])
          await rejected(()=>scoped.newSolidcraft(signal,request('new_design'),name));
        desktop.launch=(app,_title,_file,beside,ticket)=>{
          check(app==='solidcraft'&&!part&&ticket.designName===title&&Object.isFrozen(ticket));
          check(claimEditorCompanion(ticket,desktop,beside,app));
          part=editor(91,null,app,owner,true);
          part.w.solidcraftNewSettings=JSON.stringify({name:ticket.designName});
          return part.w;
        };
        const create=request('new_design'),opened=await scoped.newSolidcraft(signal,create,title);
        check(opened.designName===title&&!opened.path);
        desktop.launch=forbidden;
        check(opened.linked&&opened.app==='solidcraft'&&opened.status==='Ready'&&opened.window==='91');
        const linked=scoped.state().linked,first=current();
        check(linked.sharedView&&!linked.separateCursor&&linked.path==='Untitled'&&first);
        check(row(91).linked&&row(91).access==='read-write'&&!row(92).use&&scoped.tools(first).length===0);
        check(!registry.list().some(entry=>entry.appId==='solidcraft'));
        await rejected(fresh);
        await rejected(()=>scoped.share('92',signal));
        await rejected(()=>scoped.deckcraft(first,'inspect_document',{},signal,
          Object.freeze({...request('inspect_document'),tool:'mcp__deckcraft__inspect_document'})));
        await rejected(()=>write(1,request('measure')));
        await rejected(()=>write(1,{...request('execute')}));
        for(const extra of [{doc:91},{window:91},{window:92}])
          await rejected(()=>invoke('execute',{...extrude(1),...extra}));
        const spent=request('execute');
        await rejected(()=>write(1,spent,'wrong'));
        await rejected(()=>write(1,spent));
        for(const id of ['solidcraft-mcp','execute','inspect_design','save','edit.undo','undo','redo','cad-history'])
          await rejected(()=>scoped.run(first,id,{},signal));
        await scoped.history('undo',new Event('click'));
        check(!part.actions.length&&!second.actions.length&&current()===first);
        check(contents(await invoke('inspect_design')).distance===0);
        const token=request('execute');
        await write(8,token);
        await rejected(()=>write(20,token));
        check(contents(await invoke('measure')).distance===8&&part.actions.length===3);
        const hold=async(distance,cancel)=>{
          const wait=part.waiting=arm();
          wait.started=arm();
          const pending=write(distance,undefined,current(),cancel).then(value=>({value}),e=>({error:e.message}));
          await Promise.race([wait.started.promise,pending]);
          check(wait.entered&&scoped.state().busy);
          return ()=>{part.waiting=null;wait.release();return pending;};
        };
        second.w.workspace=1;
        let finish=await hold(10);
        switchTo(1,92);
        second.node.append(field);
        field.value='Width 32';field.focus();field.setSelectionRange(6,8);
        await rejected(()=>write(15));
        check(!(await finish()).error&&part.distance===10&&current()===first);
        check(desktop.active===92&&desktop.current===1&&!second.actions.length);
        check(document.activeElement===field&&field.value==='Width 32'&&field.selectionStart===6&&field.selectionEnd===8);
        field.remove();
        switchTo(0,91);
        finish=await hold(11);
        part.distance=12;part.version++;part.changed=true;
        part.input.dispatchEvent(new Event('change'));
        const changed=(await finish()).value;
        check(changed.applied===false&&changed.status==='document-changed'&&changed.link===current());
        check(current()&&current()!==first&&part.distance===12&&!changed.current);
        await rejected(()=>write(14,request('execute'),first));
        check(contents(await invoke('inspect_design')).distance===12);
        const controller=new AbortController(),prior=current();
        finish=await hold(13,controller.signal);
        controller.abort();
        check((await finish()).error&&current()&&current()!==prior&&part.distance===12);

        const join=async path=>{
          const choice=row(91);
          check(choice.path===path&&choice.access==='read-write'&&choice.use);
          await choice.use(signal);
          check(current()&&scoped.state().linked.sharedView);
          check(contents(await invoke('inspect_design')).distance===part.distance);
        };
        const save=async(path,args)=>{
          const id=current(),receipt=request('save');
          const answer=await invoke('save',args,receipt,id);
          check(!answer.isError&&answer.status==='saved'&&answer.savedPath===path&&contents(answer).path===path);
          check(!current()&&!craftOwners.has(part.w)&&part.file.path===path);
          await rejected(()=>invoke('save',args,receipt,id));
          await rejected(()=>write(15,request('execute'),id));
          await rejected(()=>fresh(create));
        };
        await save(source,{path:source});
        await join(source);
        await save(source,{});
        await join(source);
        await write(14);
        await save(copy,{path:copy});
        check(part.saved.length===3&&part.saved[0].distance===12&&part.saved[1].distance===12&&part.saved[2].distance===14);
        check(!unexpected,'a refused action attempted to launch a design');
        for(const reason of ['replace','move','thread','stop']){
          if(!current())await join(copy);
          finish=await hold(15);
          if(reason==='replace')part.file={path:copy};
          if(reason==='move')part.w.workspace=1;
          if(reason==='thread')scoped.model('other','resume');
          if(reason==='stop')scoped.stop();
          switchTo(1,92);
          part.w.workspace=0;
          switchTo(0,1);
          check((await finish()).error&&!current()&&part.distance===14&&!second.actions.length,reason);
        }
      }finally{
        scoped.stop();lifetime.abort();desktop.launch=launch;
        desktopMenu.pop();delete applicationIds.SolidCraft;
        for(const item of [part,second,waiting])if(item){
          item.dispose();item.node.remove();
          desktop.windows=desktop.windows.filter(w=>w!==item.w);
        }
        switchTo(0,1);
      }
    }""")
    print('PASS SolidCraft exact private writer, input focus, stale design, cancellation and retirement after each save')
    js("""async()=>{
      const lifetime=new AbortController(),launch=desktop.launch,windows=desktop.windows.slice();
      const items=[],title='桜 — Harbor 7',used=[title+'.sc',title+' 2.sc'];
      let inventory={complete:true,entries:used.map(path=>({path,directory:false}))};
      const scope={...host,storage:{...host.storage,accountFileContext:async()=>({owner,valid:()=>true,
        files:{inventory:async()=>inventory}})}};
      const app=qcodexDesktop(scope,currentSession,{signal:lifetime.signal,notify(){}});
      const linked=()=>app.state().linked?.link;
      const request=name=>Object.freeze({tool:'mcp__solidcraft__'+name,operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const invoke=(name,args={})=>app.solidcraft(linked(),name,args,signal,request(name));
      const move=(id,token=request('new_design'))=>app.newSolidcraftTab(id,signal,token,title);
      applicationIds.SolidCraft='solidcraft';
      desktopMenu.push({name:'SolidCraft'});
      switchTo(0,1);
      try{
        app.model('solid','tabs',{limit:{check:()=>({ordinary:true})}});
        // Some active shells claim a companion and pass on its title but
        // don't yet know about SolidCraft settings. Mount on the next turn.
        const caption=title+' — SolidCraft';
        const start=()=>app.newSolidcraft(signal,request('new_design'),title);
        for(const reason of ['unclaimed','wrong owner','already open','already mounted','loading a file','wrong title','wrong settings','wrong target']){
          const old={id:799,app:'solidcraft',workspace:0,ownerSub:owner,title:caption};
          if(reason==='already open')desktop.windows.push(old);
          desktop.launch=(name,shown,file,source,ticket)=>{
            if(reason!=='unclaimed')check(claimEditorCompanion(ticket,desktop,source,name));
            if(reason==='already mounted')craftEditors.set(old,{});
            if(reason==='wrong owner')old.ownerSub='other';
            if(reason==='loading a file')old.launchContext={path:'Documents/Other.sc'};
            if(reason==='wrong title')old.title='Other';
            if(reason==='wrong settings')old.solidcraftNewSettings='{}';
            if(reason==='wrong target'){
              old.ownerSub='other';
              old.solidcraftNewSettings=JSON.stringify({name:title});
            }
            if(!desktop.windows.includes(old))desktop.windows.push(old);
            return old;
          };
          await rejected(start);
          craftEditors.delete(old);
          check(old.solidcraftNewSettings===(reason==='wrong settings'?'{}':
            reason==='wrong target'?JSON.stringify({name:title}):undefined));
          desktop.windows=desktop.windows.filter(w=>w!==old);
        }
        desktop.launch=(app,shown,_file,beside,ticket)=>{
          check(app==='solidcraft'&&ticket.designName===title&&Object.isFrozen(ticket));
          check(claimEditorCompanion(ticket,desktop,beside,app));
          check(!claimEditorCompanion(ticket,desktop,beside,app));
          const item=editor(800+items.length,null,app,owner,true);
          items.push(item);
          item.w.title=shown;
          const bridge=craftEditors.get(item.w);
          craftEditors.delete(item.w);
          queueMicrotask(()=>craftEditors.set(item.w,bridge));
          return item.w;
        };
        const opened=await start();
        check(items[0].w.title===caption&&items[0].w.solidcraftNewSettings===JSON.stringify({name:title}));
        const list=(token=request('execute'))=>app.solidcraftDocuments(linked()??null,'document.list',undefined,signal,token);
        const select=(id,token=request('execute'),cancel=signal)=>app.solidcraftDocuments(linked()??null,'document.activate',id,cancel,token);
        check(/^draft_[0-9a-f]{32}$/.test(opened.documentId));
        const first=linked();
        await invoke('execute',{command:'solid.extrude',params:{distance:8}});
        check(items[0].distance===8&&items[0].saved.length===0);
        await rejected(()=>move(first+'x'));
        check(linked()===first&&items.length===1);
        const refused=request('new_design');
        items[0].version++;
        await rejected(()=>move(first,refused));
        check(linked()===first&&items.length===1);
        await invoke('inspect_design');
        await rejected(()=>move(first,refused));
        const transfer=request('new_design');
        const created=await move(first,transfer);
        const second=linked();
        check(created.linked&&second&&first!==second&&items.length===2&&created.window==='801');
        check(!craftOwners.has(items[0].w)&&craftOwners.has(items[1].w)&&desktop.windows.includes(items[0].w));
        await rejected(()=>move(second,transfer));
        await rejected(()=>app.solidcraft(first,'save',{},signal,request('save')));
        check(items[0].saved.length===0&&items[1].saved.length===0);
        await invoke('execute',{command:'solid.extrude',params:{distance:10}});
        inventory.complete=false;
        await rejected(()=>invoke('save'));
        check(linked()===second&&items[1].saved.length===0);
        inventory.complete=true;
        const reply=await invoke('save');
        check(reply.generatedPath===title+' 3.sc'&&reply.savedPath===reply.generatedPath&&!linked());
        check(items[1].saved[0].distance===10&&items[0].distance===8&&items[0].saved.length===0);
        const token=request('execute'),afterSave=await list(token);
        check(afterSave.documents.length===1&&afterSave.active_document_id===null&&
          afterSave.documents[0].document_id===opened.documentId&&afterSave.documents[0].name===title);
        await rejected(()=>list(token));
        await rejected(()=>select(created.documentId));
        await rejected(()=>select(opened.documentId,request('save')));
        await rejected(()=>select(opened.documentId,request('execute'),AbortSignal.abort()));
        check(!linked());
        // Verifying the newly saved file must not strand the earlier draft.
        items[1].w.launchContext={path:reply.savedPath};
        await app.directory(true).find(x=>x.window==='801').use(signal);
        check(JSON.parse((await invoke('inspect_design')).content[0].text).distance===10);
        const reopened=await list();
        check(reopened.active_document_id===null&&reopened.documents.length===1);
        check(reopened.documents[0].document_id===opened.documentId);
        await select(opened.documentId);
        check(linked()&&linked()!==first&&JSON.parse((await invoke('inspect_design')).content[0].text).distance===8);
        const save=await invoke('save',{path:'Small.sc'});
        check(!save.generatedPath&&save.savedPath==='Small.sc'&&items[0].saved[0].distance===8);
        check((await list()).documents.length===0);
        for(const change of ['input','move','replace','owner','binding','stop','thread']){
          app.model('solid','trial-'+change,{limit:{check:()=>({ordinary:true})}});
          const a=await app.newSolidcraft(signal,request('new_design'),title),item=items.at(-1);
          const b=await move(linked());
          const both=await list();
          check(both.documents.length===2&&both.active_document_id===b.documentId);
          check(both.documents.every(d=>d.path===null&&d.name===title&&Object.keys(d).length===3));
          const previous=linked();
          await select(a.documentId);
          check(linked()!==previous&&(await list()).active_document_id===a.documentId);
          await rejected(()=>app.solidcraft(previous,'save',{},signal,request('save')));
          await select(b.documentId);
          const current=linked();
          if(change==='input')item.version++;
          if(change==='move')item.w.workspace=1;
          if(change==='replace')item.file={path:null};
          if(change==='owner')item.w.ownerSub='elsewhere';
          if(change==='binding')item.w.launchContext={};
          if(change==='stop')app.stop();
          if(change==='thread')app.model('other','resumed');
          await rejected(()=>select(a.documentId));
          const revoked=change==='stop'||change==='thread';
          const remaining=await list();
          check(remaining.documents.length===(revoked?0:1)&&!remaining.documents.some(d=>d.document_id===a.documentId),change);
          check(revoked?!linked():linked()===current,change);
          check(!item.saved.length&&!craftOwners.has(item.w),change);
          item.w.workspace=0;item.w.ownerSub=owner;
          app.stop();
        }
      }finally{
        app.stop();lifetime.abort();desktop.launch=launch;
        desktopMenu.pop();delete applicationIds.SolidCraft;
        for(const item of items){item.dispose();item.node.remove();}
        desktop.windows=windows;
        switchTo(0,1);
      }
    }""")
    print('PASS SolidCraft preserves named drafts, one-use transfers, undo ownership and collision-free first saves')
    js("""async()=>{
      const lifetime=new AbortController(),windows=desktop.windows.slice(),location=desktop.accountFileLocation;
      const targets=['One.sc','Two.sc'].map((path,i)=>editor(980+i,path,'solidcraft',owner,true));
      const [a,b]=targets;
      const rows=targets.map(({file},i)=>({path:file.path,sha256:'c'.repeat(64),
        acceptedRevision:'019c6010-0000-0000-0000-000000000000.'+(i+1)}));
      for(const [i,t] of targets.entries())t.w.launchContext={...rows[i],owner,storage:'account'};
      const versions=new Map(rows.map(r=>[r.path,r]));
      const files={version:async path=>versions.get(path)};
      const storage={...host.storage,accountFileContext:async()=>({owner,valid:()=>true,files})};
      const documents={
        documentQuery:file=>({name:file.slice(11),app:'solidcraft',path:file.slice(11)}),
        async findDocuments(files,query,guard){
          guard();
          return {rows:[structuredClone(versions.get(query.path))],verify:async check=>check()};
        }
      };
      const app=qcodexDesktop({...host,storage},currentSession,{signal:lifetime.signal,documents,notify(){}});
      const token=(name='open')=>Object.freeze({tool:'mcp__solidcraft__'+name,operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      const current=()=>app.state().linked?.link;
      const switchFile=(path,auth=token(),cancel=signal)=>app.reopenSolidcraft(current(),path,cancel,auth);
      const open=path=>app.openDocument('/workspace/'+path,signal);
      const inspect=()=>app.solidcraft(current(),'inspect_design',{},signal,token('inspect_design'));
      desktop.accountFileLocation=file=>{
        const item=targets.find(t=>t.file.path===file.path);
        return item?{w:item.w,desktop}:null;
      };
      applicationIds.SolidCraft='solidcraft';
      desktopMenu.push({name:'SolidCraft'});
      switchTo(0,1);
      try{
        app.model('parts','prepare',{limit:{check:()=>({ordinary:true})}});
        await open('One.sc');
        const first=current();
        await rejected(()=>switchFile('Two.sc'));
        await rejected(()=>switchFile('One.sc'));
        check(current()===first);
        await app.solidcraft(first,'save',{},signal,token('save'));
        check(!current()&&a.saved.length===1);
        await open('Two.sc');
        const second=current();
        await rejected(()=>switchFile('One.sc',token('save')));
        await rejected(()=>switchFile('One.sc',token(),AbortSignal.abort()));
        await rejected(()=>app.reopenSolidcraft(first,'One.sc',signal,token()));
        await rejected(()=>open('One.sc'));
        check(second===current());
        const used=token(),previous=await switchFile('One.sc',used);
        check(previous.linked&&previous.path==='/workspace/One.sc'&&previous.window==='980');
        check(current()!==first&&current()!==second&&!craftOwners.has(b.w)&&craftOwners.has(a.w));
        await rejected(()=>switchFile('Two.sc',used));
        await inspect();
        const before=current();
        for(const change of [{acceptedRevision:rows[0].acceptedRevision},{sha256:'d'.repeat(64)}]){
          versions.set('Two.sc',{...rows[1],...change});
          await rejected(()=>switchFile('Two.sc'));
          check(current()===before);
        }
        versions.set('Two.sc',rows[1]);
        for(const change of ['closed','binding','editor','stamp','workspace','owner']){
          const binding=b.w.launchContext,file=b.file;
          if(change==='closed')b.w.closePending=true;
          if(change==='binding')b.w.launchContext={...binding};
          if(change==='editor')b.file={...file};
          if(change==='stamp')b.version++;
          if(change==='workspace')b.w.workspace++;
          if(change==='owner')b.w.ownerSub='different';
          await rejected(()=>switchFile('Two.sc'));
          check(current()===before&&!craftOwners.has(b.w),change);
          if(change==='stamp')b.version--;
          b.w.closePending=false;b.w.launchContext=binding;b.file=file;b.w.workspace=0;b.w.ownerSub=owner;
        }
        const bridge=craftEditors.get(b.w),writer=bridge.openWriter;
        bridge.openWriter=async()=>{throw Error('opening was interrupted')};
        await rejected(()=>switchFile('Two.sc'));
        bridge.openWriter=writer;
        check(current()===before&&craftOwners.has(a.w)&&!craftOwners.has(b.w));
        await inspect();
        const next=await switchFile('Two.sc');
        check(next.window==='981'&&current()!==before);
        app.model('parts','blocked',{limit:{check:()=>({folder:'Docs'})}});
        await rejected(()=>switchFile('One.sc'));
        app.stop();
        app.model('parts','again',{limit:{check:()=>({ordinary:true})}});
        await open('Two.sc');
        await rejected(()=>switchFile('One.sc'));
        app.model('other','later');
        check(!current()&&a.saved.length===1&&b.saved.length===0);
      }finally{
        app.stop();lifetime.abort();desktop.accountFileLocation=location;
        desktopMenu.pop();delete applicationIds.SolidCraft;
        for(const t of targets){t.dispose();t.node.remove();}
        desktop.windows=windows;
        switchTo(0,1);
      }
    }""")
    print('PASS SolidCraft revisits only exact saved versions, preserves the writer on refusal and never resaves to switch')
    js("""async()=>{
      const lifetime=new AbortController(),launch=desktop.launch,windows=desktop.windows.slice();
      const manual={app:'opencadstudio'};
      bindStudioOwner(manual,currentSession);
      check(manual.ownerSub===owner);
      for(const item of [{app:'cadcraft'},{app:'opencadstudio',ownerSub:'other'},
          {app:'opencadstudio',launchContext:{owner:'other'}}]){
        const before=item.ownerSub;
        await rejected(async()=>bindStudioOwner(item,currentSession));
        check(item.ownerSub===before);
      }
      await rejected(async()=>bindStudioOwner(manual,{...currentSession}));
      const scoped=qcodexDesktop(host,currentSession,{signal:lifetime.signal,notify(){}});
      const request=()=>Object.freeze({tool:'mcp__opencadstudio__new_drawing',operation:'op_'+crypto.randomUUID().replaceAll('-','')});
      applicationIds.OpenCADStudio='opencadstudio';
      desktopMenu.push({name:'OpenCADStudio'});
      switchTo(0,1);
      let mode='failed',count=0;
      try{
        scoped.model('drawing','first');
        const fresh=(ticket=request())=>scoped.newOpencadstudio(true,signal,ticket);
        desktop.launch=(app,title,record,beside,ticket)=>{
          check(beside===terminal&&claimEditorCompanion(ticket,desktop,terminal,app));
          const w={app,workspace:0,id:400+count++,ownerSub:owner};
          if(ticket.metric)w.opencadstudioNewSettings=JSON.stringify({metric:true});
          desktop.windows.push(w);
          const attempt=beginStudioMount(w);
          setTimeout(()=>{
            if(mode==='replaced')beginStudioMount(w).state='ready';
            attempt.state=mode==='failed'?'failed':'ready';
          },10);
          return w;
        };
        const token=request();
        const timer=setTimeout(()=>lifetime.abort(),3500);
        try{
          await rejected(()=>fresh(token));
          await rejected(()=>fresh(token));
          check(count===1&&!scoped.state().linked);
          mode='replaced';await rejected(fresh);
          check(count===2&&!scoped.state().linked);
          mode='manual';
          const result=await scoped.open('OpenCADStudio',signal);
          check(result.status==='Launched'&&!result.editor&&count===3&&!lifetime.signal.aborted);
        }finally{clearTimeout(timer);}
      }finally{
        scoped.stop();lifetime.abort();desktop.launch=launch;desktop.windows=windows;
        desktopMenu.pop();delete applicationIds.OpenCADStudio;
        switchTo(0,1);
      }
    }""")
    print('PASS failed and replaced OpenCADStudio mounts end promptly, ordinary launch stays on the Start screen')
    js("""async()=>{
      const lifetime=new AbortController(),opened=[],original=desktop.openAccountFile;
      const rows=['A','B'].map((folder,i)=>({path:folder+'/Same.dxf',sha256:'f'.repeat(64),
        acceptedRevision:'019c6010-0000-0000-0000-000000000000.'+(i+1)}));
      const files={version:async path=>rows.find(file=>file.path===path)};
      const storage={...host.storage,accountFileContext:async()=>({owner,valid:()=>true,files})};
      const documents={
        documentQuery:file=>({name:file.split('/').pop(),app:'cadcraft',path:file.startsWith('/workspace/')?file.slice(11):null}),
        async findDocuments(files,query,guard){guard();return {rows:structuredClone(rows),verify:async check=>check()};}
      };
      const local=qcodexDesktop({...host,storage},currentSession,{signal:lifetime.signal,documents,notify(){}});
      const request=(editor,file='Same.dxf')=>local.openDocument(file,signal,undefined,undefined,undefined,editor);
      const choose=(next,app)=>{
        const ticket=local.beginFileInput();
        check(ticket.offer===local.state().documents);
        local.model('drawings',next,{waiting:ticket.offer});
        return ticket.open('/workspace/B/Same.dxf',signal,'drawings',next,1,app);
      };
      Object.assign(applicationIds,{OpenCADStudio:'opencadstudio',CADCraft:'cadcraft'});
      desktopMenu.push({name:'OpenCADStudio'},{name:'CADCraft'});
      desktop.openAccountFile=(app,file,options)=>{
        check(options.matchAppOnly&&file.acceptedRevision===rows[1].acceptedRevision);
        opened.push([app,file.path]);throw Error('recorded before launch');
      };
      try{
        switchTo(0,1);
        local.model('drawings','first');
        await rejected(()=>request('opencadstudio','Same.docx'));
        check((await request('opencadstudio')).choices.length===2);
        await rejected(()=>choose('unrelated','cadcraft'));
        check(!opened.length);
        local.dismissDocuments();
        local.model('drawings','again');
        check((await request('opencadstudio')).choices.length===2);
        await rejected(()=>choose('reply',undefined));
        check(JSON.stringify(opened)==='[["opencadstudio","B/Same.dxf"]]',JSON.stringify(opened));
        local.model('drawings','files');
        check((await request()).choices.length===2);
        await rejected(()=>choose('ordinary',undefined));
        check(opened.length===2&&opened[1][0]==='cadcraft');
        local.model('drawings','stale');
        check((await request('opencadstudio')).choices.length===2);
        rows[1].acceptedRevision='019c6010-0000-0000-0000-000000000000.3';
        await rejected(()=>choose('replaced','opencadstudio'));
        check(opened.length===2);
      }finally{
        lifetime.abort();desktop.openAccountFile=original;desktopMenu.splice(-2);
        delete applicationIds.OpenCADStudio;delete applicationIds.CADCraft;
      }
    }""")
    print('PASS duplicate DXFs preserve editor choice, default CADCraft, exact path and version')
    js("""async()=>{
      const lifetime=new AbortController(), account={owner,valid:()=>true,files:{}};
      const scope={...host,tools:{createFFmpeg(){throw Error('unexpected worker')}},
        storage:{...host.storage,accountFileContext:async()=>account,mirrorFileContext:async()=>account}};
      const events=[],nodes=[];
      for(const [id,sub] of [[98,owner],[99,'other']]){
        const w={app:'files',id};
        const node=document.createElement('div');
        node.dataset.window=String(id);
        node.fileOwner=sub;
        node.appView={element:node};
        node.addEventListener('webos-account-folder-changed',e=>events.push([id,e.detail.directory]));
        document.body.append(node);nodes.push(node);desktop.windows.push(w);
      }
      let wait,seen=0;
      const documents={async convertRecording(args){
        seen++;args.check();
        check(args.files===account.files&&await args.openConflictMirror()===account.files);
        check(args.file==='/workspace/Audio/A.wav'&&args.output==='A.flac');
        if(wait)await wait.promise;
        args.check();
        return {path:'/workspace/Audio/A.flac'};
      }};
      const app=qcodexDesktop(scope,currentSession,{signal:lifetime.signal,documents,notify(){}});
      const request=()=>Object.freeze({operation:'op_'+crypto.randomUUID().replaceAll('-',''),tool:'mcp__files__convert_audio'});
      const convert=(r=request(),s=signal)=>app.convertAudio('/workspace/Audio/A.wav','A.flac',s,r);
      const active=desktop.active,space=desktop.current;
      try{
        await rejected(()=>convert());
        app.model('audio','1');
        await rejected(()=>convert({}));
        const r=request();
        wait=arm();
        const ok=convert(r);
        desktop.current=1;desktop.active=98;terminal.minimized=true;
        document.dispatchEvent(new Event('visibilitychange'));
        await rejected(()=>convert());
        wait.release();
        check((await ok).path==='/workspace/Audio/A.flac');
        check(desktop.active===98&&desktop.current===1&&seen===1);
        await rejected(()=>convert(r));
        const recording={file:'/workspace/Audio/A.wav',output:'A.flac'};
        app.model('audio','wrong-file',{recording:{...recording,file:'/workspace/Audio/B.wav'}});
        await rejected(()=>convert());
        app.model('audio','wrong-file',{recording});
        await rejected(()=>convert());
        app.model('audio','wrong-name',{recording:{...recording,output:'Other.flac'}});
        await rejected(()=>convert());
        check(seen===1);
        app.model('audio','named',{recording});
        await convert();
        app.model('audio','named');
        await rejected(()=>convert());
        check(seen===2&&events.length===2);
        events.pop();
        app.model('audio','3');
        for(const event of ['cancel','turn','revoked','stop','close']){
          const abort=new AbortController();
          wait=arm();
          const started=seen;
          const pending=convert(request(),abort.signal);
          await new Promise(r=>setTimeout(r,10));
          check(seen===started+1,event);
          if(event==='turn')app.model('audio','2');
          if(event==='cancel')abort.abort();
          if(event==='stop')app.stop();
          if(event==='revoked')unavailable.add('files');
          if(event==='close')lifetime.abort();
          wait.release();
          await rejected(()=>pending);
          unavailable.delete('files');
        }
        check(JSON.stringify(events)==='[[98,"Audio"]]');
      }finally{
        lifetime.abort();terminal.minimized=false;desktop.active=active;desktop.current=space;
        unavailable.delete('files');
        desktop.windows.splice(-2);
        nodes.forEach(node=>node.remove());
      }
    }""")
    print('PASS Files conversion remains bound through focus changes, refreshes only its owner and rejects stale requests')
    # This copy of the adapter gets a controlled Files inventory. Both locations
    # have the same content hash and separate account revision identities.
    js("""async()=>{
      const north=editor(61,'A/Same.docx','wordcraft',owner,true);
      const south=editor(62,'B/Same.docx','wordcraft',owner,true);
      const targets=[north,south];
      const rows=targets.map(({file},i)=>({path:file.path,sha256:'a'.repeat(64),acceptedRevision:'019c6010-0000-0000-0000-000000000000.'+(i+1)}));
      for(const [i,target] of targets.entries()){
        target.w.launchContext={...rows[i],owner,storage:'account'};
        target.text='Human draft '+i;
      }
      const originalLocation=desktop.accountFileLocation;
      const versions=new Map(rows.map(r=>[r.path,r]));
      const files={async version(path){return versions.get(path);}};
      const isolated={...host,storage:{...host.storage,accountFileContext:async()=>({owner,valid:()=>true,files})}};
      desktop.accountFileLocation=file=>{
        const item=targets.find(t=>t.file.path===file.path);
        return item?{w:item.w,desktop}:null;
      };
      const documents={
        documentQuery:file=>({name:'Same.docx',app:'wordcraft',path:file.startsWith('/workspace/')?file.slice(11):null}),
        async findDocuments(files,query,guard){
          guard();
          return {rows:rows.map(r=>({...r})),verify:async check=>check()};
        }
      };
      const local=qcodexDesktop(isolated,currentSession,{signal,documents,notify(){}});
      local.model('first','1');
      const request=()=>local.openDocument('Same.docx',signal);
      const answer=await local.open('/workspace/A/Same.docx',signal);
      check(answer.choices.length===2&&!local.state().linked&&!JSON.stringify(answer).includes('acceptedRevision'));
      local.directory();
      const conflict=await local.share('61',signal);
      check(!local.state().linked&&!conflict.choices&&!JSON.stringify(conflict).includes('Same.docx'));
      const reply=next=>{
        const ticket=local.beginFileInput();
        check(ticket&&ticket.offer===local.state().documents,'no active terminal submission');
        local.model('first',next,{waiting:ticket.offer});
        return ()=>ticket.open('Same.docx',signal,'first',next,1);
      };
      const stale=reply('2');
      south.version++;
      await rejected(stale);
      await rejected(stale);
      check(!local.state().linked);
      await request();
      const automatic=local.state().documents;
      local.model('first','auto',{waiting:automatic});
      check(automatic===local.state().documents);
      const held=reply('3');
      // A command cannot spend a pending human answer via a shell path.
      const again=await local.open('/workspace/B/Same.docx',signal);
      check(again.choices.length===2&&!local.state().linked);
      await rejected(held);
      const pick=reply('4');
      const result=await pick();
      await rejected(pick);
      check(result.window==='62'&&result.linked&&local.state().linked.path==='B/Same.docx');
      check(north.text==='Human draft 0'&&south.text==='Human draft 1');
      await rejected(()=>local.open('/workspace/A/Same.docx',signal));
      check(local.state().linked.window==='62');
      local.stop();
      // The first user message in a restored conversation can specify
      // the complete path, but a bare model command still cannot do this.
      const exact='/workspace/B/Same.docx';
      const full=local.beginFileInput();
      local.model('first','5');
      await rejected(()=>full.open(exact,signal,'first','4'));
      await rejected(()=>full.open(exact,signal,'first','5'));
      const stopped=local.beginFileInput();
      local.model('first','6');
      local.stop();
      await rejected(()=>stopped.open(exact,signal,'first','6'));
      const switched=local.beginFileInput();
      local.model('second','7');
      local.model('first','8');
      await rejected(()=>switched.open(exact,signal,'first','8'));
      const path=local.beginFileInput();
      local.model('first','9');
      const restored=await path.open(exact,signal,'first','9');
      check(restored.window==='62'&&restored.linked&&local.state().linked.path==='B/Same.docx');
      await rejected(()=>path.open(exact,signal,'first','9'));
      check(north.text==='Human draft 0'&&south.text==='Human draft 1');
      local.stop();
      local.leaveModel();
      // After a literal selection a missing sibling must not make the
      // remaining path eligible for a second automatic or shell dispatch.
      const removed=rows.pop();
      local.model('resumed','guard',{selectionOnly:true});
      await rejected(request);
      local.model('resumed','guard');
      await rejected(()=>local.open('/workspace/A/Same.docx',signal));
      local.directory();
      await rejected(()=>local.share('61',signal));
      check(!local.state().linked&&north.text==='Human draft 0');
      local.model('resumed','auto');
      await rejected(request);
      const deliberate=local.beginFileInput();
      local.model('resumed','new');
      check((await deliberate.search('Same.docx',signal,'resumed','new')).window==='61');
      await rejected(()=>deliberate.search('Same.docx',signal,'resumed','new'));
      local.stop();
      local.leaveModel();
      rows.push(removed);
      // Search by a complete filename. Expansion to a path does not
      // disambiguate a duplicate or override a named directory.
      const expanded='/workspace/A/Same.docx';
      const named=async(next,target)=>{
        const ticket=local.beginFileInput(),limit={check(cancel){
          ticket.verify(cancel,'resumed',next);
          return target;
        }};
        local.model('resumed',next,{waiting:ticket.offer,limit});
        return local.openDocument(expanded,signal);
      };
      check((await named('dupes',{name:'Same.docx'})).choices.length===2);
      check(!local.state().linked);
      local.dismissDocuments();
      rows.pop();
      await rejected(()=>named('folder',{name:'Same.docx',directory:'B'}));
      await rejected(()=>named('suffix',{name:'Other Same.docx'}));
      check(!local.state().linked);
      check((await named('unique',{name:'Same.docx',directory:'A'})).window==='61');
      local.stop();
      local.leaveModel();
      rows.push(removed);
      // An identical-byte replacement can invalidate the choice. Only
      // re-list other locations, once, in the immediate following turn.
      for(const mode of ['same','deleted','changed','away','stopped','missing']){
        local.model('resumed','list-'+mode);
        check((await request()).choices.length===2);
        const ticket=local.beginFileInput();
        local.model('resumed','choice-'+mode,{waiting:ticket.offer,limit:{},selectionOnly:true});
        const previous=rows[1].acceptedRevision;
        rows[1].acceptedRevision=previous+'8';
        await rejected(()=>ticket.open(exact,signal,'resumed','choice-'+mode,1));
        if(mode==='deleted')rows.pop();
        if(mode==='away')local.model('other','different');
        if(mode==='stopped')local.stop();
        local.model('resumed',mode==='missing'?null:'next-'+mode);
        if(mode==='same'){
          check((await request()).choices.length===2);
          await rejected(request);
        }else if(mode==='changed')await rejected(()=>local.openDocument(expanded,signal));
        else await rejected(request);
        check(!local.state().linked);
        if(mode==='deleted')rows.push(removed);
        rows[1].acceptedRevision=previous;
        local.leaveModel();
      }
      check(north.text==='Human draft 0'&&south.text==='Human draft 1');
      const freshChat=local.beginFileInput();
      local.model('resumed','10');
      check((await freshChat.open(exact,signal,'resumed','10')).window==='62');
      local.stop();
      local.leaveModel();
      const version=files.version;
      for(const status of [404,429,500,undefined]){
        files.version=async()=>{throw Object.assign(Error('private path or backend detail'),{status});};
        const hint=await local.open('/workspace/A/Absent.docx',signal).catch(e=>e.message);
        check(hint===(status===404?'File not found. Check the path or search in Files.':
          'Could not check the saved file. Try again later or check Files.'));
        check(!local.state().linked&&!local.state().busy);
      }
      files.version=version;
      const manual=await local.open('/workspace/A/Same.docx',signal);
      check(manual.window==='61'&&!local.state().linked);
      local.stop();
      desktop.accountFileLocation=originalLocation;
    }""")
    print('PASS duplicate exact command and numeric editor need a choice, stale draft refused, exact human selection, 404 versus temporary errors and corrected manual path')
    for case in ('stop','input','replace','message','cancel','focus','session'):
        share()
        js("gate=arm();window.client=new AbortController();run(()=>action(link(),client.signal))")
        page.wait_for_function("()=>gate.entered")
        js("""async which=>{
          await rejected(()=>action());
          if(which==='input')red.input.dispatchEvent(new Event('change'));
          if(which==='stop')api.stop();
          if(which==='replace')red.file={path:red.file.path};
          if(which==='message')api.model('second');
          if(which==='cancel')client.abort();
          if(which==='session')currentSession={public:{kind:'registered',sub:'member'}};
          if(which==='focus'){
            desktop.active=3;recordReviewVisibility(desktop,terminal);
            desktop.active=1;recordReviewVisibility(desktop,terminal);
          }
          gate.release();gate=null;
          if(which==='cancel'||which==='input'){
            check((await task).error&&link()&&calls===1&&red.text==='X'&&!blue.text);
            api.stop();
            return;
          }
          if(which==='focus'){
            check(!(await task).error&&link()&&calls===2&&red.text==='XX'&&!blue.text);
            api.stop();
            return;
          }
          const expected=which==='session'?2:1;
          check((await task).error&&!link()&&calls===expected&&red.text==='X'.repeat(expected)&&!blue.text);
        }""",case)
    js("life.abort();check(!api.choices().length&&!api.catalog().length)")
    expect(modal).to_have_count(0)
    assert js('dialogs')==0
    assert not errors,errors
    print('PASS Stop, overlap, typing, same-name replacement, focus away and back, thread, cancellation and sign-in changes')
    browser.close()
