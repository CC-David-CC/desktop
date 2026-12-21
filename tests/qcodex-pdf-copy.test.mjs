import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/desktop-apps.js',import.meta.url),'utf8');
const file=(name,digit)=>({path:'Documents/'+name+'.pdf',sha256:digit.repeat(64),
  acceptedRevision:'5c282a81-992a-4f8a-acd5-336329196a14.'+digit});
const full=f=>'/workspace/'+f.path;
const request=name=>Object.freeze({tool:'mcp__pdfcraft__'+name,operation:'op_'+crypto.randomUUID().replaceAll('-','')});

// Exercise the real Desktop Files and writer handoff with deterministic,
// local files, an in-memory editor and no browser or model connection.
async function fixture(change=()=>{}){
  const owner='member',session={public:{kind:'registered',sub:owner}};
  const terminal={id:1,app:'qcodex',workspace:0,ownerSub:owner};
  const original=file('Original','1'),copy=file('Copy','2');
  const files=[original,copy],opened=[],writes=[];
  const life=new AbortController(),cancel=new AbortController();
  const documents={
    documentQuery(raw) {
      const f=files.find(row=>raw===full(row));
      assert.ok(f);
      return {app:'pdfcraft',name:f.path.split('/').pop(),path:f.path};
    },
    async findDocuments(store,query,guard) {
      guard();
      return {rows:[{...files.find(f=>query.path===f.path)}],verify:async check=>check()};
    }
  };
  const events={original,copy,opened,writes,cancel,terminal};
  const desktop={
    windows:[terminal],current:0,active:1,root:{querySelector:()=>null},
    openAccountFile(app,file,{beside,source}) {
      assert.equal(app,'pdfcraft');
      assert.equal(claimEditorCompanion(source,this,beside,app),true);
      const w={id:this.windows.length+1,app,workspace:0,ownerSub:owner,launchContext:Object.freeze({...file})};
      this.windows.push(w);
      publicAppContent(app,this,w);
      return w;
    },
    accountFileLocation(file,app) {
      const w=this.windows.find(w=>w.app===app&&w.launchContext?.path===file.path);
      return w?{desktop:this,w}:null;
    },
    workWidth:()=>1240,viewport:{clientHeight:810},activateWindow(){},placeCompanion(){return false;}
  };
  class Element {
    dataset={};
    classList={contains:()=>true};
    isConnected=true;
    childElementCount=1;
    closest(){}
    replaceWith(){}
    replaceChildren(){}
  }
  let mount;
  const loader={
    async loadApp(){return {};},
    mountApp(entry,host) {
      const {promise:ready,resolve}=Promise.withResolvers(),controller=new AbortController();
      mount=()=>{
        mount=null;
        const w=host.w,resource=w.launchContext;
        const instance={w,key:{}};
        opened.push(instance);
        host.connectCraft({
          resource:()=>resource,stamp:()=>instance.key,
          capture:async()=>({key:instance.key}),
          async openWriter(offer,grant,signal) {
            assert.equal(offer.key,instance.key);
            assert.ok(grant.valid()&&!signal.aborted);
            instance.grant=grant;
            if(opened.length===2)await change(events);
          },
          async mcp({name},signal) {
            const {craft}=approvedReviews.get(signal);
            assert.equal(craft.writer,instance.grant);
            writes.push([w.id,name]);
            craft.finish();
            const result={applied:true,isError:false,content:[{type:'text',text:'{}'}]};
            if(name==='doc_save_copy')return {...result,status:'copied',copyVersion:{...copy}};
            return result;
          }
        },controller.signal);
        resolve();
      };
      return {element:new Element(),ready,signal:controller.signal,dispose:()=>controller.abort()};
    }
  };
  let tick=0;
  const sandbox=vm.createContext({
    window:new EventTarget(),document:new EventTarget(),crypto,queueMicrotask,structuredClone,
    AbortSignal,AbortController,Event,DOMException,currentSession:session,setInterval(){},
    loader,HTMLElement:Element,make:()=>new Element(),textButton(){},applyScreenKeyboardPolicy(){},
    previewApps:new Set(),desktopAgentOperations:null,accountRevision:v=>({acceptedRevision:v.acceptedRevision}),
    feedback(){},viewerProfile:{qcodexEditors:['pdfcraft']},desktopMenu:[{name:'PdfCraft'},{name:'Files'}],
    visibleMenuEntries:menu=>menu,enabledApp:()=>true,menuDisabledTitle:()=>false,
    applicationIds:{PdfCraft:'pdfcraft',Files:'files'},applicationName:(_,name)=>name,
    performance:{now:()=>tick},setTimeout(callback,ms){
      tick+=ms;
      assert.ok(tick<10000);
      mount?.();
      queueMicrotask(callback);
    }
  });
  const {qcodexDesktop,approvedReviews,claimEditorCompanion,publicAppContent,recordReviewVisibility}=
    vm.runInContext(source+`
      publicAppLoader=loader;
      publicAppHost=(desktop,w)=>({desktop,w});
      publicCommandRegistryPromise=Promise.resolve({scope:()=>({})});
      ({qcodexDesktop,approvedReviews,claimEditorCompanion,publicAppContent,recordReviewVisibility})
    `,sandbox);
  const host={signal:life.signal,w:terminal,desktop,session:()=>session,storage:{
    signedInSubject:()=>owner,accountFileContext:async()=>({owner,valid:()=>true,files:{
      version:async path=>({...files.find(f=>f.path===path)})
    }})
  }};
  const api=qcodexDesktop(host,session,{signal:life.signal,documents,notify(){}});
  recordReviewVisibility(desktop,terminal);
  api.model('chat','turn');
  await api.openDocument(full(original),cancel.signal);
  const linked=()=>api.state().linked;
  const first=linked();
  const run=async(name,path=full(copy))=>api.pdfcraft(first.link,name,{path},cancel.signal,request(name));
  const save=()=>run('doc_save_copy'),reopen=path=>run('doc_open',path);
  return {...events,linked,save,reopen};
}

