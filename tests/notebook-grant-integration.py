import ast,os
from pathlib import Path
from playwright.sync_api import sync_playwright
desktop=Path(__file__).resolve().parents[1]
notebook=Path(os.environ['NOTEBOOK_SOURCE']).resolve()
runtime=Path(os.environ['WEBOS_RUNTIME']).resolve()
tree=ast.parse((desktop/'tests/qcodex-desktop.py').read_text())
fixture=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='fixture' for t in n.targets))
origin='https://desktop.test/'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/snap/bin/chromium',chromium_sandbox=True)
 page=browser.new_page(service_workers='block');page.set_default_timeout(10000)
 def route(r):
  path=r.request.url.removeprefix(origin)
  if not path:return r.fulfill(content_type='text/html',body='<body></body>')
  if path=='registry.mjs':return r.fulfill(path=runtime/'active-system/assets/desktop/command-registry.mjs',content_type='text/javascript')
  if path in ('program.mjs','cell-mcp.mjs'):return r.fulfill(path=notebook/path,content_type='text/javascript')
  return r.abort()
 page.route('**/*',route);page.goto(origin)
 page.add_style_tag(path=str(desktop/'active-system/style.css'))
 page.add_script_tag(path=str(desktop/'active-system/desktop-apps.js'))
 page.add_script_tag(content=fixture);page.evaluate('boot()')
 result=page.evaluate('''async()=>{
   const {connectNotebookProgram}=await import('/program.mjs');
   const event=()=>{const h=new Set();return {connect:f=>h.add(f),disconnect:f=>h.delete(f),emit:(s,e)=>{for(const f of h)f(s,e)}}};
   const w={id:91,ownerSub:owner,workspace:0,app:'notebook'},node=make('section','window');
   node.dataset.window='91';node.style.cssText='left:400px;top:20px;height:200px;width:320px';node.appView={element:node,signal};desktop.windows.push(w);document.body.append(node);recordReviewVisibility(desktop,w);
   const scope=registry.scope({windowId:'91',appId:'notebook',owner,guardDocumentResults:true,isOpen:()=>desktop.windows.includes(w)});
   const control={w,desktop,commands:scope,signal,storage:{signedInSubject}};
   attachCraftHost(control,currentSession);control.connectProgram=(adapter,s)=>bindProgram(control,currentSession,adapter,s);
   const shell={currentChanged:event()},app={shell},kernel={name:'python',status:'idle',connectionStatus:'connected'};
   const frame={contentWindow:{jupyterapp:app},contentDocument:new EventTarget(),parentElement:new EventTarget()};
   const ctx={kernelChanged:event(),session:{kernel}};
   let serial=0;
   class Cell{constructor(id,source){const changed=event();const shared={changed,source,getSource(){return this.source},setSource(v){this.source=v;changed.emit(this,{sourceChange:true})},undoManager:{stopCapturing(){}}};const outputs=[];outputs.get=i=>outputs[i];this.model={id,type:'code',sharedModel:shared,outputs,executionState:'idle',getMetadata(){},clearExecution(){}};this.isVisible=true;this.outputArea={future:{registerMessageHook(){}}}}static async execute(){return {content:{status:'ok'}}}}
   const book={isVisible:true,activeCellChanged:event(),selectionChanged:event(),widgets:[new Cell('first','a=1')],model:{defaultKernelLanguage:'python',cells:{changed:event()}}};
   book.activeCell=book.widgets[0];book.activeCellIndex=0;book.selectedCells=[book.activeCell];
   book.model.sharedModel={insertCell(i,row){book.widgets.splice(i,0,new Cell(row.id,row.source));book.model.cells.changed.emit();book.selectionChanged.emit()},deleteCell(i){book.widgets.splice(i,1);book.model.cells.changed.emit()}};
   const widget={sessionContext:ctx,content:book,disposed:event(),context:{pathChanged:event(),model:{}},isVisible:true};
   const attached=connectNotebookProgram(control,{app,widget,frame,current:()=>true,path:()=>null});
   const r=api.directory().find(x=>x.window==='91');check(r?.access==='read-write','actual program should be offered');
   const g=await api.share('91',signal);let value=await api.run(g.link,'notebook-cells',{action:'list'},signal);const id=value.cells[0].id;
   value=await api.run(g.link,'notebook-cells',{action:'write',id,revision:value.revision,source:'x=4'},signal);
   check(value.status==='changed'&&api.state().linked?.link===g.link,'real edit should not cancel its link');
   value=await api.run(g.link,'notebook-cells',{action:'insert',revision:value.revision,position:2,type:'code',source:'print(x)'},signal);
   check(value.status==='inserted'&&api.state().linked?.link===g.link,'real insert should not cancel its link');
   value=await api.run(g.link,'notebook-cells',{action:'list'},signal);check(value.cells.length===2,'list updated cells');
   const png='iVBORw0KGgo'+'A'.repeat(100000)+'==';
   book.widgets[0].model.outputs.push({toJSON:()=>({data:{'image/png':png}})});
   const image=await api.run(g.link,'notebook-cells',{action:'image',id,revision:value.revision,index:1},signal);
   check(image.data===png&&image.data.length>65536,'plot passes the scoped image limit');
   book.widgets[0].model.sharedModel.setSource('human edit');
   check(api.state().linked?.link!==g.link,'human edit invalidates old link');
   await rejected(()=>api.run(g.link,'notebook-cells',{action:'list'},signal));
   api.stop();attached.dispose();return {selfEdits:'passed',humanTakeover:'passed',cells:value.cells.length};
 }''')
 print('PASS actual Desktop grant with Notebook adapter',result)
 browser.close()
