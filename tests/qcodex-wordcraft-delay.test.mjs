import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/desktop-apps.js', import.meta.url), 'utf8');
const blank = () => Object.freeze({tool:'mcp__wordcraft__new_document', operation:'op_' + crypto.randomUUID().replaceAll('-', '')});

// Use Desktop's public terminal/editor handoff. Only the clock and the
// editor's arrival are simulated. Never sleep for a real download.
function fixture(delay, during = () => {}, when = 10000, outcome = 'ready') {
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
      view = undefined;
      mounted = false;
      publicAppContent(app,this,w);
      return w;
    },
    activateWindow(w) { focus.push(w.id); this.active = w.id; },
    workWidth:() => 1280, viewport:{clientHeight:780},
    placeCompanion(a,b) { layouts.push([a.id,b.id]); return false; }
  };
  let now = 0, mounted = false, intervened = false;
  const deadlines = [], notices = [];
  let view;
  function advance(ms) {
    now += ms;
    assert.ok(now < 600000,'unexpected endless wait');
    for (const d of deadlines) if (d.at <= now) d.controller.abort();
  }
  class Element {
    dataset = {};
    classList = {contains:() => true};
    isConnected = true;
    childElementCount = 1;
    closest() {}
    replaceWith() {}
    replaceChildren() {}
  }
  const loader = {
    async loadApp() {
      if (outcome === 'loadError') throw Error('load failed');
      return {};
    },
    mountApp(entry, host) {
      if (outcome === 'mountError') throw Error('mount failed');
      const {promise:ready,resolve,reject} = Promise.withResolvers();
      const controller = new AbortController();
      view = {host, resolve, reject, signal:controller.signal, dispose:() => controller.abort()};
      return {element:new Element(), ready, signal:view.signal, dispose:view.dispose};
    }
  };
  const sandbox = vm.createContext({
    window:new EventTarget(), document:new EventTarget(), crypto, queueMicrotask,
    AbortSignal:{
      any:signals => AbortSignal.any(signals),
      timeout(ms) {
        const c = new AbortController();
        deadlines.push({at:now + ms, controller:c});
        return c.signal;
      }
    }, AbortController, Event, DOMException, currentSession:session, setInterval() {},
    loader, HTMLElement:Element, make:() => new Element(), textButton() {},
    applyScreenKeyboardPolicy() {}, previewApps:new Set(), desktopAgentOperations:null,
    accountRevision:v => ({acceptedRevision:v.acceptedRevision}), feedback:text => messages.push(text),
    viewerProfile:{qcodexEditors:['wordcraft','gridcraft','cadcraft']},
    desktopMenu:['WordCraft','Files','GridCraft','CADCraft'].map(name => ({name})),
    visibleMenuEntries:menu => menu, enabledApp:() => true, menuDisabledTitle:() => false,
    applicationIds:{WordCraft:'wordcraft',Files:'files',GridCraft:'gridcraft',CADCraft:'cadcraft'},
    applicationName:(_,name) => name,
    performance:{now:() => now},
    setTimeout(callback, ms) {
      assert.equal(ms,120);
      advance(ms);
      if (!intervened && now >= when) {
        intervened = true;
        during({api, saved, desktop, terminal, target:launches[0], cancel, life, session, view,
          remount:() => publicAppContent('wordcraft',desktop,launches[0])});
        desktop.windows.forEach(w => recordReviewVisibility(desktop,w));
      }
      if (view && !mounted && now >= delay) mount();
      queueMicrotask(callback);
    }
  });
  const {qcodexDesktop, claimEditorCompanion, publicAppContent, recordReviewVisibility} =
    vm.runInContext(source + `
      publicAppLoader = loader;
      publicAppHost = (desktop,w) => ({desktop,w});
      publicCommandRegistryPromise = Promise.resolve({scope:() => ({})});
      ({qcodexDesktop,claimEditorCompanion,publicAppContent,recordReviewVisibility})
    `, sandbox);
  const host = {signal:life.signal, w:terminal, desktop, session:() => session,
    storage:{signedInSubject:() => owner, accountFileContext:async () => ({
      owner,valid:() => true, files:{version:async path => {
        assert.equal(path,saved.path);
        if (outcome === 'slowVersion') advance(120001);
        return {...saved};
      }}
    })}};
  const api = qcodexDesktop(host,session,{signal:life.signal, documents, notify() {
    const status = api.state();
    if (notices.at(-1)?.text !== status.notice) notices.push({at:now,text:status.notice});
  }});
  recordReviewVisibility(desktop,terminal);
  api.model('chat','turn');
  function mount() {
    mounted = true;
    if (outcome === 'error') return view.reject(Error('startup failed'));
    if (outcome === 'noWriter') return view.resolve();
    const w = view.host.w, file = w.launchContext || {path:null}, key = {};
    // The real wrapper synchronizes its immutable account binding on load.
    if (w.launchContext) w.launchContext = Object.freeze({...w.launchContext});
    view.host.connectCraft({
      resource:() => outcome === 'later' ? null : file, stamp:() => key,
      capture:async () => {
        if (outcome === 'slowCapture') advance(120001);
        return {key};
      },
      async openWriter(offer,grant,signal) {
        assert.equal(offer.key,key);
        assert.ok(grant.valid() && !signal.aborted);
        writers.push(w.id);
      },
      mcp() { assert.fail('Opening an editor must not execute a document command'); }
    },view.signal);
    view.resolve();
  }
  return {api, desktop, messages, notices, deadlines, launches, writers, focus, layouts, mount, now:() => now,
    open:() => api.openDocument('/workspace/' + saved.path,cancel.signal),
    create:(request = blank()) => api.newWordcraft(cancel.signal,request)};
}

