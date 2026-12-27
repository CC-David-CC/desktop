import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const part = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
function setup({signedIn = true, qcodex = true, arm64 = true, phone = false, guitarcraft = false} = {}) {
  const subject = signedIn ? 'test-member' : null;
  const enabled = new Set(['terminal', ...(arm64 ? ['terminal-arm64'] : []), ...(qcodex ? ['qcodex'] : [])]);
  if(guitarcraft)enabled.add('guitarcraft');
  const feedback = [];
  const layout = {};
  const scope = vm.createContext({
    reference:{icons:{terminal:'terminal'}}, viewerProfile:{speech:false}, previewEnabled:()=>true,
    enabledApp:id=>enabled.has(id), signedInSubject:()=>subject,
    feedback:message=>feedback.push(message), accountApp:()=>null, isAccountApp:()=>false, accountApplications:()=>[],
    matchMedia:()=>({matches:phone}), accountWindow:w=>!w.ownerSub||w.ownerSub===subject,
    identityConfig:{identity:{issuer:'https://local.invalid'}}, localStorage:{setItem:(key,text)=>{layout.value=JSON.parse(text);}},
  });
  const {Desktop, applicationIds} = vm.runInContext(
    part('const layerAccountApps=', 'async function renewAccountSession(') +
    part('const desktopMenu=[', 'class Desktop {') + part('class Desktop {', '\n}\n') +
    '\n}\n({Desktop, applicationIds})', scope);
  const desk = Object.assign(Object.create(Desktop.prototype), {
    singleApp:phone, phoneApp:phone, mobile:phone, current:0, active:null, windows:[], nextId:1,
    layoutOwner:subject, config:{titleHeight:32}, viewport:{clientWidth:phone?390:1440, clientHeight:phone?844:900},
    closePopups(){}, render(){},
  });
  const programming = desk.applicationItems().find(i=>i.name==='Programming').children;
  const ids = programming.map(i=>applicationIds[i.name]);
  const audio=desk.applicationItems().find(i=>i.name==='Audio Tools')?.children ?? [];
  return {desk, ids, feedback, layout, audio:audio.map(i=>applicationIds[i.name])};
}

test('GuitarCraft follows its audio bundle for signed-in accounts and guests without requiring a terminal', () => {
  for (const signedIn of [false,true]) {
    const {desk,audio}=setup({signedIn,guitarcraft:true,qcodex:false,arm64:false});
    assert.equal(audio.filter(id=>id==='guitarcraft').length,1);
    const w=desk.launch('guitarcraft');
    assert.equal(w.app,'guitarcraft');
    assert.ok(w.title.includes('GuitarCraft'));
    assert.ok(!setup({signedIn}).audio.includes('guitarcraft'));
  }
});

test('qcodex is a signed-in launcher that can be packaged independently of Terminal (ARM64)', () => {
  const {desk, ids, feedback} = setup({signedIn:false});
  assert.ok(ids.includes('terminal-arm64'));
  assert.ok(!ids.includes('qcodex'));
  assert.equal(desk.launch('qcodex'), null);
  assert.match(feedback.at(-1), /Sign in/);
  assert.equal(desk.windows.length, 0);
  assert.ok(desk.launch('terminal-arm64'));
  const disabled = setup({qcodex:false});
  assert.ok(!disabled.ids.includes('qcodex'));
  assert.equal(disabled.desk.launch('qcodex'), null);
  const independent = setup({arm64:false});
  assert.ok(independent.ids.includes('qcodex'));
  assert.ok(!independent.ids.includes('terminal-arm64'));
  assert.ok(independent.desk.launch('qcodex'));
});

test('launch binds to this account, uses a readable window and stays out of automatic layout restore', () => {
  const {desk, ids, layout} = setup();
  assert.equal(ids.filter(id=>id==='qcodex').length, 1);
  assert.equal(ids.indexOf('qcodex'), ids.indexOf('terminal-arm64') + 1);
  const view = desk.launch('qcodex');
  assert.equal(view.title, 'qcodex');
  assert.equal(view.ownerSub, 'test-member');
  desk.fitWindow(view);
  assert.equal(view.w, 1440 - 72);
  assert.equal(view.h, 900);
  desk.toggleMaximize(view);
  assert.equal(view.w, 1000);
  assert.equal(view.h, 680);
  assert.equal(desk.saveLayout(), true);
  assert.equal(layout.value.windows.length, 0);
});

test('phone uses the whole screen and retains the caller’s return target', () => {
  const {desk} = setup({phone:true});
  const terminal = desk.launch('terminal-arm64');
  const view = desk.launch('qcodex');
  desk.fitWindow(view);
  assert.equal(view.returnTo, terminal.id);
  assert.equal(view.w, 390);
  assert.equal(view.h, 844);
});
