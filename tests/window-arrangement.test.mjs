import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const start = source.indexOf('class Desktop {');
const end = source.indexOf('\n}\n', start) + 2;
const windowRect = ({x, y, w, h}) => ({x, y, w, h});
const Desktop = vm.runInNewContext('(' + source.slice(start, end) + ')', {
  windowRect, resolution: [1366, 768],
});

function desktop(width = 1294, height = 768) {
  return Object.assign(Object.create(Desktop.prototype), {
    workWidth: () => width,
    viewport: {clientWidth: width, clientHeight: height},
    config: {titleHeight: 32},
  });
}

const item = tileSide => ({app: 'files', x: 25, y: 30, w: 900, h: 400, tileSide});

test('two apps can fill adjacent halves with no gap on an odd width', () => {
  const view = desktop(1295);
  const left = item('left');
  const right = {...item('right'), app: 'text'};
  view.fitWindow(left);
  view.fitWindow(right);
  assert.deepEqual(windowRect(left), {x: 0, y: 0, w: 647, h: 768});
  assert.deepEqual(windowRect(right), {x: 647, y: 0, w: 648, h: 768});
});

test('stacked windows use all available height and maximize restores their previous half', () => {
  const view = desktop(768, 1041);
  const top = item('top');
  const bottom = item('bottom');
  view.fitWindow(top);
  view.fitWindow(bottom);
  assert.deepEqual(windowRect(top), {x: 0, y: 0, w: 768, h: 520});
  assert.deepEqual(windowRect(bottom), {x: 0, y: 520, w: 768, h: 521});
  view.toggleMaximize(bottom);
  view.fitWindow(bottom);
  assert.deepEqual(windowRect(bottom), {x: 0, y: 0, w: 768, h: 1041});
  view.toggleMaximize(bottom);
  view.fitWindow(bottom);
  assert.deepEqual(windowRect(bottom), {x: 0, y: 520, w: 768, h: 521});
});

test('a narrow work area fits the whole window while keeping its saved side', () => {
  const view = desktop(580);
  const right = item('right');
  view.fitWindow(right);
  assert.deepEqual(windowRect(right), {x: 0, y: 0, w: 580, h: 768});
  assert.equal(right.tileSide, 'right');
  view.workWidth = () => 768;
  view.fitWindow(right);
  assert.deepEqual(windowRect(right), {x: 384, y: 0, w: 384, h: 768});
});

test('resizing can move a window away from its tile and constrains its size to the work area', () => {
  const view = desktop();
  const left = item('left');
  view.fitWindow(left);
  view.resizeWindow(left, 500, 400);
  view.clearWindowArrangement(left);
  view.fitWindow(left);
  assert.deepEqual(windowRect(left), {x: 0, y: 0, w: 500, h: 400});
  view.resizeWindow(left, 3000, 1000);
  assert.deepEqual(windowRect(left), {x: 0, y: 0, w: 1294, h: 768});
});

test('an explicit window action cancels only the current app’s pending launch focus', () => {
  const view = desktop();
  const calculator = {id: 11, focusWhenReady: true};
  const editor = {id: 12, focusWhenReady: true};
  view.windows = [calculator, editor];
  view.active = calculator.id;
  view.cancelPendingAppFocus();
  assert.equal(calculator.focusWhenReady, false);
  assert.equal(editor.focusWhenReady, true);
});
