import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {mount} from '../active-system/webos-app-bridges/metriccraft/mount.mjs';

const source = 'Documents/Departures.csv', report = 'Documents/Harbor.mcraft';
const readSHA = 'a'.repeat(64), writeSHA = 'b'.repeat(64);
const launch = {storage:'account', path:report, owner:'test', sha256:readSHA};

// Exercise mount, the existing WebHandle request loop and the public Files contract.
// The native editor, user choices and file data are entirely synthetic.
function fixture(t, launchContext) {
  const f = {owner:'test', session:{}, reads:[], writes:[], imports:[], bindings:[],
    prompts:[], picks:[], confirms:[], answers:[], actions:[], opened:[], revision:0,
    committed:0, saves:[], writer:null, poll:null};
  class Element extends EventTarget {
    constructor(tag) { super(); this.tag = tag; this.children = []; this.attributes = {}; }
    setAttribute(name,value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name]; }
    append(...children) { this.children.push(...children); }
    contains(el) { return el === this || this.children.some(child => child.contains(el)); }
    focus() { document.activeElement = this; }
    set src(url) {
      assert.match(url, /\/native\/index\.html$/);
      queueMicrotask(() => this.metriccraftHost.connect(editor));
    }
  }
  const canvas = new Element('canvas');
  const editor = {
    dirty: () => f.committed !== f.revision,
    revision: () => f.revision,
    snapshot: () => new Uint8Array([f.revision]),
    import(name,data) {
      if (f.rejectImport) throw Error('Invalid data');
      f.imports.push(name);
      f.revision++;
    },
    saved(revision) { f.committed = revision; f.saves.push(revision); },
    new_document() { f.revision = f.committed = 0; },
    open(data) { f.opened.push([...data]); f.revision = f.committed = data[0]; },
    take_request: () => f.actions.shift(),
    destroy() { f.destroyed = true; },
  };
  const doc = {activeElement:null, createElement: tag => new Element(tag)};
  for (const [key,value] of Object.entries({document:doc,window:new EventTarget()})) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(() => old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
  }
  t.mock.method(globalThis, 'setInterval', (callback,ms) => {
    assert.equal(ms,100);
    assert.equal(f.poll,null);
    f.poll = callback;
    return 1;
  });
  t.mock.method(globalThis, 'clearInterval', () => { f.poll = null; });
  const files = {
    async read(path) {
      f.reads.push(path);
      if (f.waitRead) await f.waitRead;
      return {data:new Uint8Array([5]),sha256:readSHA};
    },
    async write(path,data,expected) {
      f.writes.push({path, data:[...data], expected});
      if (f.waitWrite) await f.waitWrite;
      if (f.writeError) throw f.writeError;
      return {sha256:f.invalidAck ? '' : writeSHA};
    },
  };
  const w = {launchContext};
  const view = mount({
    w, signal:new AbortController().signal, session:() => f.session,
    storage:{
      workspaceOwner:() => f.owner,
      pickWorkspaceFile:async opts => { f.picks.push(opts); return f.answers.shift(); },
      workspaceFileContext:async () => ({files, owner:f.owner, valid:() => true,
        registerFileWriter(writer) { f.writer = writer; return () => { f.writer = null; }; }}),
    },
    ui:{
      prompt(label,options) { f.prompts.push({label,options}); return f.answers.shift(); },
      confirm(message,options) { f.confirms.push({message,options}); return f.answers.shift(); },
    },
    desktop:{updateAccountFileBinding(win, binding) {
      assert.equal(win,w);
      assert.equal(binding.owner,'test');
      f.bindings.push(binding);
    }},
  });
  t.after(() => { if (!f.destroyed) view.dispose(); });
  const [,frame,footer] = view.element.children;
  frame.contentDocument = {querySelector:sel => sel === 'canvas' ? canvas : null};
  const [status,button,help] = footer.children;
  return Object.assign(f,{view,frame,footer,status,button,help,canvas,editor,
    async send(action,...answers) { f.actions.push(action); f.answers.push(...answers); f.poll(); await settle(); },
    async imported() { await view.ready; await f.send('home.getData',source); },
    async saved() { await f.imported(); await f.send('file.save','Documents','Harbor'); },
  });
}

test('first minute starts on demand with import and reopen routes, no dialog or file access', async t => {
  const f = fixture(t);
  assert.equal(f.frame.inert,true);
  await f.view.ready;
  assert.equal(f.frame.inert,false);
  assert.equal(f.status.getAttribute('role'),'status');
  assert.equal(f.status.getAttribute('aria-atomic'),'true');
  assert.match(f.status.textContent,/Home → Get Data.*File → Open/);
  assert.equal(f.help.hidden,true);
  assert.equal(f.button.getAttribute('aria-expanded'),'false');
  assert.deepEqual([...f.reads,...f.writes,...f.confirms,...f.prompts,...f.picks],[]);
});

