import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const start = source.indexOf('class Desktop {');
const end = source.indexOf('\n}\n', start) + 2;

function fixture(kind) {
  const owner = kind === 'anonymous' ? 'tab-a' : 'account-a';
  const globals = {currentSession: {public: {kind}}, workspaceOwner: () => owner,
    signedInSubject: () => kind === 'anonymous' ? null : owner};
  const helper=source.slice(source.indexOf('function accountRevision('),source.indexOf('const reference ='));
  const desktop = Object.create(vm.runInNewContext(helper+'(' + source.slice(start, end) + ')', globals).prototype);
  desktop.windows = [];
  desktop.render = () => {};
  desktop.activateWindow = () => {};
  desktop.launch = (app, title) => {
    const w = {app, title}; desktop.windows.push(w); return w;
  };
  return {desktop, owner};
}

for(const [app,suffix,state] of [['document-editor','codidoc','documentEditor'],['spreadsheet','codisheet','spreadsheet']]){
  test(app+' isolates a replacement from an open guest draft',()=>{
    const {desktop,owner}=fixture('anonymous');
    const launch={version:1,owner,storage:'temporary',path:'/Morning.'+suffix,
      sha256:'a'.repeat(64),acceptedRevision:crypto.randomUUID()+'.1'};
    for(const extra of [{owner:'other'},{acceptedRevision:null},{acceptedRevision:''},{extra:true},
        {acceptedRevision:'wrong'},{sha256:'123'},{path:'/../outside'}]){
      assert.throws(()=>desktop.open(app,{...launch,...extra}));
    }
    assert.throws(()=>desktop.open('calculator',launch));
    const account=fixture('registered');
    assert.throws(()=>account.desktop.open(app,{...launch,storage:'mirror',owner:account.owner}));
    assert.equal(desktop.windows.length,0);
    const first=desktop.open(app,launch);
    assert.ok(Object.isFrozen(first.launchContext));
    assert.deepEqual({...first.launchContext},launch);
    first[state]={path:launch.path,dirty:true};
    assert.equal(desktop.open(app,launch),first);
    const replacement={...launch,acceptedRevision:crypto.randomUUID()+'.1'};
    const current=desktop.open(app,replacement);
    assert.notEqual(first,current);
    assert.equal(first.previousGuestRevision,launch.acceptedRevision);
    assert.equal(current.previousGuestRevision,undefined);
    assert.equal(desktop.open(app,replacement),current);
    assert.notEqual(desktop.open(app,{...replacement,sha256:'b'.repeat(64)}),current);
    assert.equal(first[state].dirty,true);
    assert.deepEqual({...first.launchContext},launch);
    assert.equal(desktop.windows.length,3);
  });
}

for (const kind of ['anonymous', 'registered']) {
  for (const [app, path] of [['jsketcher', '/Documents/part.cad'], ['image-editor','/Pictures/test.png'], ['svg-editor','/Pictures/test.svg'],
    ['stitch-converter','/Documents/sail.stitch.svg'], ['excalidraw','/Documents/test.excalidraw'], ['diagrams-net','/Documents/test.drawio'], ['calculator', '/Documents/graph.calc.json']]) {
    test(app + ' opens a selected revision for a ' + kind + ' workspace', () => {
      const {desktop, owner} = fixture(kind);
      const storage = kind === 'anonymous' ? 'temporary' : 'mirror';
      const resource = {owner, storage, version: 1, sha256: 'a'.repeat(64), path};
      for (const change of [
        {owner: 'other'}, {sha256: 'invalid'}, {path: '/../outside.cad'},
        {storage: storage === 'mirror' ? 'temporary' : 'mirror'}
      ]) {
        assert.throws(() => desktop.open(app, {...resource, ...change}));
      }
      if (app === 'calculator') {
        const {sha256, ...withoutRevision} = resource;
        assert.throws(() => desktop.open(app, withoutRevision));
      }
      assert.equal(desktop.windows.length, 0);
      const w = desktop.open(app, resource);
      assert.equal(w.launchContext.sha256, resource.sha256);
      assert.equal(w.launchContext.owner, owner);
      assert.equal(w.launchContext.storage, storage);
      assert.equal(desktop.open(app, resource), w);
      assert.equal(desktop.windows.length, 1);
    });
  }
}