for (const delay of [7500,52000,93000,310000]) {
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
    const f = fixture(235000, ({desktop}) => {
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
    ['signed-out account', ({session}) => { session.public.sub = 'other'; }],
    ['closing', ({target}) => { target.closePending = true; }],
    ['window closed', ({desktop}) => { desktop.windows.pop(); }],
    ['view disposed', ({view}) => view.dispose()],
    ['another mount', ({remount}) => remount()],
    ['different owner', ({target}) => { target.ownerSub = 'other'; }],
    ['terminal moved', ({terminal}) => { terminal.workspace = 1; }],
    ['editor moved', ({target}) => { target.workspace = 1; }],
    ['editor replaced', ({desktop,target}) => { desktop.windows[1] = {...target}; }]
  ]) {
    for (const when of [10000,150000]) test(kind + ' cannot attach after ' + what + ' at ' + when + ' ms', async () => {
      let changed = false;
      const f = fixture(190000, state => { change(state); changed = true; },when);
      await assert.rejects(f[kind]());
      assert.ok(changed);
      assert.equal(f.api.state().linked,null);
      assert.equal(f.api.state().busy,false);
      assert.deepEqual(f.writers,[]);
      assert.doesNotMatch(f.api.state().notice,/still loading/);
      if (when < 90000) assert.deepEqual(f.messages,[]);
      else {
        assert.equal(f.messages.length,1);
        assert.match(f.messages[0],/still loading/);
      }
      assert.ok(f.now() >= when && f.now() < when + 1000);
    });
  }
}

test('a replacement DOCX with identical bytes but a new revision cannot be linked', async () => {
  const f = fixture(180000, ({saved}) => { saved.acceptedRevision = '5c282a81-992a-4f8a-acd5-336329196a14.2'; },150000);
  await assert.rejects(f.open(),/document or folder changed/);
  assert.equal(f.api.state().linked,null);
  assert.deepEqual(f.writers,[]);
});

