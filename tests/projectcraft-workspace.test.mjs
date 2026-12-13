import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mount} from '../active-system/webos-app-bridges/projectcraft/mount.mjs';

const owner = 'fiction';
const project = 'Documents/Workshop.projectcraft';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encoder = new TextEncoder();
const decode = bytes => new TextDecoder().decode(bytes);
const turn = () => new Promise(resolve => setImmediate(resolve));
const launch = (path = project, content = 'First task') =>
  ({storage:'account', owner, path, sha256:hash(content)});

class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tag = tag;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    if (tag === 'iframe') {
      this.contentDocument = new EventTarget();
      const canvas = new Element('canvas');
      this.contentDocument.querySelector = name => name === 'canvas' ? canvas : null;
    }
  }
  append(...items) { this.children.push(...items); }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  focus() { document.activeElement = this; }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
}

// Minimal implementations of the public WebHandle and Files contracts. No real timers or storage.
async function fixture(t, {launchContext, guest = false, failStart = false, foreign = false} = {}) {
  const originals = [globalThis.window, globalThis.document];
  globalThis.window = Object.assign(new EventTarget(), {matchMedia: () => ({matches:guest})});
  globalThis.document = {createElement:tag=>new Element(tag), body:{}, activeElement:null};
  document.activeElement = document.body;
  const lifetime = new AbortController();
  const session = {public:{kind:guest ? 'anonymous' : 'registered'}};
  const files = new Map([[project,'First task'],['Documents/Bad.projectcraft','corrupt'],['Documents/Source.csv','Task Name\nFirst']]);
  const x = {files, session, changes:[], writes:[], reads:[], prompts:[], picks:[], dialogs:[], confirms:[],
    actions:[], current:'', saved:'', editing:false, checks:0, destroyed:0, imported:false};
  const editor = {
    take_request: () => x.actions.shift(),
    dirty() { x.checks++; return x.editing || x.imported || x.saved !== x.current; },
    open(name,bytes) {
      if (decode(bytes)==='corrupt') throw Error('Invalid project');
      x.current = x.saved = decode(bytes);
      x.imported = !name.endsWith('.projectcraft');
      x.editing = false;
    },
    suggested_name: () => 'Project.projectcraft',
    snapshot() { x.editing = false; return x.current; },
    saved(name,snapshot) {
      assert.match(name,/\.projectcraft$/);
      x.saved = snapshot;
      x.imported = false;
    },
    export: format => format + ' ' + x.current,
    destroy() { x.destroyed++; },
  };
  const ctx = {
    owner:foreign ? 'other' : owner,
    valid: () => x.session === session && !lifetime.signal.aborted,
    registerFileWriter(writer) { x.transfer = writer; return () => { x.transfer = null; }; },
    files:{
      async read(path, {signal}) {
        signal.throwIfAborted();
        x.reads.push(path);
        if (!files.has(path)) throw Error('File unavailable');
        return {data:encoder.encode(files.get(path)), sha256:hash(files.get(path))};
      },
      async write(path, bytes, expected, {signal}) {
        signal.throwIfAborted();
        x.writes.push({path, body:decode(bytes), expected});
        if (x.delay) await x.delay.promise;
        if (x.fail) throw Error('Storage unavailable.');
        if (x.badReceipt) return {sha256:'invalid'};
        if ((files.has(path) ? hash(files.get(path)) : null) !== expected) throw Object.assign(Error('Conflict'),{status:409});
        files.set(path, decode(bytes));
        return {sha256:hash(bytes)};
      },
    },
  };
  const w = {launchContext};
  const host = {
    w, signal:lifetime.signal, session:()=>x.session,
    storage:{
      workspaceOwner:()=>owner, workspaceFileContext:async()=>ctx,
      pickWorkspaceFile:async({foldersOnly})=>{
        assert(x.picks.length);
        x.dialogs.push(foldersOnly?'folder':'open');
        return x.picks.shift();
      },
    },
    desktop:{updateAccountFileBinding(win,entry) {
      assert.equal(win,w);
      assert.equal(entry.owner,owner);
      x.changes.push(entry);
    }},
    ui:{
      prompt:async()=>{ assert(x.prompts.length); return x.prompts.shift(); },
      confirm:async(_,opts)=>{ x.dialogs.push(opts.title); assert(x.confirms.length); return x.confirms.shift(); },
    },
  };
  const interval = {};
  t.mock.method(globalThis,'setInterval',(fn,ms)=>{assert.equal(ms,100); x.tick=fn; return interval;});
  t.mock.method(globalThis,'clearInterval',token=>{if (token===interval) x.tick=null;});
  const view = x.view = mount(host);
  t.after(()=>{
    view.dispose();
    lifetime.abort();
    [globalThis.window,globalThis.document]=originals;
  });
  const [,frame,bar] = view.element.children;
  const [status,controls,tips] = bar.children;
  Object.assign(x,{frame,bar,status,tips,buttons:Object.fromEntries(controls.children.map(b=>[b.textContent,b]))});
  x.press = async label => { assert(x.buttons[label], 'Expected '+label+' file control'); x.buttons[label].click(); await turn(); };
  x.choose = name => { x.picks.push('Documents'); x.prompts.push(name); };
  x.native = async action => { x.actions.push(action); x.tick(); await turn(); };
  x.edit = (text,event='input') => {
    x.current=text;
    frame.contentDocument.dispatchEvent(new Event(event));
    x.tick();
  };
  x.inertAtStartup = frame.inert;
  x.saveDisabledAtStartup = x.buttons.Save?.disabled;
  await turn();
  if (!foreign) {
    if (failStart) frame.projectcraftHost.fail('Renderer unavailable');
    else frame.projectcraftHost.connect(editor);
  }
  await turn();
  return x;
}

