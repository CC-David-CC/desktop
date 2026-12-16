import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/app.js',import.meta.url),'utf8');
const apps=readFileSync(new URL('../active-system/desktop-apps.js',import.meta.url),'utf8');
const beforeUnload=source.slice(source.indexOf("window.addEventListener('beforeunload'"),source.indexOf("window.addEventListener('pagehide'"));
const sessionEnd=source.slice(source.indexOf('async function countGuestFiles('),source.indexOf('let bootRecovery'));
const workspace=apps.slice(apps.indexOf('async function workspaceFileContext('),apps.indexOf('async function workspaceMirrorContext('))
  .replace("await import('./storage/browser/temporary-files.mjs')",'storage');

function fixture(kind='anonymous') {
  const session={public:{kind}},prompts=[],feedback=[],temporaryWorkspaces=new WeakMap();
  const rows=new Map([['',[{directory:true,name:'Documents'}]],['Documents',[]]]);
  let mutate;
  const files={async list(folder){return {entries:rows.get(folder)};}};
  const desktop={current:0,windows:[],root:{querySelectorAll:()=>[],querySelector:()=>null},saveLayout:()=>true,
    activateWindow(w){this.active=w.id;w.minimized=false;},launch(app){this.windows.push({app,id:5});return this.windows.at(-1);}};
  const tracker={changed:()=>false,quiesce(){},dispose(){}};
  const state={
    locationSession(){},currentSession:session,sessionEnding:false,accountTransition:false,guestPromotion:null,
    temporaryWorkspaces,storage:{createTemporaryFiles:()=>({files,mirror:{subscribe(listener){mutate=listener;}}})},
    surfaces:new Map([['Desktop',desktop]]),window:{addEventListener(name,fn){this[name]=fn;}},
    document:{activeElement:null},enabledApp:id=>id==='files',accountWindow:w=>!w.invalid,
    feedback:message=>feedback.push(message),confirmSessionEnd:async()=>({initial:[],tracker}),
    sessionDirtyWindows:()=>[],sameDirtyWindows:()=>true,sessionAccounts:new WeakMap(),
    closeBrowserSourcePages(){},closeAccountMirror(){},desktopLifecycle:null,
    identityTimer:null,clearInterval(){},stopGuest(){},location:{reload(){state.reloaded=true;}}
  };
  vm.runInNewContext(workspace+beforeUnload+sessionEnd,state);
  state.guestExitDialog=async(count,pending)=>{prompts.push({count,pending});return 'keep';};
  const warns=()=>{
    let warning=false;
    state.window.beforeunload({preventDefault(){warning=true;}});
    return warning;
  };
  return {state,desktop,rows,files,warns,prompts,feedback,session,change:()=>mutate()};
}

test('untouched guest, opened empty Files, and registered users end without guest prompts',async()=>{
  for(const mode of ['fresh','empty','registered']){
    const {state,warns,prompts}=fixture(mode==='registered'?'registered':'anonymous');
    if(mode==='empty')await state.workspaceFileContext();
    assert.equal(warns(),false);
    await state.endSession();
    assert.equal(state.reloaded,true);
    assert.deepEqual(prompts,[]);
  }
});

test('an unfinished transfer still warns on reload before any new file arrives',async()=>{
  const {state,session,warns}=fixture();
  await state.workspaceFileContext();
  state.guestPromotion={guest:session};
  assert.equal(warns(),true);
});

test('nested saved files are counted without reading bytes and Keep working leaves the session intact',async()=>{
  const {state,session,rows,change,warns,prompts,desktop}=fixture();
  await state.workspaceFileContext();
  rows.get('Documents').push({directory:true,name:'Team'},{name:'Report.codidoc'});
  rows.set('Documents/Team',[{name:'Report.pdf'}]);
  change();
  state.guestPromotion={guest:session};
  assert.equal(warns(),true);
  await state.endSession();
  assert.deepEqual(prompts,[{count:2,pending:true}]);
  assert.equal(state.currentSession,session);
  assert.equal(desktop.root.inert,false);
  assert.equal(state.sessionEnding,false);
  assert.equal(warns(),true);
});

test('a cancelled dirty-window check takes priority over the saved-file prompt',async()=>{
  const {state,session,rows,change,prompts}=fixture();
  await state.workspaceFileContext();
  rows.get('').push({name:'Report.pdf'});change();
  state.confirmSessionEnd=async()=>null;
  await state.endSession();
  assert.equal(state.currentSession,session);
  assert.deepEqual(prompts,[]);
});

test('Open Files restores an accessible minimized window only in the current workspace',async()=>{
  const {state,session,rows,change,desktop}=fixture();
  await state.workspaceFileContext();
  rows.get('').push({name:'Report.pdf'});change();
  const existing={app:'files',id:3,workspace:0,minimized:true,rolled:true};
  desktop.windows=[{...existing,id:1,workspace:1},{...existing,id:2,invalid:true},existing];
  state.guestExitDialog=async()=>'files';
  await state.endSession();
  assert.equal(desktop.active,3);
  assert.ok(!existing.minimized&&!existing.rolled&&!desktop.root.inert);
  assert.equal(state.currentSession,session);
});

test('a changed folder or unreadable guest listing prevents discard',async()=>{
  for(const during of ['scan','dialog','quiesce']){
    const {state,session,files,rows,change,feedback}=fixture();
    await state.workspaceFileContext();
    rows.get('').push({name:'Report.pdf'});change();
    if(during==='scan')files.list=async()=>{throw Error('unavailable');};
    state.guestExitDialog=async()=>{if(during==='dialog')change();return 'discard';};
    if(during==='quiesce')state.confirmSessionEnd=async()=>({initial:[],tracker:{changed:()=>false,quiesce:change,dispose(){}}});
    await state.endSession();
    assert.equal(state.currentSession,session);
    assert.match(feedback[0],/files/i);
    assert.ok(!state.reloaded);
  }
});

test('explicit discard ends once and a fresh session has no residual warning',async()=>{
  const {state,rows,change,warns}=fixture();
  await state.workspaceFileContext();
  rows.get('').push({name:'Report.pdf'});change();
  state.guestExitDialog=async(count,pending)=>{
    assert.equal(count,1);assert.equal(pending,false);
    return 'discard';
  };
  await state.endSession();
  assert.equal(state.reloaded,true);
  assert.equal(warns(),false);
});