test('manual launch remains available after a failed blank mount', async () => {
  const f = fixture(1000,undefined,10000,'error');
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
  test(kind + ' stays busy through one slow notice, then connects the original window', async () => {
    const f = fixture(210000, ({api}) => {
      assert.equal(api.state().busy,true);
      assert.equal(api.state().linked,null);
      assert.match(api.state().notice,/WordCraft.*still loading/);
    },180000);
    const result = await f[kind]();
    assert.equal(result.status,'Ready');
    assert.equal(result.window,'2');
    assert.equal(f.now(),210000);
    assert.equal(f.launches.length,1);
    assert.deepEqual(f.writers,[2]);
    assert.deepEqual(f.notices.filter(n => /still loading/.test(n.text)).map(n => n.at),[90000]);
    assert.equal(f.api.state().busy,false);
    assert.ok(f.deadlines.some(t => t.at===120000 && t.controller.signal.aborted));
    assert.ok(f.deadlines.some(t => t.at===330000 && !t.controller.signal.aborted));
  });
  for (const outcome of ['error','loadError','mountError','noWriter','later']) {
    test(kind + ' stops on ' + outcome + ' without another automatic launch', async () => {
      const f = fixture(171000,undefined,10000,outcome);
      await assert.rejects(f[kind](),/WordCraft.*Apps/);
      assert.ok(f.now() < (outcome.endsWith('Error') ? 5000 : 172000));
      assert.equal(f.api.state().busy,false);
      assert.equal(f.api.state().linked,null);
      await assert.rejects(f[kind](),kind==='create'?/WordCraft.*Apps/:/unavailable window/);
      assert.equal(f.launches.length,1);
      assert.match(f.messages.at(-1),/WordCraft.*Apps/);
      assert.deepEqual(f.writers,[]);
    });
  }
}

test('after stop, a late mount requires an explicit selection of the original window', async () => {
  const f = fixture(Infinity,({api}) => api.stop(),150000);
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

test('no foreground notice on another workspace, and closing the failed blank permits a new launch', async () => {
  const f = fixture(150000,({desktop}) => { desktop.current = 1; },10000,'error');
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

test('changing the exact launch binding before ready stops the request', async () => {
  const f = fixture(200000, ({target}) => {
    target.launchContext = Object.freeze({...target.launchContext,path:'Documents/Other.docx'});
  },125000);
  await assert.rejects(f.open());
  assert.ok(f.now() < 126000);
  assert.deepEqual(f.writers,[]);
});

for (const [app,ms] of [['gridcraft',30000],['cadcraft',90000]]) {
  test(app + ' keeps its existing launch deadline', async () => {
    const f = fixture(Infinity);
    const result = await f.api.open(app,new AbortController().signal);
    assert.match(result.status,/unconfirmed/);
    assert.equal(f.now(),ms);
    assert.deepEqual(f.writers,[]);
  });
}

test('a second launch while loading cannot duplicate the first one', async () => {
  let duplicate;
  const f = fixture(180000, ({api,cancel}) => {
    duplicate = assert.rejects(api.newWordcraft(cancel.signal,blank()));
  },125000);
  const result = await f.create();
  assert.ok(duplicate);
  await duplicate;
  assert.equal(result.window,'2');
  assert.equal(f.launches.length,1);
  assert.deepEqual(f.writers,[2]);
});

test('checking Files before a WordCraft launch still has its deadline', async () => {
  const f = fixture(180000,undefined,10000,'slowVersion');
  await assert.rejects(f.open());
  assert.equal(f.launches.length,0);
  assert.deepEqual(f.writers,[]);
});

for (const kind of ['create','open']) {
  test(kind + ' has a fresh deadline for the writer handoff after a slow mount', async () => {
    const f = fixture(180000,undefined,10000,'slowCapture');
    await assert.rejects(f[kind]());
    assert.equal(f.now(),300001);
    assert.equal(f.launches.length,1);
    assert.deepEqual(f.writers,[]);
    assert.equal(f.api.state().linked,null);
  });
}
