import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../active-system/app.js', import.meta.url), 'utf8');
const method = source.slice(source.indexOf('  bindDocumentTitle(w) {'), source.indexOf('  showWindowLayout(w,anchor)'));
const display = source.slice(source.indexOf('function displayedWindowTitle(w)'), source.indexOf('function initialWindows()'));
const names = {'arduino-simulator': ['Arduino Simulator', 'Arduino Simulator (AVR8js)']};
const bind = vm.runInNewContext(display + '\n({' + method + '}).bindDocumentTitle', {
  applicationDisplayNames: names, accountWindow: w => w.active
});

test('Arduino changes the visible and accessible title without rebuilding controls', () => {
  const w = {id: 7, app: 'arduino-simulator', active: true, title: 'Arduino Simulator'};
  const caption = {};
  const frame = {
    setAttribute(k,v) { this[k] = v; },
    querySelector(selector) { assert.equal(selector,'.caption-text'); return caption; }
  };
  const desktop = {windows:[w], root:{querySelector(selector) {
    assert.equal(selector,'[data-window="7"]');
    return frame;
  }}};
  bind.call(desktop, w);
  for (const title of ['Blink example', 'Serial echo example', 'Serial-echo.hex']) {
    w.title = title+' — Arduino Simulator';
    assert.equal(caption.textContent, title+' — Arduino Simulator (AVR8js)');
    assert.equal(frame['aria-label'], caption.textContent);
  }
  w.title = 'Bad\u202ename.hex — Arduino Simulator';
  assert.doesNotMatch(frame['aria-label'], /\u202e/);
  const previous = caption.textContent;
  w.active = false;
  w.title = 'Detached window';
  assert.equal(caption.textContent, previous);
  w.active = true;
  desktop.windows.length = 0;
  w.title = 'Closed window';
  assert.equal(frame['aria-label'], previous);
});
