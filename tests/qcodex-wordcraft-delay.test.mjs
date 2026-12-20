import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/desktop-apps.js', import.meta.url), 'utf8');
const blank = () => Object.freeze({tool:'mcp__wordcraft__new_document', operation:'op_' + crypto.randomUUID().replaceAll('-', '')});

// Use Desktop's public terminal/editor handoff. Only the clock and the
// editor's arrival are simulated. Never sleep for a real download.
function fixture(delay, during = () => {}, when = 10000) {
  const life = new AbortController(), cancel = new AbortController();
  const owner = 'member', session = {public:{kind:'registered', sub:owner}};
  const terminal = {id:1, app:'qcodex', workspace:0, ownerSub:owner};
  const launches = [], writers = [], focus = [], layouts = [], messages = [];
  const saved = {path:'Documents/Test.docx', sha256:'a'.repeat(64), acceptedRevision:'5c282a81-992a-4f8a-acd5-336329196a14.1'};
  const documents = {
    documentQuery(raw) {
      assert.equal(raw, '/workspace/' + saved.path);
      return {app:'wordcraft', name:'Test.docx', path:saved.path};
    },
    async findDocuments(files, query, guard) {
      guard();
      return {rows:[{...saved}], verify:async check => check()};
    }
  };
  const desktop = {
    windows:[terminal], current:0, active:1, root:{querySelector:() => null},
    openAccountFile(app, file, {beside,source}) {
      const w = this.launch(app,null,null,beside,source);
      w.launchContext = Object.freeze({...file});
      return w;
    },
    accountFileLocation(file, app) {
      const w = this.windows.find(w => w.app===app && w.launchContext?.path===file.path);
      return w ? {desktop:this, w} : null;
    },
    launch(app, title, context, beside, source) {
      assert.equal(claimEditorCompanion(source,this,beside,app), true);
      const w = {id:2+launches.length, app, workspace:terminal.workspace, ownerSub:owner};
      this.windows.push(w);
      launches.push(w);
      return w;
    },
    activateWindow(w) { focus.push(w.id); this.active = w.id; },
    workWidth:() => 1280, viewport:{clientHeight:780},
    placeCompanion(a,b) { layouts.push([a.id,b.id]); return false; }
  };
  let now = 0, mounted = false, intervened = false;
  const sandbox = vm.createContext({
    window:new EventTarget(), document:new EventTarget(), crypto, queueMicrotask,
    AbortSignal, AbortController, Event, DOMException, currentSession:session, setInterval() {},
    accountRevision:v => ({acceptedRevision:v.acceptedRevision}), feedback:text => messages.push(text),
    viewerProfile:{qcodexEditors:['wordcraft']}, desktopMenu:[{name:'WordCraft'},{name:'Files'}],
    visibleMenuEntries:menu => menu, enabledApp:() => true, menuDisabledTitle:() => false,
    applicationIds:{WordCraft:'wordcraft',Files:'files'}, applicationName:(_,name) => name,
    performance:{now:() => now},
    setTimeout(callback, ms) {
      assert.equal(ms,120);
      now += ms;
      if (!intervened && now >= when) {
        intervened = true;
        during({api, saved, desktop, terminal, target:launches[0], cancel, life});
        desktop.windows.forEach(w => recordReviewVisibility(desktop,w));
      }
      if (!mounted && now >= delay) mount();
      queueMicrotask(callback);
    }
  });
  const {qcodexDesktop, claimEditorCompanion, attachCraftHost, recordReviewVisibility} =
    vm.runInContext(source + '\n;({qcodexDesktop,claimEditorCompanion,attachCraftHost,recordReviewVisibility})', sandbox);
  const host = {signal:life.signal, w:terminal, desktop, session:() => session,
    storage:{signedInSubject:() => owner, accountFileContext:async () => ({
      owner,valid:() => true, files:{version:async path => {
        assert.equal(path,saved.path);
        return {...saved};
      }}
    })}};
  const api = qcodexDesktop(host,session,{signal:life.signal, documents, notify() {}});
  recordReviewVisibility(desktop,terminal);
  api.model('chat','turn');
  function mount() {
    mounted = true;
    const w = launches[0], mountedHost = {w}, file = w.launchContext || {path:null}, key = {};
    attachCraftHost(mountedHost,session);
    mountedHost.connectCraft({
      resource:() => file, stamp:() => key, capture:async () => ({key}),
      async openWriter(offer,grant,signal) {
        assert.equal(offer.key,key);
        assert.ok(grant.valid() && !signal.aborted);
        writers.push(w.id);
      },
      mcp() { assert.fail('Opening an editor must not execute a document command'); }
    },life.signal);
  }
  return {api, desktop, messages, launches, writers, focus, layouts, mount, now:() => now,
    open:() => api.openDocument('/workspace/' + saved.path,cancel.signal),
    create:(request = blank()) => api.newWordcraft(cancel.signal,request)};
}

for (const delay of [7500,52000]) {
  test('WordCraft opens once after ' + delay + ' ms and links its own editor', async () => {
    const f = fixture(delay);
    const req = blank(), opened = await f.create(req);
    assert.equal(opened.status,'Ready');
    assert.equal(f.api.state().linked.window,'2');
    assert.equal(f.api.state().linked.separateCursor,true);
    assert.equal(f.launches.length,1);
    assert.deepEqual(f.writers,[2]);
    f.api.stop();
    await assert.rejects(f.create(req));
    assert.equal(f.launches.length,1);
  });
}