test('Help exposes license and correct native labels, Escape closes and returns focus', async t => {
  const f = fixture(t);
  await f.view.ready;
  const {button,help,footer} = f;
  assert.equal(button.type,'button');
  assert.equal(button.getAttribute('aria-controls'),help.id);
  button.dispatchEvent(new Event('click'));
  assert.equal(help.hidden,false);
  assert.equal(button.getAttribute('aria-expanded'),'true');
  assert.equal(document.activeElement,button);
  const [steps,link] = help.children;
  const text = steps.children.map(x => x.textContent).join(' ');
  assert.match(text,/Home → Get Data.*Table beside Report.*left.*Report → Insert → New page.*Save as.*File → Open/);
  assert.match(link.href,/\/legal\/NOTICES.txt$/);
  assert.equal(link.rel,'noopener');
  assert.equal(link.target,'_blank');
  link.focus();
  const escape = () => footer.dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{key:'Escape'}));
  assert.equal(escape(),false);
  assert.equal(help.hidden,true);
  assert.equal(button.getAttribute('aria-expanded'),'false');
  assert.equal(document.activeElement,button);
  assert.equal(escape(),true);
  assert.equal(f.actions.length + f.picks.length + f.writes.length,0);
});

test('Get Data shows the Table and new-page route with source inclusion, without rebinding', async t => {
  const f = fixture(t);
  await f.imported();
  assert.deepEqual(f.imports,['Departures.csv']);
  assert.deepEqual(f.reads,[source]);
  assert.equal(f.editor.dirty(),true);
  assert.deepEqual(f.bindings,[]);
  assert.match(f.status.textContent,/Imported Departures\.csv.*Table.*Report → Insert → New page.*Saving includes the data/);
  assert.equal(document.activeElement,f.canvas);
  await assert.rejects(f.writer(),/Finish saving/);
});

test('save confirms the canonical title path and revision, reopen preserves the new guidance', async t => {
  const f = fixture(t);
  await f.saved();
  assert.match(f.prompts[0].label,/\.mcraft/);
  assert.equal(f.prompts[0].options.value,'Untitled.mcraft');
  assert.deepEqual(f.writes,[{path:report,data:[1],expected:null}]);
  assert.deepEqual(f.bindings,[{owner:'test',path:report,sha256:writeSHA}]);
  assert.deepEqual(f.saves,[1]);
  assert.equal(f.editor.dirty(),false);
  assert.match(f.status.textContent,/Saved Harbor\.mcraft.*File → Open.*Table/);
  await f.send('file.new');
  assert.deepEqual(f.bindings.at(-1),{owner:'test',path:null,sha256:null});
  assert.match(f.status.textContent,/New report.*Home → Get Data/);
  await f.send('file.open',report);
  assert.deepEqual(f.opened,[[5]]);
  assert.deepEqual(f.bindings.at(-1),{owner:'test',path:report,sha256:readSHA});
  assert.match(f.status.textContent,/Opened Harbor\.mcraft.*Table.*Report → Insert → New page/);
});

test('cancel import, folder, prompt and discard leave the dirty report intact', async t => {
  const f = fixture(t);
  await f.imported();
  await f.send('home.getData',null);
  await f.send('file.save',null);
  assert.equal(f.prompts.length,0);
  await f.send('file.save','Documents',null);
  assert.match(f.status.textContent,/Save canceled.*unsaved/);
  await f.send('file.new',false);
  await f.send('file.open',report,false);
  f.answers.push(false);
  assert.equal(await f.view.requestClose(),false);
  assert.equal(f.confirms.length,3);
  assert.ok(f.confirms.every(row => row.options.danger && row.options.cancelLabel === 'Keep editing'));
  assert.equal(f.editor.dirty(),true);
  assert.equal(f.imports.length,1);
  assert.deepEqual([...f.writes,...f.opened,...f.bindings],[]);
});

test('invalid import and invalid report name offer recovery without changing the current report', async t => {
  const f = fixture(t);
  await f.view.ready;
  f.rejectImport = true;
  await f.send('home.getData',source);
  assert.match(f.status.textContent,/Invalid data.*Home → Get Data/);
  assert.equal(f.editor.dirty(),false);
  f.rejectImport = false;
  await f.send('home.getData',source);
  await f.send('file.save','Documents','../bad');
  assert.match(f.status.textContent,/valid file name/);
  assert.deepEqual(f.writes,[]);
  await f.send('file.save','Documents',' Harbor.mcraft ');
  assert.equal(f.writes[0].path,report);
});

