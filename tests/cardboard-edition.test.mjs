import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=name=>readFileSync(new URL('../active-system/'+name,import.meta.url),'utf8');
const required=['cardboard-studio','files','vectorcraft','account-management'];
const full=[...required,'qcodex','terminal','weather-maps'];

async function boot(doc,apps=full){
  const html=source(doc);
  const edition=html.match(/<html[^>]+data-edition="([^"]+)"/)?.[1];
  const profile={version:'webos-existing-viewer/1',apps:[...apps],speech:true,guest:true,
    offlineCache:false,backgroundTools:['example'],accountCanaries:['preview'],qcodexEditors:['wordcraft']};
  const error={},loaded=[];
  const window={};
  const context=vm.createContext({
    AbortSignal,location:{search:'?edition=cardboard'},navigator:{},window,
    document:{documentElement:{dataset:{edition}},querySelector:()=>error,createElement:()=>({}),
      body:{append(script){loaded.push(script.src);script.onload();}}},
    fetch:async path=>({ok:true,json:async()=>path==='viewer-profile.json'?profile:{id:'b'.repeat(64)}})
  });
  await vm.runInContext(source('bootstrap.js'),context);
  return {profile:window.CODI_VIEWER_PROFILE,error:error.textContent,loaded};
}

test('Cardboard desktop has a fixed signed-in menu and the regular desktop scripts',async()=>{
  const {profile,loaded,error}=await boot('cardboard.html');
  assert.equal(error,undefined);
  assert.equal(profile.edition,'cardboard');
  assert.deepEqual([...profile.apps],required);
  assert.equal(profile.guest,false);
  assert.equal(profile.speech,false);
  assert.ok(Object.isFrozen(profile.apps));
  for(const k of ['qcodexEditors','backgroundTools','accountCanaries'])assert.equal(profile[k].length,0);
  assert.deepEqual(loaded,(await boot('index.html')).loaded);
  assert.equal(loaded.length,4);
});

test('query parameters cannot shrink the ordinary desktop or change its guest access',async()=>{
  const {profile}=await boot('index.html');
  assert.equal(profile.edition,undefined);
  assert.deepEqual(profile.apps,full);
  assert.equal(profile.guest,true);
  assert.deepEqual(profile.qcodexEditors,['wordcraft']);
});

test('incomplete Cardboard release stops before launching a partial desktop',async()=>{
  for(const absent of required){
    const {profile,error,loaded}=await boot('cardboard.html',full.filter(a=>a!==absent));
    assert.equal(profile,undefined);
    assert.match(error,/Incomplete Cardboard edition/);
    assert.deepEqual(loaded,[]);
  }
});

test('only the regular desktop checks guest networking when the account menu opens',async()=>{
  const app=source('app.js');
  const method=app.slice(app.indexOf('  appendNetworkInfo(popup){'),app.indexOf('  showStatus(type,anchor)'));
  let checks=0;
  const rendered=[];
  const menu=vm.runInNewContext('({'+method+'})',{
    currentSession:{},navigator:{onLine:true},make:(_tag,_class,label)=>({label}),
    guestNetworkAuthority:()=>({status:async()=>{checks++;return null;}})
  });
  const popup={append:(...nodes)=>rendered.push(...nodes)};
  menu.isCardboardDesktop=true;
  menu.appendNetworkInfo(popup);
  assert.equal(checks,0);
  assert.deepEqual(rendered,[]);
  menu.isCardboardDesktop=false;
  menu.appendNetworkInfo(popup);
  assert.equal(checks,1);
  assert.equal(rendered[0].label,'Network');
});
