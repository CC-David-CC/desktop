import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../active-system/app.js', import.meta.url), 'utf8');
const method = script.slice(script.indexOf('  launchEntry(entry) {'), script.indexOf('  activateWindow(w){'));
const init = script.slice(script.indexOf('async function initializeSession()'));
const guest = init.slice(init.indexOf("  if (session.public.kind === 'anonymous') {"),
  init.indexOf('  void accountServices.restoreTextRecovery('));
assert(method && guest);

function fixture(kind='anonymous', running=false) {
  const session={public:{kind}}, calls=[];
  const profile={currentSession:session, applicationIds:{Map:'weather-maps',Weather:'weather',Files:'files'}};
  const desktop = {windows:[], current:1, ...vm.runInNewContext('({'+method+'})',profile),
    launch(app) {
      calls.push(app);
      const w={app,workspace:this.current};this.windows.push(w);return w;
    }};
  const start=()=>vm.runInNewContext('(()=>{'+guest+'})()',{
    ...profile,session,identityConfig:{},desktopLifecycle:running,enabledApp:()=>true,
    surfaces:new Map([['Desktop',desktop]]),
    startSessionLifecycle(seen){assert.equal(seen,session);calls.push('session');}
  });
  return {desktop,calls,start};
}

test('new guests start the session without launching apps or reading dismissal preferences', () => {
  const {desktop,calls,start}=fixture();
  start();
  assert.deepEqual(calls,['session']);
  assert.equal(desktop.windows.length,0);
  assert.ok(!script.includes('webos:guest-weather-maps-dismissed'));
});

test('starting the guest session preserves a window opened during startup', () => {
  const {desktop,calls,start}=fixture();
  desktop.launchEntry({name:'Map'});
  start();
  assert.deepEqual(calls,['weather-maps','session']);
  assert.equal(desktop.windows.length,1);
});

test('Weather, Weather Maps and Files open only by request across workspaces', () => {
  for(const kind of ['anonymous','registered']){
    const {desktop,calls,start}=fixture(kind,true);
    desktop.windows.push({app:'weather-maps',workspace:2});
    start();
    assert.deepEqual(calls,[]);
    for (const name of ['Map','Weather','Files','Map'])desktop.launchEntry({name});
    assert.deepEqual(calls,['weather-maps','weather','files','weather-maps']);
    assert.equal(desktop.windows[0].workspace,2);
  }
});