test('save pending blocks duplicate writes and acknowledges only the recorded edit revision', async t => {
  const f = fixture(t);
  await f.imported();
  const pause = Promise.withResolvers();
  f.waitWrite = pause.promise;
  await f.send('file.save','Documents','Harbor');
  assert.match(f.status.textContent,/Saving Harbor\.mcraft/);
  f.poll();
  assert.deepEqual([...f.bindings,...f.saves],[]);
  await assert.rejects(f.writer(),/Finish saving/);
  assert.equal(await f.view.requestClose(),false);
  f.revision++;
  f.button.dispatchEvent(new Event('click'));
  pause.resolve();
  await settle();
  assert.equal(document.activeElement,f.button);
  assert.equal(f.writes.length,1);
  assert.deepEqual(f.saves,[1]);
  assert.equal(f.editor.dirty(),true);
  assert.match(f.status.textContent,/Newer edits are unsaved.*File → Save/);
  await f.send('file.save');
  assert.deepEqual(f.writes[1],{path:report,data:[2],expected:writeSHA});
  assert.deepEqual(f.saves,[1,2]);
});

for (const kind of ['offline','unconfirmed','collision','conflict']) {
  test(kind + ' leaves dirty edits and title recoverable, no automatic retry', async t => {
    const current = kind === 'conflict';
    const f = fixture(t,current ? launch : undefined);
    await f.imported();
    f.invalidAck = kind === 'unconfirmed';
    if (kind === 'offline') f.writeError = Error('Offline');
    if (current || kind === 'collision') f.writeError = Object.assign(Error('Conflict'),{status:409});
    await f.send('file.save',...current ? [] : ['Documents','Harbor']);
    for (let i=0;i<5;i++) f.poll();
    assert.equal(f.writes.length,1);
    assert.equal(f.writes[0].expected,current ? readSHA : null);
    assert.deepEqual(f.saves,[]);
    assert.equal(f.bindings.length,current ? 1 : 0);
    assert.equal(f.editor.dirty(),true);
    assert.match(f.status.textContent,current || kind === 'collision' ? /File → Save as/ : /Save unconfirmed.*Check Files/);
    f.invalidAck = false; f.writeError = null;
    await f.send('file.saveAs','Documents','Backup');
    assert.equal(f.writes[1].expected,null);
    assert.equal(f.bindings.at(-1).path,'Documents/Backup.mcraft');
    assert.equal(f.editor.dirty(),false);
  });
}

test('stale launch reports recovery, keeps inert canvas, starts no request loop and preserves title', async t => {
  const f = fixture(t,{...launch,sha256:'9'.repeat(64)});
  await assert.rejects(f.view.ready,/current revision/);
  assert.match(f.status.textContent,/Close this window and reopen.*Files/);
  assert.equal(f.frame.inert,true);
  const release = await f.writer(); release();
  assert.equal(f.frame.inert,true);
  assert.equal(f.poll,null);
  assert.deepEqual([...f.opened,...f.bindings,...f.writes],[]);
  assert.equal(await f.view.requestClose(),true);
});

test('failed Files ownership guard cannot reach a read, write or binding', async t => {
  const f = fixture(t,{...launch,owner:'other'});
  await assert.rejects(f.view.ready,/My files/);
  assert.equal(f.frame.inert,true);
  assert.deepEqual([...f.reads,...f.writes,...f.bindings],[]);
});

test('transfer blocks choice handling until released, disposal disconnects the native handle', async t => {
  const f = fixture(t);
  await f.view.ready;
  const release = await f.writer();
  assert.equal(f.frame.inert,true);
  await f.send('home.getData',source);
  assert.equal(f.picks.length,0);
  assert.equal(await f.view.requestClose(),false);
  release();
  assert.equal(f.frame.inert,false);
  f.poll(); await settle();
  assert.deepEqual(f.reads,[source]);
  f.view.dispose();
  assert.equal(f.writer,null);
  assert.equal(f.poll,null);
  assert.equal(f.destroyed,true);
});

test('changed session during save cannot confirm a binding, title or revision', async t => {
  const f = fixture(t);
  await f.imported();
  const pause = Promise.withResolvers();
  f.waitWrite = pause.promise;
  await f.send('file.save','Documents','Harbor');
  f.session = {};
  pause.resolve();
  await settle();
  assert.deepEqual([...f.bindings,...f.saves],[]);
  assert.equal(f.editor.dirty(),true);
  assert.doesNotMatch(f.status.textContent,/^Saved/);
});

test('Help clears the Desktop resize target on mouse and touch windows', async () => {
  const {readFile} = await import('node:fs/promises');
  const css = await readFile(new URL('../active-system/webos-app-bridges/metriccraft/workspace.css', import.meta.url), 'utf8');
  // The handle sits above the bottom right corner. A single-app phone has no grip.
  for (const [scope, grip] of [['.desktop', 24], ['.compact-desktop', 44]]) {
    const selector = scope + ':not(.single-app-phone) .metriccraft-workspace footer';
    const rules = css.split('}').map(part => part.trim()).filter(part => part.includes(selector + ' {'));
    assert.equal(rules.length, 1);
    const inset = Number(/padding-right:\s*([0-9]+)px/.exec(rules[0])?.[1]);
    assert(inset >= grip + 4, 'Help needs clearance beyond the resize handle');
  }
});