for (const kind of ['create','open']) {
  test(kind + ' finishes a slow mount in its own workspace without taking focus', async () => {
    const f = fixture(52000, ({desktop}) => {
      desktop.windows.push({id:3,app:'wordcraft',ownerSub:'member',workspace:1});
      desktop.current = 1;
      desktop.active = 3;
    },31000);
    const result = await f[kind]();
    assert.equal(result.status,'Ready');
    assert.equal(f.api.state().linked.window,'2');
    assert.equal(f.api.state().linked.path,kind==='create'?'Untitled':'Documents/Test.docx');
    assert.equal(f.desktop.active,3);
    assert.deepEqual(f.focus,[]);
    assert.deepEqual(f.layouts,[]);
    assert.deepEqual(f.writers,[2]);
    assert.equal(f.launches.length,1);
  });

  for (const [what, change] of [
    ['cancel', ({cancel}) => cancel.abort()],
    ['disconnect', ({life}) => life.abort()],
    ['stop', ({api}) => api.stop()],
    ['another turn', ({api}) => api.model('chat','other')],
    ['another chat', ({api}) => api.model('other','turn')],
    ['different owner', ({target}) => { target.ownerSub = 'other'; }],
    ['terminal moved', ({terminal}) => { terminal.workspace = 1; }],
    ['editor moved', ({target}) => { target.workspace = 1; }],
    ['editor replaced', ({desktop,target}) => { desktop.windows[1] = {...target}; }]
  ]) {
    test(kind + ' cannot attach after ' + what + ' during startup', async () => {
      let changed = false;
      const f = fixture(52000, state => { change(state); changed = true; });
      await assert.rejects(f[kind]());
      assert.ok(changed);
      assert.equal(f.api.state().linked,null);
      assert.equal(f.api.state().busy,false);
      assert.deepEqual(f.writers,[]);
      assert.deepEqual(f.messages,[]);
    });
  }
}

test('a replacement DOCX with identical bytes but a new revision cannot be linked', async () => {
  const f = fixture(52000, ({saved}) => { saved.acceptedRevision = '5c282a81-992a-4f8a-acd5-336329196a14.2'; });
  await assert.rejects(f.open(),/document or folder changed/);
  assert.equal(f.api.state().linked,null);
  assert.deepEqual(f.writers,[]);
});

test('manual launch remains available while an expired blank is still loading', async () => {
  const f = fixture(Infinity);
  await assert.rejects(f.create());
  const result = await f.api.open('wordcraft',new AbortController().signal);
  assert.match(result.status,/WordCraft.*Apps/);
  assert.equal(result.window,'3');
  assert.equal(f.launches.length,2);
  assert.equal(f.api.state().linked,null);
});

test('manual Save As during a pending blank launch cannot become its target', async () => {
  const f = fixture(52000, ({target,saved}) => { target.launchContext = {...saved}; });
  await assert.rejects(f.create());
  assert.equal(f.api.state().linked,null);
  assert.deepEqual(f.writers,[]);
});

for (const kind of ['create','open']) {
  test(kind + ' expiry leaves one window, gives guidance and never attaches late', async () => {
    const f = fixture(Infinity);
    await assert.rejects(f[kind](),/WordCraft.*Apps/);
    assert.equal(f.api.state().busy,false);
    assert.equal(f.api.state().linked,null);
    const waited = f.now();
    await assert.rejects(f[kind](),kind==='create'?/WordCraft.*Apps/:/unavailable window/);
    assert.equal(f.launches.length,1);
    assert.equal(waited,90000);
    assert.match(f.messages[0],/WordCraft.*Apps/);
    f.mount();
    await Promise.resolve();
    assert.equal(f.api.state().linked,null);
    assert.deepEqual(f.writers,[]);
  });
}

test('a late mount requires an explicit selection, and still uses the original window', async () => {
  const f = fixture(Infinity);
  await assert.rejects(f.create());
  f.mount();
  await Promise.resolve();
  assert.equal(f.api.state().linked,null);
  const [w] = f.api.choices();
  assert.equal(w.window,'2');
  const linked = await f.api.share(w.window,new AbortController().signal);
  assert.equal(linked.window,'2');
  assert.deepEqual(f.writers,[2]);
});

test('no foreground notice on another workspace, and closing the expired blank permits a new launch', async () => {
  const f = fixture(Infinity,({desktop}) => { desktop.current = 1; });
  await assert.rejects(f.create());
  assert.deepEqual(f.messages,[]);
  f.desktop.current = 0;
  f.desktop.windows.pop();
  await assert.rejects(f.create());
  assert.equal(f.launches.length,2);
});

test('cancellation late in a slow launch still blocks attachment and keeps the editor open', async () => {
  const f = fixture(65000,({cancel}) => cancel.abort(),50000);
  await assert.rejects(f.create());
  assert.ok(f.now() >= 50000 && f.now() < 51000);
  f.mount();
  await Promise.resolve();
  assert.equal(f.api.state().linked,null);
  assert.deepEqual(f.writers,[]);
  assert.equal(f.desktop.windows[1],f.launches[0]);
  assert.deepEqual(f.messages,[]);
});