test('compact help is opt-in, labelled and dismissible. Idle polling skips native dirty checks', async t=>{
  const x=await fixture(t);
  await x.view.ready;
  assert.equal(x.inertAtStartup,true);
  assert.equal(x.saveDisabledAtStartup,true);
  assert.equal(x.frame.inert,false);
  assert.deepEqual(Object.keys(x.buttons),['Open','Save','Save As','Help']);
  assert.equal(x.status.attrs.role,'status');
  assert.match(x.status.textContent,/New Task.*double-click/);
  assert(x.tips.hidden);
  assert.equal(x.buttons.Help.attrs['aria-controls'],x.tips.id);
  await x.press('Help');
  assert(!x.tips.hidden);
  assert.equal(x.buttons.Help.attrs['aria-expanded'],'true');
  assert(x.tips.children.some(n=>n.textContent.includes('F2')));
  assert(x.tips.children.some(n=>n.textContent.includes('Ctrl+S')));
  assert.match(x.tips.children.at(-1).href,/legal\/NOTICES.txt$/);
  x.bar.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
  assert(x.tips.hidden);
  assert.equal(document.activeElement,x.buttons.Help);
  const initial=x.checks;
  for(let i=0;i<30;i++)x.tick();
  assert.equal(x.checks,initial);
  assert.deepEqual(x.dialogs,[]);
});

test('native edit state covers uncommitted cells, undo, discard and transfer', async t=>{
  const x=await fixture(t,{guest:true});
  assert.match(x.status.textContent,/double-tap/);
  x.files.delete(project);
  x.editing=true;
  x.edit('','keydown');
  assert.match(x.status.textContent,/Unsaved changes.*temporary/);
  await assert.rejects(x.transfer(),/Finish saving/);
  x.confirms.push(false,true);
  assert.equal(await x.view.requestClose(),false);
  assert.equal(await x.view.requestClose(),true);
  x.editing=false;
  x.edit('','keyup');
  assert.equal(x.status.textContent,'No unsaved changes.');
  const release=await x.transfer();
  assert(x.buttons.Open.disabled && x.buttons.Save.disabled && x.frame.inert);
  assert.equal(await x.view.requestClose(),false);
  await x.press('Open');
  await x.press('Save');
  assert.deepEqual(x.writes,[]);
  release();
  assert(!x.frame.inert && !x.buttons.Save.disabled);
  x.edit('First task','pointerup');
  x.choose('Workshop');
  await x.press('Save');
  assert.match(x.status.textContent,/Saved Workshop.projectcraft in temporary Files/);
});

