import test from 'node:test';
import assert from 'node:assert/strict';
import {mount} from '../active-system/webos-app-bridges/textcraft/mount.mjs';

async function workspace(t) {
  let calls = 0;
  const body = {};
  const previous = globalThis.document;
  const canvas = {focus(){ calls++; }};
  const frame = {
    isConnected: true,
    contentDocument: {getElementById: id => id === 'notecraft_canvas' ? canvas : null},
    closest: () => ({contains: node => node === frame})
  };
  const status = {setAttribute() {}};
  globalThis.document = {
    activeElement: body, body,
    createElement: tag => tag === 'iframe' ? frame : tag === 'p' ? status : {append() {}}
  };
  const choices = [];
  const owner = 'local';
  const context = {owner,valid: () => true};
  const host = {
    session: () => owner, w: {},
    storage: {workspaceOwner: () => owner, workspaceFileContext: async () => context,
      pickWorkspaceFile: async () => choices.shift()},
    ui: {prompt: async () => choices.shift(), confirm: async () => false}
  };
  const view = mount(host);
  t.after(() => {
    view.dispose();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const files = frame.textcraftFiles;
  files.ready();
  await view.ready;
  return {files,view,choices,status,calls: () => calls};
}

test('TextCraft never leaves a saved message on a newly edited document', async t => {
  const {files,status,view} = await workspace(t);
  files.status('Saved Garden.txt');
  files.setUnsaved(true);
  assert.equal(view.inspect().dirty, true);
  assert.equal(status.textContent, 'Unsaved changes in TextCraft.');
  files.setUnsaved(false);
  assert.equal(status.textContent, 'No unsaved changes.');
  files.setUnsaved(true);
  files.status('Saved Copy.txt');
  files.setUnsaved(false);
  assert.equal(status.textContent,'Saved Copy.txt');
});

test('TextCraft resumes typing after cancelling pickers or close and after an invalid name', async t => {
  const {files,view,choices,calls} = await workspace(t);
  choices.push(null, '/', null, '/', 'bad/name', null);
  files.setUnsaved(true);
  assert.equal(await files.saveAs('Draft', '.txt'), null);
  assert.equal(await files.saveAs('Draft', '.txt'), null);
  await assert.rejects(files.saveAs('Draft', '.txt'), /Enter a file name/);
  assert.equal(await files.open(['txt']), null);
  assert.equal(await view.requestClose(), false);
  assert.equal(calls(),5);
  assert.equal(view.inspect().dirty,true);
  document.activeElement = {};
  choices.push(null);
  await files.open(['txt']);
  assert.equal(calls(),5, 'another window keeps focus');
});
