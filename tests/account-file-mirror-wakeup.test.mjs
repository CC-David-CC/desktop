import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script=readFileSync(new URL('../active-system/desktop-apps.js',import.meta.url),'utf8');
const block=script.slice(script.indexOf('const serverFilesAvailable='),script.indexOf('// The v86 home'))
  .replaceAll("import('./storage/browser/", "loadTestModule('./storage/browser/");

function fixture(){
  const first={public:{sub:'account-a'}}, second={public:{sub:'account-b'}};
  const clients=[], mirrors=[], calls=[];
  let finishWrite;
  const writePending=new Promise(resolve=>{finishWrite=resolve;});
  class UserFiles {
    #authority;
    constructor(authority){this.#authority=authority;clients.push(this);}
    get acceptsBlobWrites(){return this.#authority.startsWith('account-');}
    async request(operation){calls.push(operation);return {authority:this.#authority};}
    async list(){return this.request('list');}
    async write(path){return path==='delayed'?writePending:this.request('write');}
    async mkdir(){return this.request('mkdir');}
    async rename(){throw Object.assign(Error('Stale revision'),{status:409});}
    async remove(){return this.request('remove');}
  }
  const vmContext=vm.createContext({
    console,window:{CODI_PRIVATE_FILES_UI:1},currentSession:first,setInterval:()=>{},
    signedInSubject:()=>vmContext.currentSession?.public.sub,
    identityConfig:{gateway:{version:'codi-user-files/1'},identity:{issuer:'https://webos.test'}},
    accountServices:{UserFiles},sessionAccounts:new Map([first,second].map(
      session=>[session,{createFileAuthority:()=>session.public.sub}]
    )),
    loadTestModule:async path=>path.endsWith('/mirror.mjs')?{}:{
      async openAccountFileMirror({server,valid}){
        const mirror={server,valid,wakes:0,syncs:0,async sync(){mirror.syncs++;},
          close(){mirror.closed=true;},serverChanged(){mirror.wakes++;}};
        mirrors.push(mirror);
        return mirror;
      }
    }
  });
  const {read,mirror,stop,start}=vm.runInContext(block+`
    ;({read:serverFileContext,mirror:mirrorFileContext,stop:closeAccountMirror,start:startMirror})
  `,vmContext);
  return {read,mirror,stop,start,first,second,clients,mirrors,calls,finishWrite,
    changeSession:session=>{vmContext.currentSession=session;}};
}

test('confirmed direct mutations wake the same account mirror and retain the shared authority',async ()=>{
  const f=fixture();
  const before=await f.read();
  await before.files.mkdir('Documents');
  const {files:mirror}=await f.mirror();
  const c=await f.read();
  assert.equal(mirror.wakes,0);
  assert.equal(c.files,before.files);
  assert.equal(mirror.server,f.clients[0]);
  assert.equal(f.clients.length,1);
  assert.equal(c.files.acceptsBlobWrites,true);
  assert.deepEqual(await c.files.list(),{authority:c.owner});
  await c.files.request('version');
  await assert.rejects(c.files.rename(),{status:409});
  await mirror.server.write('mirror-owned');
  assert.equal(mirror.wakes,0);
  assert.deepEqual(await c.files.write('direct'),{authority:c.owner});
  await c.files.mkdir();
  await c.files.remove();
  assert.equal(mirror.wakes,3);
  mirror.serverChanged=()=>{throw Error('Mirror unavailable');};
  assert.deepEqual(await c.files.write('direct'),{authority:c.owner});
});

test('a late acknowledgement from a closed or switched session cannot wake another mirror',async ()=>{
  const f=fixture(), before=await f.read(), {files:oldMirror}=await f.mirror();
  const pending=before.files.write('delayed');
  f.stop({suspend:true});
  assert.ok(oldMirror.closed);
  f.changeSession(f.second);
  f.start();
  const {files:newMirror}=await f.mirror(), newContext=await f.read();
  f.finishWrite({committed:true});
  assert.deepEqual(await pending,{committed:true});
  assert.equal(oldMirror.wakes,0);
  assert.equal(newMirror.wakes,0);
  assert.equal(before.valid(),false);
  assert.equal(newContext.owner,'account-b');
  await newContext.files.write('direct');
  assert.equal(newMirror.wakes,1);
});
