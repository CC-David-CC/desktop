import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setImmediate as settle} from 'node:timers/promises';
import test from 'node:test';
import vm from 'node:vm';

const text=name=>readFileSync(new URL('../active-system/'+name,import.meta.url),'utf8');
const boot=text('bootstrap.js'),desktop=text('app.js');
const watcher=desktop.slice(desktop.indexOf('let reviewDesktopUpdate;'),desktop.indexOf('window.desktopLab='));
const original={id:'a'.repeat(64),release:'c'.repeat(40)};
const changed={...original,release:'d'.repeat(40)};
const marker='assets/desktop/cache-manifest.json';

async function fixture(first=original,second=original){
  const events={},paths=[],notices=[],dialogs=[],versions=[first,second];
  const register=(type,listener)=>{events[type]=listener;};
  let plain='',now=0,reloads=0,ready=false,dirty=false,form=false;
  const ctx=vm.createContext({
    AbortController,AbortSignal,performance:{now:()=>now},navigator:{onLine:true},
    location:{reload(){reloads++;}},setInterval(fn,delay){events.poll=fn;events.delay=delay;},
    window:{addEventListener:register},document:{
      addEventListener:register,hidden:false,createElement(){return{};},
      querySelector(selector){return selector==='.account-popup form'&&form;},
      documentElement:{classList:{toggle(name,on){assert.equal(name,'webos-update-ready');ready=on;}}},
      body:{append(script){paths.push(script.src);script.onload();}}
    },
    async fetch(path,init){
      paths.push(path);
      if(path==='viewer-profile.json')return {ok:true,json:async()=>({version:'webos-existing-viewer/1',apps:['files'],accountCanaries:['protected']})};
      assert.equal(path,marker);
      assert.equal(init.credentials,'omit');
      assert.equal(init.referrerPolicy,'no-referrer');
      assert.equal(init.cache,'no-store');
      assert.equal(init.redirect,'error');
      assert.equal(init.mode,'same-origin');
      const data=await versions.shift();
      if(data==='offline')throw Error('offline');
      return {ok:data!==null,json:async()=>data};
    },
    currentSession:{},sessionEnding:false,accountTransition:false,desktopLifecycle:null,
    guestPromotion:null,temporaryWorkspaces:new WeakMap(),sessionDirtyWindows:()=>dirty?[{}]:[],
    feedback:msg=>notices.push(msg),$:()=>({textContent:plain}),
    confirmDesktop(message,details){
      const answer=Promise.withResolvers();
      details.signal.addEventListener('abort',()=>answer.resolve(false),{once:true});
      dialogs.push({message,...details,answer});
      return answer.promise;
    }
  });
  vm.runInContext(watcher,ctx);
  await vm.runInContext(boot,ctx);
  await settle();
  return {ctx,paths,versions,events,dialogs,notices,
    get ready(){return ready;},get reloads(){return reloads;},
    click:(isTrusted=true)=>vm.runInContext('reviewDesktopUpdate',ctx)({isTrusted}),
    poll:async version=>{versions.push(version);await events.poll();},
    advance:ms=>{now+=ms;},set dirty(v){dirty=v;},set form(v){form=v;},set status(v){plain=v;}
  };
}

test('release read brackets startup, catches unchanged catalog with new parent and leaves previews alone',async()=>{
  const f=await fixture(original,changed);
  assert.deepEqual(f.paths,[marker,'viewer-profile.json','reference.js?simplified=1','terminal.js?simplified=1','desktop-apps.js?simplified=1','app.js?simplified=1',marker]);
  assert.deepEqual(f.ctx.window.CODI_VIEWER_PROFILE.accountCanaries,['protected']);
  assert.equal(f.ready,true);
  assert.equal(f.notices.length,1);
  assert.equal(f.dialogs.length,0);
  assert.equal(f.reloads,0);
  await f.poll(original);
  assert.equal(f.ready,false);
  f.status='Saving an important document';
  await f.poll({...original,id:'e'.repeat(64)});
  assert.equal(f.ready,true);
  assert.equal(f.notices.length,1);
});

