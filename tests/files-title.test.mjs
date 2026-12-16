import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/app.js', import.meta.url),'utf8');
const method = source.indexOf('class Desktop {');
const start = source.indexOf('function displayedWindowTitle(');
const runtime = {
  applicationDisplayNames:{},applicationName:()=> 'Files',
  accountWindow:w=>w.owner==='account'
};
const Desktop = vm.runInNewContext(source.slice(start,source.indexOf('function initialWindows',start))
  +'('+source.slice(method,source.indexOf('\n}\n',method)+2)+')',runtime);

function fixture(){
  const caption={},win={querySelector:()=>caption,setAttribute(key,value){this[key]=value;}};
  const w={id:2,app:'files',owner:'account',title:'Home — Files'};
  const view=Object.assign(Object.create(Desktop.prototype),{windows:[w],root:{querySelector:()=>win}});
  return {view,w,win,caption};
}
test('Files captions, app bar labels and accessible names use only the open folder',()=>{
  const {view,w,win,caption}=fixture();
  for(const [path,label] of [['Work/December','December'],['Work/Images','Images'],['','Home']]){
    view.updateFilesDirectory(w,path);
    assert.equal(caption.textContent,label+' — Files');
    assert.equal(win['aria-label'],caption.textContent);
    assert.equal(runtime.displayedWindowTitle(w),caption.textContent);
    assert.equal(w.title,'Home — Files');
  }
});
test('Closed, replaced and out-of-scope windows cannot overwrite the title',()=>{
  const {view,w,caption}=fixture();
  view.updateFilesDirectory({...w},'Replaced');
  w.owner='different';
  view.updateFilesDirectory(w,'Private');
  w.owner='account';w.app='text';
  view.updateFilesDirectory(w,'Text');
  w.app='files';view.windows=[];
  view.updateFilesDirectory(w,'Closed');
  assert.equal(caption.textContent,undefined);
});
test('Files labels are plain text and do not carry direction overrides',()=>{
  const {view,w,caption}=fixture();
  view.updateFilesDirectory(w,'Documents/<a>\u202eWork');
  assert.equal(caption.textContent,'<a>�Work — Files');
});

test('document opens and saves update the visible caption and accessible name immediately',()=>{
  for (const app of ['document-editor','spreadsheet','pdf-viewer','image-editor','data-explorer','digital-logic','circuitjs','falling-blocks']) {
    const {view,w,win,caption}=fixture();
    w.app=app;
    view.bindDocumentTitle(w);
    view.bindDocumentTitle(w);
    w.title='Daily notes — Report';
    assert.equal(caption.textContent,w.title);
    assert.equal(win['aria-label'],w.title);
    w.title='A\u202eB';
    assert.equal(caption.textContent,'A�B');
    const prior=caption.textContent;
    w.owner='other';
    w.title='Denied';
    assert.equal(caption.textContent,prior);
    w.owner='account';
    view.windows=[];
    w.title='Closed';
    assert.equal(caption.textContent,prior);
  }
});

test('Digital Logic captions reflect example, save and reopen with the registered app label',()=>{
  const {view,w,win,caption}=fixture();
  w.app='digital-logic';
  runtime.applicationDisplayNames[w.app]=['Digital Logic','Digital Logic Simulator (DigitalJS)'];
  view.bindDocumentTitle(w);
  for(const name of ['XOR example','XOR.logic.json','Reopened.logic.json']){
    w.title=name+' — Digital Logic';
    assert.equal(caption.textContent,name+' — Digital Logic Simulator (DigitalJS)');
    assert.equal(win['aria-label'],caption.textContent);
    assert.equal(runtime.displayedWindowTitle(w),caption.textContent);
  }
});

test('CircuitJS shows the file or example only in its current window',()=>{
  const {view,w,win,caption}=fixture();
  w.app='circuitjs';
  runtime.applicationDisplayNames[w.app]=['Circuit Simulator','Circuit Simulator (CircuitJS)'];
  view.bindDocumentTitle(w);
  for(const name of ['Voltage divider','Graphical.circuit','Reopened.circuit']){
    w.title=name+' — Circuit Simulator';
    assert.equal(caption.textContent,name+' — Circuit Simulator (CircuitJS)');
    assert.equal(win['aria-label'],caption.textContent);
    assert.equal(runtime.displayedWindowTitle(w),caption.textContent);
  }
  const prior=win['aria-label'];
  view.windows=[{...w}];
  w.title='Replaced.circuit — Circuit Simulator';
  assert.equal(caption.textContent,prior);
  assert.equal(win['aria-label'],prior);
});

test('Falling Blocks reflects a saved game and resets its caption on New game',()=>{
  const {view,w,win,caption}=fixture();
  w.app='falling-blocks';
  w.title='Falling Blocks (preview)';
  view.bindDocumentTitle(w);
  for(const label of ['Score.game.json — Falling Blocks','Falling Blocks']){
    w.title=label;
    assert.equal(caption.textContent,label);
    assert.equal(win['aria-label'],label);
  }
  w.owner='different';
  w.title='Other.game.json — Falling Blocks';
  assert.equal(caption.textContent,'Falling Blocks');
  assert.equal(win['aria-label'],'Falling Blocks');
});

for (const [id, name] of [['lantern-leap','Lantern Leap'], ['garden-defense','Garden Defense'], ['gravity-pinball','Gravity Pinball'], ['kinetic-relay','Kinetic Relay'], ['sky-courier','Sky Courier'], ['pocket-rally','Pocket Rally'], ['sling-targets','Sling Targets'], ['stack-balance','Stack & Balance'], ['physics-playground','Physics Playground'], ['tabletop-bot-arena','Tabletop Bot Arena']]) {
  test(name+' updates saved file captions and hides them after account changes',()=>{
    const {view,w,win,caption}=fixture();
    w.app=id;
    runtime.applicationDisplayNames[id]=[name,name];
    view.bindDocumentTitle(w);
    for(const label of ['Start.game.json — '+name,'Copy.game.json — '+name,name]){
      w.title=label;
      assert.equal(caption.textContent,label);
      assert.equal(win['aria-label'],label);
      assert.equal(runtime.displayedWindowTitle(w),label);
    }
    w.owner='expired';
    w.title='Private.game.json — '+name;
    assert.equal(caption.textContent,name);
    assert.equal(win['aria-label'],name);
  });
}
