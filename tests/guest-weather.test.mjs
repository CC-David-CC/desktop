import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const method = script.slice(script.indexOf('  launchEntry(entry) {'), script.indexOf('  activateWindow(w){'));
const intro = script.slice(script.indexOf("    if (desktop && enabledApp('weather-maps')"),
  script.indexOf('    if(!desktopLifecycle)void startSessionLifecycle'));
assert(method && intro);

function fixture(kind='anonymous') {
  const profile = {currentSession:{public:{kind}}, applicationIds:{Map:'weather-maps',Files:'files'},
    enabledApp:()=>true, guestWeatherDismissed:()=>false};
  const calls=[];
  const desktop = {windows:[], current:1, ...vm.runInNewContext('({'+method+'})',profile),
    launch(app) {
      calls.push('launch '+app);
      const w={app,workspace:this.current};this.windows.push(w);return w;
    },
    activateWindow(w) { calls.push('show '+w.app); w.minimized=false; }};
  return {desktop,calls,start:()=>vm.runInNewContext(intro,{...profile,desktop})};
}

test('first menu request reuses the automatic guest map and a second request is deliberate', () => {
  const {desktop,calls,start}=fixture();
  start();
  desktop.windows[0].minimized=true;
  desktop.launchEntry({name:'Map'});
  assert.equal(desktop.windows.length,1);
  assert.equal(desktop.windows[0].minimized,false);
  assert.equal(desktop.windows[0].guestWeatherIntro,true);
  desktop.launchEntry({name:'Map'});
  assert.deepEqual(calls,['launch weather-maps','show weather-maps','launch weather-maps']);
});

test('manual opening before guest startup does not get covered by a new map', () => {
  const {desktop,calls,start}=fixture();
  desktop.launchEntry({name:'Map'});
  start();
  assert.deepEqual(calls,['launch weather-maps']);
});

test('other workspaces, other apps and registered sessions keep normal launch behavior', () => {
  for (const [kind,workspace,entry] of [['anonymous',2,'Map'],['anonymous',1,'Files'],['registered',1,'Map']]) {
    const {desktop,calls}=fixture(kind);
    desktop.windows.push({app:'weather-maps',workspace,guestWeatherIntro:true});
    desktop.launchEntry({name:entry});
    assert.deepEqual(calls,['launch '+(entry==='Map'?'weather-maps':'files')]);
  }
});