test('invalid name, cancelled picker, failed save, invalid receipt, then successful retry',async t=>{
  const x=await fixture(t);
  x.files.delete(project);
  x.edit('Prepare slides');
  x.picks.push(null);
  await x.press('Save');
  x.choose(null);
  await x.press('Save');
  x.choose('bad/name');
  await x.press('Save');
  assert.match(x.status.textContent,/Unsaved changes.*file name/);
  assert.equal(x.writes.length,0);
  for (const key of ['fail','badReceipt']) {
    x[key]=true;
    x.choose('Workshop');
    await x.native('save');
    assert.match(x.status.textContent,/Unsaved changes.*Save As/);
    assert.equal(x.status.dataset.state,'error');
    assert.equal(x.changes.length,0);
    assert.equal(x.files.has(project),false);
    await assert.rejects(x.transfer(),/Finish saving/);
    x[key]=false;
  }
  x.choose('Workshop');
  await x.press('Save');
  assert.deepEqual(x.changes,[{owner,path:project,sha256:hash('Prepare slides')}]);
  assert.equal(x.status.textContent,'Saved Workshop.projectcraft in Files.');
  assert.equal(x.files.get(project),'Prepare slides');
  assert.equal(await x.view.requestClose(),true);
});

test('a later edit is dirty after an older snapshot completes and uses that revision on retry',async t=>{
  const x=await fixture(t,{launchContext:launch()});
  assert.equal(x.status.textContent,'Opened Workshop.projectcraft from Files.');
  assert.deepEqual(x.changes,[{owner,path:project,sha256:hash('First task')}]);
  x.edit('Second task');
  x.delay=Promise.withResolvers();
  await x.press('Save');
  assert.match(x.status.textContent,/Saving/);
  assert(x.buttons.Save.disabled && !x.frame.inert);
  assert.equal(await x.view.requestClose(),false);
  await assert.rejects(x.transfer(),/Finish saving/);
  x.edit('Third task','keyup');
  await x.press('Save');
  assert.equal(x.writes.length,1);
  x.delay.resolve();await turn();
  assert.equal(x.saved,'Second task');
  assert.equal(x.current,'Third task');
  assert.match(x.status.textContent,/Unsaved changes.*newer edits/);
  assert(!x.status.textContent.includes('Saved '));
  await assert.rejects(x.transfer(),/Finish saving/);
  x.confirms.push(false);
  assert.equal(await x.view.requestClose(),false);
  await x.native('save');
  assert.deepEqual(x.writes.map(w=>w.expected),[hash('First task'),hash('Second task')]);
  assert.equal(x.saved,'Third task');
  assert.equal(x.status.textContent,'Saved Workshop.projectcraft in Files.');
  x.edit('Unconfirmed task','pointerup');
  assert.match(x.status.textContent,/^Unsaved changes/);
  assert(!x.status.textContent.includes('Saved '));
});

test('conflict leaves external version intact, Save As binds a new project',async t=>{
  const x=await fixture(t,{launchContext:launch()});
  x.files.set(project,'External');
  x.edit('Private changes');
  await x.press('Save');
  assert.match(x.status.textContent,/Unsaved changes.*changed in Files.*Save As/);
  assert.equal(x.files.get(project),'External');
  assert.equal(x.changes.length,1);
  x.choose('Copy');
  await x.press('Save As');
  assert.equal(x.files.get(project),'External');
  assert.equal(x.writes.at(-1).expected,null);
  assert.equal(x.files.get('Documents/Copy.projectcraft'),'Private changes');
  assert.equal(x.changes.at(-1).path,'Documents/Copy.projectcraft');
});

test('ordinary Open cancellation and invalid input leave the edited project usable',async t=>{
  const x=await fixture(t);
  x.edit('Unsent');
  x.picks.push(null,project,'Documents/Bad.projectcraft',project);
  x.confirms.push(false,true,true);
  await x.press('Open');
  assert.equal(x.reads.length,0);
  await x.native('open');
  assert.equal(x.current,'Unsent');
  await x.press('Open');
  assert.match(x.status.textContent,/Unsaved changes.*Invalid project.*Open/);
  assert.equal(x.current,'Unsent');
  assert(!x.frame.inert && !x.buttons.Open.disabled);
  assert.equal(x.changes.length,0);
  await x.press('Open');
  assert.equal(x.current,'First task');
  assert.equal(x.changes.length,1);
  assert.equal(x.status.textContent,'Opened Workshop.projectcraft from Files.');
});