test('an unavailable or malformed marker leaves the page usable and establishes no false update',async()=>{
  const f=await fixture('offline',null);
  for(const data of [{id:'x'},{id:'f'.repeat(64),release:'invalid'},null,'offline',{id:original.id}]){
    await f.poll(data);
    assert.equal(f.ready,false);
  }
  await f.poll({id:'f'.repeat(64)});
  assert.equal(f.ready,true);
  await f.poll(null);
  assert.equal(f.ready,true);
  assert.equal(f.reloads,0);
});

test('visible five-minute checks, foreground, reconnection and page restore coalesce in-flight reads',async()=>{
  const f=await fixture();
  assert.equal(f.events.delay,300000);
  f.ctx.document.hidden=true;
  f.advance(301000);
  await f.events.poll();
  await f.events.focus();
  assert.equal(f.paths.length,7);
  f.ctx.document.hidden=false;
  const pending=Promise.withResolvers();
  f.versions.push(pending.promise);
  const returning=f.events.visibilitychange();
  f.events.focus();f.events.online();f.events.pageshow({persisted:true});
  assert.equal(f.paths.length,8);
  pending.resolve(changed);
  await returning;
  assert.equal(f.ready,true);
  f.ctx.navigator.onLine=false;
  await f.events.poll();
  assert.equal(f.paths.length,8);
  f.ctx.navigator.onLine=true;
  f.versions.push(original);
  await f.events.online();
  assert.equal(f.ready,false);
  f.advance(30001);
  f.versions.push(changed);
  f.events.focus();
  await settle();
  assert.equal(f.ready,true);
  assert.equal(f.reloads,0);
});

test('guest files, dirty edits, interrupted sessions and untrusted clicks never trigger a reload',async()=>{
  const f=await fixture(original,changed);
  await f.click(false);
  f.dirty=true;await f.click();f.dirty=false;
  f.form=true;await f.click();f.form=false;
  f.ctx.accountTransition=true;await f.click();f.ctx.accountTransition=false;
  f.ctx.temporaryWorkspaces.set(f.ctx.currentSession,{revision:1});
  await f.click();
  assert.equal(f.paths.length,7);
  assert.equal(f.dialogs.length,0);
  assert.equal(f.reloads,0);
});

test('a withdrawal, stale session, new edit or failure before confirmation cannot accept the update',async()=>{
  for(const reason of ['withdrawal','account','edit','offline','rollback']){
    const f=await fixture(original,changed);
    f.versions.push(reason==='offline'?'offline':changed);
    const done=f.click();
    await settle();
    if(reason!=='offline'){
      const dialog=f.dialogs[0];
      if(reason==='account')f.ctx.currentSession={};
      if(reason==='edit')f.dirty=true;
      if(reason==='rollback'){
        await f.poll(original);
        assert.equal(dialog.signal.aborted,true);
      }
      dialog.answer.resolve(reason!=='withdrawal');
    }
    await done;
    assert.equal(f.reloads,0,reason);
  }
});

test('one confirmed reload, with cancel first and an explicit warning about lost work',async()=>{
  const f=await fixture(original,changed);
  f.versions.push(changed);
  const done=f.click();
  await settle();
  await f.click();
  assert.equal(f.dialogs.length,1);
  const dialog=f.dialogs[0];
  assert.equal(dialog.cancelLabel,'Later');
  assert.equal(dialog.confirmLabel,'Reload now');
  assert.equal(dialog.requireTrustedClick,true);
  assert.match(dialog.message,/Save your work first/);
  assert.match(dialog.message,/stops commands/);
  assert.equal(f.reloads,0);
  dialog.answer.resolve(true);
  await done;
  assert.equal(f.reloads,1);
});
