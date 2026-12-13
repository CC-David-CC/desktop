import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const start = source.indexOf('class Desktop {');
const end = source.indexOf('\n}\n', start) + 2;
function setup(singleApp=true) {
  const runtime = {
    learningGames:{}, drakonApps:{}, integratedEditorNames:{}, enabledApp:()=>true,
    accountApp:()=>null, isAccountApp:()=>false, applicationName:name=>name,
    matchMedia:()=>({matches:singleApp}), accountWindow:w=>!w.invalid, windowHasChanges:()=>false
  };
  const view = Object.create(vm.runInNewContext('(' + source.slice(start, end) + ')', runtime).prototype);
  return Object.assign(view, {
    singleApp, current:1, active:null, windows:[], nextId:1, workWidth:()=>390,
    viewport:{clientHeight:844}, root:{querySelector:()=>null},
    toggleMaximize(){}, closePopups(){}, render(){}
  });
}

test('closing nested phone views returns through the same windows without losing drafts',async()=>{
  const desk=setup();
  const files=desk.launch('files'), editor=desk.launch('document-editor');
  editor.draft='uncommitted';
  const preview=desk.launch('pdf-viewer');
  await desk.requestWindowClose(preview);
  assert.equal(desk.active,editor.id);
  assert.equal(editor.draft,'uncommitted');
  await desk.requestWindowClose(editor);
  assert.equal(desk.active,files.id);
  await desk.requestWindowClose(files);
  assert.equal(desk.active,null);
});

test('closed, minimized, inaccessible and off-workspace parents are not restored',async()=>{
  for(const change of ['closed','minimized','invalid','workspace']){
    const desk=setup();
    const files=desk.launch('files'), child=desk.launch('pdf-viewer');
    if(change==='closed')await desk.requestWindowClose(files);
    else files[change]=change==='workspace'?2:true;
    assert.equal(desk.active,child.id);
    await desk.requestWindowClose(child);
    assert.equal(desk.active,null);
  }
});

test('a background close cannot steal focus and a refused close keeps the current view',async()=>{
  const desk=setup();
  const files=desk.launch('files'), reader=desk.launch('pdf-viewer');
  await desk.requestWindowClose(files);
  const appView={requestClose:async()=>false};
  desk.root.querySelector=()=>({appView});
  await desk.requestWindowClose(reader);
  assert.equal(desk.active,reader.id);
  assert.deepEqual(desk.windows,[reader]);
});

test('a desktop window or a new phone launch from Apps has no return target',async()=>{
  const desk=setup(false);
  desk.launch('files');
  assert.equal(desk.launch('pdf-viewer').returnTo,undefined);
  const phone=setup();
  phone.launch('files');
  phone.active=null;
  const app=phone.launch('calculator');
  assert.equal(app.returnTo,undefined);
  await phone.requestWindowClose(app);
  assert.equal(phone.active,null);
});
