import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/desktop-apps.js',import.meta.url),'utf8');
const from=source.indexOf('const reviewVisibility='),to=source.indexOf('function recordReviewVisibility',from);
assert.ok(from>=0&&to>from);
const scope=new vm.Script(source.slice(from,to)+'\n({attachCraftHost,craftEditors,craftOwners,approvedReviews})');

function setup(app='terminal-arm64'){
  const session={public:{kind:'registered',sub:'owner'}};
  const ctx={currentSession:session,craftOwners:new WeakMap(),window:new EventTarget(),Event,
    AbortController,DOMException,EventTarget,queueMicrotask};
  const desktop=scope.runInNewContext(ctx);
  const w={id:31,app},mount=new AbortController(),request=new AbortController();
  const registrations=new Map(),tokens=new WeakMap();
  let selected,notify;
  const host={w,desktop:{windows:[w]},storage:{signedInSubject:()=>ctx.currentSession.public.sub},commands:{
    bindDocument(fn){selected=fn;return ()=>{selected=null;};},
    documentToken(){
      const signal=selected();
      if(!signal||signal.aborted)return null;
      if(!tokens.has(signal))tokens.set(signal,crypto.randomUUID());
      return tokens.get(signal);
    },
    register(descriptor,fn){registrations.set(descriptor.id,fn);return ()=>registrations.delete(descriptor.id);}
  }};
  desktop.attachCraftHost(host,session);
  const f={w,ctx,session,host,mount,request,registrations,resource:{path:null},stamp:'initial',sent:[],results:[]};
  const command='terminal-send',args={text:'echo 42'};
  f.adapter={commands:[{id:command},{id:'terminal-read'}],
    resource:()=>f.resource,stamp:()=>f.stamp,onInput:fn=>{notify=fn;},
    review:()=>({details:'Send input',rows:[],mutation:true}),
    async execute(id,args,stamp,check){
      await check.refresh();
      check();
      f.sent.push(args.text);
      await f.during?.();
      return {status:'sent'};
    }};
  f.connect=()=>host.connectProgram(f.adapter,mount.signal);
  f.change=()=>{f.resource={path:null};notify();};
  f.invoke=(input=args)=>registrations.get(command)(input,{signal:request.signal});
  f.allow=async()=>{
    const editor=desktop.craftEditors.get(w),offer=await editor.capture();
    desktop.craftOwners.set(w,{editor,valid:()=>!f.withdrawn});
    desktop.approvedReviews.set(request.signal,{w,command,args:JSON.stringify(args),craft:{
      offer,check(){},async verified(){await f.checking?.();return !f.revoked;},
      finish(key,next){assert.equal(next.key,key);f.results.push(next);}
    }});
    return offer;
  };
  return f;
}

test('ordinary terminal and X11 mounts never get the program hook',()=>{
  for(const app of ['terminal','linux-x11','linux-x11-arm64','wordcraft'])
    assert.equal(setup(app).host.connectProgram,undefined);
});

test('registration needs the same mount, signed-in session, owner and exact command set',()=>{
  for(const change of [f=>{f.w.ownerSub='other';},f=>f.mount.abort(),f=>{f.host.desktop.windows=[];},
    f=>{f.ctx.currentSession={...f.session};},f=>{f.session.public.kind='anonymous';},
    f=>{f.adapter.commands.push({id:'extra'});},f=>{f.adapter.commands[0]={id:'notebook-run'};}]){
    const f=setup();
    change(f);
    assert.throws(f.connect,{name:'AbortError'});
    assert.equal(f.registrations.size,0);
  }
});

test('a registry entry by itself cannot issue input or reuse a consumed permission',async()=>{
  const f=setup();
  f.connect();
  assert.equal(f.w.ownerSub,'owner');
  await assert.rejects(f.invoke(),{name:'AbortError'});
  const offer=await f.allow();
  await assert.rejects(f.invoke({text:'echo 43'}),{name:'AbortError'});
  assert.deepEqual(await f.invoke(),{status:'sent'});
  await assert.rejects(f.invoke(),{name:'AbortError'});
  assert.deepEqual(f.sent,['echo 42']);
  assert.equal(f.results.length,1);
  f.mount.abort();
  assert.ok(offer.signal.aborted);
  assert.equal(f.registrations.size,0);
});

test('manual input, revoke, account changes and a same-title replacement block a pending write',async()=>{
  for(const change of [f=>{f.stamp='typed';},f=>{f.revoked=true;},f=>f.request.abort(),
    f=>{f.w.ownerSub='other';},f=>{f.ctx.currentSession={...f.session};},f=>{f.withdrawn=true;},
    f=>{const first=f.resource;f.change();f.resource=first;},f=>f.mount.abort()]){
    const f=setup();
    f.connect();
    await f.allow();
    f.checking=()=>change(f);
    await assert.rejects(f.invoke(),{name:'AbortError'});
    assert.deepEqual(f.sent,[]);
    assert.deepEqual(f.results,[]);
  }
});

test('a later switch can discard a receipt but cannot retract a dispatched command',async()=>{
  const f=setup();
  f.connect();
  await f.allow();
  f.during=f.change;
  await assert.rejects(f.invoke(),{name:'AbortError'});
  assert.deepEqual(f.sent,['echo 42']);
  assert.deepEqual(f.results,[]);
});
