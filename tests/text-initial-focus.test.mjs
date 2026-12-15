import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const start = source.indexOf('class Desktop {');
const end = source.indexOf('\n}\n', start) + 2;

function open(app, touch) {
  const runtime = {
    learningGames:{},drakonApps:{},integratedEditorNames:{},enabledApp: () => true, accountApp: () => null, isAccountApp: () => false,
    applicationName: name => name, matchMedia: query => ({matches: touch && query === '(pointer: coarse)'})
  };
  const view = Object.create(vm.runInNewContext('(' + source.slice(start, end) + ')', runtime).prototype);
  Object.assign(view, {current:1, windows:[], nextId:1, workWidth:()=>1200, viewport:{clientHeight:800},
    toggleMaximize(){}, closePopups(){}, render(){}});
  return view.launch(app);
}

test('keyboard users can type when Text finishes mounting', () => {
  assert.equal(open('text', false).focusWhenReady, true);
});

test('touch opening does not request an on-screen keyboard', () => {
  assert.equal(open('text', true).focusWhenReady, undefined);
});

test('Calculator requests initial focus only with a fine pointer', () => {
  assert.equal(open('calculator', false).focusWhenReady, true);
  assert.equal(open('calculator', true).focusWhenReady, undefined);
});

test('other applications retain their initial focus behavior', () => {
  assert.equal(open('files', false).focusWhenReady, undefined);
});

test('Narrator focuses the manuscript on desktop without opening the touch keyboard', () => {
  assert.equal(open('narrator', false).focusWhenReady, true);
  assert.equal(open('narrator', true).focusWhenReady, undefined);
});
