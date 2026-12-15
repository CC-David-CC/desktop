import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../active-system/app.js', import.meta.url), 'utf8');
const start = source.indexOf('  launch(app,title,recordContext) {');
const end = source.indexOf('\n  showTasks(', start);
assert.ok(start >= 0 && end > start);
const launch = new vm.Script('({' + source.slice(start,end) + '}).launch');

function desktop(subject) {
  const messages = [];
  const open = launch.runInNewContext({
    drakonApps: {}, learningGames: {}, integratedEditorNames: {}, signedInSubject: () => subject, enabledApp: () => true,
    feedback: text => messages.push(text), accountApp: () => null, isAccountApp: () => false
  });
  return {open, messages, windows: [], nextId: 1, current: 0,
    viewport: {clientHeight: 720}, workWidth: () => 1280,
    toggleMaximize() {}, closePopups() {}, render() {}};
}

for (const [id,name] of Object.entries({'open-webui':'Open WebUI','ai-chat':'AI Chat',mailcraft:'MailCraft'})) {
  test('guest launch names ' + name + ' and creates no window', () => {
    const desk = desktop(null);
    assert.equal(desk.open(id), null);
    assert.deepEqual(desk.messages, ['Sign in to use ' + name + '.']);
    assert.equal(desk.windows.length, 0);
  });
  test('signed-in launch assigns the ' + name + ' window to this account', () => {
    const desk = desktop('test-owner');
    const window = desk.open(id);
    assert.equal(window.title, name);
    assert.equal(window.ownerSub, 'test-owner');
    assert.deepEqual(desk.windows, [window]);
    assert.deepEqual(desk.messages, []);
  });
}

function linkedDesktop() {
  const start = source.indexOf('let pendingWebUI =');
  const end = source.indexOf('const previewApps=',start);
  const close = source.indexOf('  closePopups(){');
  const next = source.indexOf('  popupBackdrop()',close);
  assert.ok(start >= 0 && end > start && close >= 0 && next > close);
  let owner = null;
  const attempts = [];
  const location = {href:'https://example.org/?via=test&open=open-webui#desktop'};
  const desktop = {windows:[], launch: id => attempts.push(id),
    root:{querySelector:()=>({}),querySelectorAll:()=>[]}};
  const context = {URL, location, history:{replaceState:(_state,_title,url)=>location.href=url.href},
    signedInSubject:()=>owner,enabledApp:()=>true,surfaces:new Map([['Desktop',desktop]]),$:()=>null};
  const app = vm.runInNewContext(source.slice(start,end) +
    '\n({launchLinkedWebUI,' + source.slice(close,next) + '})', context);
  return {attempts, location, close:()=>app.closePopups.call(desktop),
    login:()=>{owner='tester';}, launch:()=>app.launchLinkedWebUI()};
}

test('dismissing the prompt consumes the link before a later sign-in', () => {
  const d=linkedDesktop();
  d.close();
  assert.equal(d.location.href, 'https://example.org/?via=test#desktop');
  d.login();
  d.launch();
  assert.deepEqual(d.attempts, []);
});
test('completing sign-in honors the link once and preserves the rest of the URL', () => {
  const d=linkedDesktop();
  d.login();
  d.close();
  d.launch();
  d.launch();
  assert.deepEqual(d.attempts, ['open-webui']);
  assert.equal(d.location.href, 'https://example.org/?via=test#desktop');
});
