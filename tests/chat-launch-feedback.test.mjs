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