test('a failed Files launch stays rejected, inert and closable with the original binding', async t=>{
  for (const opts of [{launchContext:{...launch(),owner:'other'}},{launchContext:{...launch(),sha256:null}},
       {launchContext:launch(project,'outdated')},{launchContext:launch('Documents/Bad.projectcraft','corrupt')},
       {launchContext:launch('Documents/Missing.projectcraft')},{foreign:true},{failStart:true}]) {
    const x=await fixture(t,opts);
    await assert.rejects(x.view.ready);
    assert(x.frame.inert && !x.tick);
    assert.equal(x.status.dataset.state,'error');
    assert.match(x.status.textContent,/Close this window and reopen/);
    await x.press('Save');
    await x.press('Open');
    assert(!x.writes.length && !x.changes.length && !x.dialogs.length);
    assert.equal(await x.view.requestClose(),true);
    x.view.dispose();
  }
});

test('restored window reads the current revision, imports and exports remain separate from saving',async t=>{
  const x=await fixture(t,{launchContext:{...launch(project,'older'),restore:true}});
  assert.equal(x.current,'First task');
  x.picks.push('Documents/Source.csv');
  await x.press('Open');
  assert.match(x.status.textContent,/Unsaved changes.*Imported Source.csv/);
  assert.deepEqual(x.changes.at(-1),{owner,path:null,sha256:null});
  x.choose('Export');
  await x.native('export-csv');
  assert.match(x.status.textContent,/Unsaved changes.*Exported Export.csv/);
  assert.equal(x.files.get('Documents/Export.csv'),'csv Task Name\nFirst');
  assert.equal(x.changes.length,2);
  await assert.rejects(x.transfer(),/Finish saving/);
});

test('a session change during a write cannot mark the next session clean or change the title',async t=>{
  const x=await fixture(t,{launchContext:launch()});
  x.edit('Unconfirmed');
  x.delay=Promise.withResolvers();
  await x.press('Save');
  x.session={};
  x.delay.resolve();
  await turn();
  assert.equal(x.changes.length,1);
  assert.equal(x.saved,'First task');
  assert(!x.status.textContent.includes('Saved '));
  x.view.dispose();
  assert.equal(x.transfer,null);
  assert.equal(x.tick,null);
  assert.equal(x.destroyed,1);
});

test('native Open, Save and close preserve a confirmed project and revision',async t=>{
  const x=await fixture(t);
  await x.view.ready;
  x.picks.push(project);
  await x.native('open');
  assert.equal(x.current,'First task');
  x.edit('Revised plan');
  assert.equal(x.saved,'First task');
  await x.native('save');
  assert.equal(x.writes.length,1);
  assert.equal(x.writes[0].expected,hash('First task'));
  assert.equal(x.saved,'Revised plan');
  assert.equal(x.changes.at(-1).sha256,hash('Revised plan'));
  assert.equal(await x.view.requestClose(),true);
});

test('native dirty cell blocks transfer and replacing the project can be cancelled',async t=>{
  const x=await fixture(t);
  await x.view.ready;
  x.editing=true;
  await assert.rejects(x.transfer(),/Finish saving/);
  x.confirms.push(false);
  x.picks.push(project);
  await x.native('open');
  assert.equal(x.changes.length,0);
  assert.equal(x.current,'');
  assert(x.editing);
});

test('native Save after a write race reports the newer unsaved edits',async t=>{
  const x=await fixture(t,{launchContext:launch()});
  await x.view.ready;
  x.edit('Second');
  x.delay=Promise.withResolvers();
  await x.native('save');
  x.edit('Third');
  x.delay.resolve();
  await turn();
  assert.equal(x.files.get(project),'Second');
  assert.equal(x.current,'Third');
  await assert.rejects(x.transfer(),/Finish saving/);
  assert.match(x.status.textContent,/Unsaved changes.*newer edits/);
  assert(!x.status.textContent.includes('Saved '));
});
