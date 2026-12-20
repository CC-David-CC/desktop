import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const source=readFileSync(new URL('../active-system/desktop-apps.js',import.meta.url),'utf8');
const pick=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const connect=new Function('viewerProfile','window','document','host','session','args',
  pick('const assistantFileRequests=','\n')+pick('const craftTools=','const craftHints=')+
  source.slice(source.indexOf('function qcodexDesktop('))+
  '\nreturn qcodexDesktop(host,session,args);');
function providers(t,profile,subject='member'){
  const session={public:{kind:'registered',sub:'member'}};
  const w={app:'qcodex',ownerSub:'member',workspace:0,id:3};
  const ctrl=new AbortController();
  const signal=ctrl.signal;
  const unused=()=>assert.fail('discovery must not touch storage');
  const host={w,signal,session:()=>session,desktop:{windows:[w],current:0,active:3},
    storage:{signedInSubject:()=>subject,mirrorFileContext:unused,accountFileContext:unused}};
  const api=connect(profile,new EventTarget(),new EventTarget(),host,session,{signal,notify(){},
    documents:{flipPhotoCopy:unused,flipVectorCopy:unused}});
  t.after(()=>ctrl.abort());
  return api;
}
test('mixed viewer only offers supported editor methods',t=>{
  const api=providers(t,{qcodexEditors:['wordcraft']});
  for(const name of ['newWordcraft','wordcraft','openDocument','weather','manageWindow'])
    assert.equal(typeof api[name],'function',name);
  for(const name of ['newGridcraft','gridcraft','deckcraft','pdfcraft','photocraft','flipPhoto',
     'solidcraft','newCadcraft','cadcraft','opencadstudio','flipVector'])
    assert.equal(Object.hasOwn(api,name),false,name);
});
test('a malformed or empty editor list cannot add controls',t=>{
  for(const list of [[],null,{},'wordcraft',['wordcraftx']]){
    const api=providers(t,{qcodexEditors:list});
    assert(!api.wordcraft&&!api.newWordcraft&&!api.cadcraft&&!api.flipVector);
  }
});
test('full viewer retains editor support and owner checks',t=>{
  const api=providers(t,{});
  assert(api.wordcraft&&api.gridcraft&&api.cadcraft&&api.flipVector&&api.opencadstudio);
  assert.throws(()=>providers(t,{qcodexEditors:['wordcraft']},'someone-else'));
});