test('Only the newly saved PDF gets a new writer and the original stays open',async()=>{
  const f=await fixture();
  await assert.rejects(f.reopen());
  await f.save();
  await f.reopen();
  assert.equal(f.opened.length,2);
  assert.equal(f.linked().path,f.copy.path);
  assert.ok(f.opened[0].grant.signal.aborted);
  assert.ok(f.opened[1].grant.valid());
  await assert.rejects(f.reopen());
  assert.deepEqual(f.writes,[[2,'doc_save_copy'],[3,'doc_open']]);
});

for(const [name,intervene] of Object.entries({
  'another revision with identical bytes':f=>{f.copy.acceptedRevision=f.original.acceptedRevision;},
  'a source edit':f=>{f.opened[0].key={};},
  'a replacement source window binding':f=>{f.opened[0].w.launchContext={...f.original};},
})){
  test('Refuse '+name+' after save and keep the original linked',async()=>{
    const f=await fixture();
    await f.save();
    intervene(f);
    await assert.rejects(f.reopen());
    assert.equal(f.opened.length,1);
    assert.ok(f.opened[0].grant.valid());
    assert.deepEqual(f.writes,[[2,'doc_save_copy']]);
  });
}

for(const [name,intervene] of Object.entries({
  'source edit':f=>{f.opened[0].key={};},
  'target replacement':f=>{f.opened[1].w.launchContext={...f.copy};},
  'busy writer':()=>{throw Error('busy');},
  'cancellation':f=>f.cancel.abort(),
})){
  test('Keep the original linked on '+name+' during writer setup',async()=>{
    const f=await fixture(intervene);
    await f.save();
    await assert.rejects(f.reopen());
    assert.equal(f.opened.length,2);
    assert.equal(f.linked().path,f.original.path);
    assert.ok(f.opened[0].grant.valid());
    assert.ok(f.opened[1].grant.signal.aborted);
    assert.deepEqual(f.writes,[[2,'doc_save_copy']]);
  });
}
