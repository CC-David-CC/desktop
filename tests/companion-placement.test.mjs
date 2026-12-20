import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/app.js',import.meta.url),'utf8');
const start=source.indexOf('class Desktop {');
const end=source.indexOf('\n}\n',start)+2;
const Desktop=vm.runInNewContext('('+source.slice(start,end)+')',{
  learningGames:{},drakonApps:{},integratedEditorNames:{},enabledApp:()=>true,
  claimEditorCompanion:(ticket,desk,source,app)=>ticket?.app===app&&ticket.source===source&&ticket.desk===desk,
  accountApp:()=>null,isAccountApp:()=>false,applicationName:id=>id,signedInSubject:()=>'member',
  matchMedia:()=>({matches:false}),accountWindow:()=>true,windowHasChanges:()=>false,
  windowRect:({x,y,w,h})=>({x,y,w,h})
});

function setup(width=1295){
  return Object.assign(Object.create(Desktop.prototype),{
    singleApp:false,current:1,active:null,windows:[],nextId:1,workWidth:()=>width,
    viewport:{clientWidth:width,clientHeight:844},config:{titleHeight:32},root:{querySelector:()=>null},
    closePopups(){},render(){for(const w of this.windows)this.fitWindow(w);}
  });
}

for(const app of ['ai-chat','open-webui']){
  test(app+' keeps focus and other window geometry while using an adjacent calculator',async()=>{
    const desk=setup();
    const other=desk.launch('files');
    const original=JSON.stringify(other);
    const chat=desk.launch(app);
    const before=structuredClone(chat);
    const calc=desk.launch('calculator',undefined,undefined,chat);
    assert.equal(calc.focusWhenReady,false);
    assert.equal(desk.active,chat.id);
    assert.deepEqual([chat.x,chat.w,calc.x,calc.w],[0,647,647,648]);
    assert.equal(JSON.stringify(other),original);
    await desk.requestWindowClose(calc);
    assert.deepEqual(structuredClone(chat),before);
    assert.equal(desk.active,chat.id);
  });
}

test('companion honors right-side placement and subsequent manual changes',async()=>{
  const desk=setup();
  const chat=desk.launch('ai-chat');
  delete chat.restore;
  chat.tileSide='right';
  desk.render();
  const calc=desk.launch('calculator',undefined,undefined,chat);
  assert.deepEqual([calc.x,calc.w,chat.x,chat.w],[0,647,647,648]);
  await desk.requestWindowClose(calc);
  assert.equal(chat.tileSide,'right');
  desk.toggleMaximize(chat);
  desk.render();
  const next=desk.launch('calculator',undefined,undefined,chat);
  delete chat.tileSide;
  chat.x=123;
  chat.w=510;
  await desk.requestWindowClose(next);
  assert.equal(chat.x,123);
  assert.equal(chat.w,510);
});

test('narrow and explicit launches retain ordinary desktop behavior',()=>{
  for(const width of [860,1295]){
    const desk=setup(width);
    const chat=desk.launch('open-webui');
    const calc=desk.launch('calculator',undefined,undefined,width===860?chat:undefined);
    assert.equal(desk.active,calc.id);
    assert.equal(calc.focusWhenReady,true);
    assert.equal(calc.w,width);
    assert.equal(chat.w,width);
  }
});

test('delayed requests never displace a new foreground app',()=>{
  const desk=setup();
  const chat=desk.launch('ai-chat');
  const other=desk.launch('files');
  assert.equal(desk.launch('calculator',undefined,undefined,chat),null);
  assert.equal(desk.active,other.id);
  assert.equal(desk.windows.length,2);
  assert.equal(chat.w,1295);
});

for(const application of ['photocraft','vectorcraft'])test('only an authorized '+application+' copy can launch in the original workspace without taking focus',()=>{
  const desk=setup();
  const source=desk.launch('qcodex');
  const workspace=source.workspace;
  desk.current=2;
  const other=desk.launch('files');
  const before={...other};
  const ticket={app:application,source,desk};
  assert.equal(desk.launch(application,'Draft',undefined,source),null);
  const copy=desk.launch(application,'Draft',undefined,source,ticket);
  assert.equal(copy.workspace,workspace);
  assert.equal(copy.ownerSub,source.ownerSub);
  assert.equal(desk.current,2);
  assert.equal(desk.active,other.id);
  assert.deepEqual({...other},before);
});

test('CADCraft passes only the requested drawing units to a new window without taking focus',()=>{
  for(const metric of [false,true]){
    const desk=setup();
    const source=desk.launch('qcodex');
    const workspace=source.workspace;
    desk.current=2;
    const other=desk.launch('files');
    const before={...other};
    const ticket={app:'cadcraft',desk,source,metric};
    assert.equal(desk.launch('cadcraft',undefined,undefined,source),null);
    const drawing=desk.launch('cadcraft',undefined,undefined,source,ticket);
    assert.equal(drawing.workspace,workspace);
    assert.equal(drawing.ownerSub,source.ownerSub);
    assert.equal(drawing.cadcraftNewSettings,JSON.stringify({metric}));
    assert.equal(desk.current,2);
    assert.equal(desk.active,other.id);
    assert.deepEqual({...other},before);
    assert.equal(desk.launch('cadcraft').cadcraftNewSettings,undefined);
  }
});

test('only an authorized OpenCADStudio companion starts metric on the terminal workspace',()=>{
  const desk=setup();
  const source=desk.launch('qcodex'), workspace=source.workspace;
  desk.current=2;
  const other=desk.launch('files');
  const ticket={app:'opencadstudio',desk,source,metric:true};
  assert.equal(desk.launch('opencadstudio',undefined,undefined,source,{...ticket,app:'cadcraft'}),null);
  const drawing=desk.launch('opencadstudio',undefined,undefined,source,ticket);
  assert.equal(drawing.workspace,workspace);
  assert.equal(drawing.ownerSub,source.ownerSub);
  assert.equal(drawing.opencadstudioNewSettings,JSON.stringify({metric:true}));
  assert.equal(desk.current,2);
  assert.equal(desk.active,other.id);
  assert.equal(desk.launch('opencadstudio').opencadstudioNewSettings,undefined);
});