const checkpointEditors = [['pocket-golf', 'Pocket Golf'], ['memory-garden', 'Memory Garden'], ['gravity-pinball', 'Gravity Pinball'], ['kinetic-relay', 'Kinetic Relay'], ['lantern-leap', 'Lantern Leap'], ['garden-defense', 'Garden Defense'], ['sky-courier', 'Sky Courier'], ['pocket-rally', 'Pocket Rally'], ['sling-targets','Sling Targets'], ['stack-balance','Stack & Balance'], ['physics-playground','Physics Playground'], ['tabletop-bot-arena','Tabletop Bot Arena']];
const checkpointCases = checkpointEditors.flatMap(([app, title]) =>
  ['anonymous', 'registered'].map(kind => ({app, title, kind})));
for (const {app, title, kind} of checkpointCases) {
  test(title + ' focuses the same revision and opens changed ' + kind + ' checkpoints separately', () => {
    const {desktop, owner} = fixture(kind);
    const resource = {
      owner,
      storage: kind === 'anonymous' ? 'temporary' : 'mirror',
      version: 1,
      path: '/Documents/' + title + '.game.json',
      sha256: 'a'.repeat(64),
    };
    for (const change of [{owner: 'other'}, {sha256: 'invalid'}, {path: '/Documents/../bad.game.json'}]) {
      assert.throws(() => desktop.open(app, {...resource, ...change}));
    }
    const {sha256, ...legacy} = resource;
    if (kind === 'anonymous') assert.throws(() => desktop.open(app, legacy));
    const first = desktop.open(app, resource);
    assert.equal(first.launchContext.sha256, sha256);
    assert.equal(first.title, title + '.game.json — ' + title);
    assert.equal(desktop.open(app, resource), first);
    const second = desktop.open(app, {...resource, sha256: 'b'.repeat(64)});
    assert.notEqual(second, first);
    assert.equal(first.launchContext.sha256, sha256);
    assert.equal(desktop.windows.length, 2);
  });
}

for (const kind of ['anonymous','registered']) {
  test(kind+' audio opens only the matching window revision', () => {
    const {desktop,owner} = fixture(kind);
    const guest = kind === 'anonymous';
    const selection = () => ({
      owner, path:'/Music/test.wav', version:1, sha256:'a'.repeat(64),
      ...(guest
        ? {storage:'temporary',acceptedRevision:crypto.randomUUID()+'.1'}
        : {storage:'mirror',mirrorVersion:crypto.randomUUID()})
    });
    const first=selection();
    const win=desktop.open('audio-editor',first);
    win.audioEditor={path:first.path,dirty:true};
    assert.equal(desktop.open('audio-editor',first),win);
    const replacement=desktop.open('audio-editor',selection());
    assert.notEqual(replacement,win);
    assert.equal(win.audioEditor.dirty,true);
    const {acceptedRevision,mirrorVersion,...unpinned}=first;
    assert.throws(()=>desktop.open('audio-editor',unpinned));
    assert.throws(()=>desktop.open('audio-editor',{...first,owner:'another'}));
    assert.throws(()=>desktop.open('audio-editor',{...first,storage:guest?'mirror':'temporary'}));
    assert.throws(()=>desktop.open('audio-editor',{...first,path:'/../other.wav'}));
    assert.equal(desktop.windows.length,2);
  });
}

test('signed-in mirror shortcut checks the original session after stat', async () => {
  const code=fs.readFileSync(new URL('../active-system/desktop-apps.js',import.meta.url),'utf8');
  const start=code.indexOf('async function openMirrorAudio(');
  const calls=[],owner='alice',path='/Audio/test.wav',desktop={open:(...args)=>calls.push(args)};
  const item={sha256:'b'.repeat(64),version:crypto.randomUUID()};
  let afterRead=()=>{};
  const context={owner,valid:()=>true,files:{stat:async()=>{afterRead();return item;}}};
  const env={currentSession:{},signedInSubject:()=>owner,mirrorFileContext:async()=>context,feedback:assert.fail};
  const launch=vm.runInNewContext('('+code.slice(start,code.indexOf('function openMirrorDocument(',start))+')',env);
  await launch(desktop,owner,path);
  assert.equal(calls.length,1);
  assert.deepEqual({...calls[0][1]}, {owner,path,version:1,storage:'mirror',sha256:item.sha256,mirrorVersion:item.version});
  afterRead=()=>{env.currentSession={};};
  await launch(desktop,owner,path);
  assert.equal(calls.length,1);
});
