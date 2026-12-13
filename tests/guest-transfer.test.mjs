import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const read=name=>readFileSync(new URL('../active-system/'+name,import.meta.url),'utf8');
const host=read('desktop-apps.js'),desktop=read('app.js');
const promotion=host.slice(host.indexOf('class GuestTransferIssue'),host.indexOf('const temporaryWorkspaces'));
const transition=desktop.slice(desktop.indexOf('let guestPromotion ='),desktop.indexOf('async function maintainIdentity'));
const runtime={TextEncoder,setInterval,clearInterval,AbortController};
const promote=vm.runInNewContext(promotion+'\npromoteGuestHome',{...runtime});
const version=value=>({bytes:Buffer.byteLength(value),sha256:createHash('sha256').update(value).digest('hex')});
const pathParent=p=>p.substring(0,p.lastIndexOf('/'));
const pathName=p=>p.slice(p.lastIndexOf('/')+1);

// File contents are strings, directories are null. These fixtures expose no
// credentials or cross-tree reads. The destination accepts only new names.
function tree(entries={}){
  const data=new Map(Object.entries(entries)),writes=[];
  function put(path,value){
    assert.ok(!pathParent(path)||data.get(pathParent(path))===null,path);
    if(data.has(path))throw Error('Already exists');
    writes.push(path);data.set(path,value);
  }
  return {
    data,writes,check(){},
    async list(parent){
      assert.ok(!parent||data.get(parent)===null,parent);
      return {entries:[...data].filter(([key])=>pathParent(key)===parent)
        .map(([key,value])=>({name:pathName(key),directory:value===null}))};
    },
    async read(path){return {...version(data.get(path)),data:Buffer.from(data.get(path))};},
    async version(path){return version(data.get(path));},
    async mkdir(path){put(path,null);},
    async write(path,bytes,expected){
      assert.equal(expected,null);
      put(path,bytes.toString());
      return version(bytes);
    }
  };
}
function options(review=()=>assert.fail('unexpected prompt')){
  return {review,check(){},copies:new Map()};
}

test('a late conflict cancels the whole plan before any file or directory is created',async()=>{
  const guest=tree({'first.txt':'new',Folder:null,Images:null,'Images/notes.txt':'guest'});
  const account=tree({Images:null,'Images/notes.txt':'other','private-name':'private bytes'});
  const opts=options(rows=>{
    assert.deepEqual(JSON.parse(JSON.stringify(rows)),[
      {source:'Images/notes.txt',target:'Images/notes (guest).txt'}
    ]);
    return false;
  });
  await assert.rejects(promote(guest,account,opts),/cancelled/);
  assert.deepEqual(account.writes,[]);
  assert.equal(guest.data.get('Images/notes.txt'),'guest');
  assert.equal(opts.copies.size,0);
});

test('keep both reserves all guest and server names, preserves compound suffixes and skips matches',async()=>{
  const guest=tree({
    'Field.codi-data.json':'{"source":{"path":"/source.csv"}}',
    'Field (guest).codi-data.json':'other guest',
    'source.csv':'raw','same.txt':'shared',
  });
  const account=tree({'Field.codi-data.json':'saved','Field (guest 2).codi-data.json':null,
    'source.csv':'account','same.txt':'shared'});
  let calls=0;
  await promote(guest,account,options(rows=>{
    calls++;
    assert.equal(rows.length,2);
    assert.deepEqual(account.writes,[]);
    return true;
  }));
  assert.equal(calls,1);
  assert.equal(account.data.get('Field.codi-data.json'),'saved');
  assert.equal(account.data.get('Field (guest 3).codi-data.json'),guest.data.get('Field.codi-data.json'));
  assert.equal(account.data.get('Field (guest).codi-data.json'),'other guest');
  assert.equal(account.data.get('source (guest).csv'),'raw');
  assert.equal(account.data.get('source.csv'),'account');
  assert.ok(!account.writes.includes('same.txt'));
});

test('file and folder collisions retain both trees, including empty folders, on a retry',async()=>{
  const guest=tree({News:null,'News/A.txt':'one','News/empty':null,'Music.mp3':'guest'});
  const account=tree({News:'account','Music.mp3':null,'Music.mp3/file':'music'});
  const opts=options(rows=>rows.length===2);
  await promote(guest,account,opts);
  assert.equal(account.data.get('News'),'account');
  assert.equal(account.data.get('News (guest)/A.txt'),'one');
  assert.equal(account.data.get('News (guest)/empty'),null);
  assert.equal(account.data.get('Music.mp3/file'),'music');
  assert.equal(account.data.get('Music (guest).mp3'),'guest');
  const expected=account.writes.slice();
  opts.review=()=>assert.fail('already committed');
  await promote(guest,account,opts);
  assert.deepEqual(account.writes,expected);
});

test('an interrupted create resumes the approved copy by digest, never an unrelated file',async()=>{
  const guest=tree({'One.txt':'a','Two.txt':'b'});
  const account=tree({'One.txt':'orig','One (guest).txt':'a'});
  const original=account.write;
  account.write=async(...args)=>{await original(...args);throw Error('Lost reply');};
  const opts=options(()=>true);
  await assert.rejects(promote(guest,account,opts),/Lost reply/);
  account.write=original;
  opts.review=()=>assert.fail('already committed');
  await promote(guest,account,opts);
  assert.deepEqual(account.writes,['One (guest 2).txt','Two.txt']);
  account.data.set('One (guest 2).txt','newer revision');
  opts.review=rows=>{assert.equal(rows[0].target,'One (guest 3).txt');return false;};
  await assert.rejects(promote(guest,account,opts),/cancelled/);
  assert.equal(account.data.get('One (guest 2).txt'),'newer revision');
});

test('renames respect UTF-8 byte limits and never split an emoji',async()=>{
  const name='🔥'.repeat(61)+'.game.json';
  const guest=tree({[name]:'guest'}),account=tree({[name]:'account'});
  await promote(guest,account,options(([item])=>{
    assert.ok(Buffer.byteLength(item.target)<=255);
    assert.match(item.target,/^🔥+ \(guest\)\.game\.json$/u);
    return true;
  }));
  assert.equal(account.data.get(name),'account');
});

test('a proposed destination occupied during review invalidates the plan before copying',async()=>{
  const guest=tree({first:'unrelated',latest:'guest'}),account=tree({latest:'account'});
  const opts=options(([item])=>{account.data.set(item.target,'racing copy');return true;});
  await assert.rejects(promote(guest,account,opts),/files changed/);
  assert.deepEqual(account.writes,[]);
});

test('an expired approval or a changed source blocks the next write',async()=>{
  for(const during of ['review','read']){
    const guest=tree({A:'guest'}),account=tree({A:'saved'});
    let active=true;
    const opts=options(()=>{if(during==='review')active=false;return true;});
    opts.check=()=>{if(!active)throw Error('session ended');};
    if(during==='read'){
      const read=guest.read;
      guest.read=p=>{guest.data.set(p,'newer');return read(p);};
    }
    await assert.rejects(promote(guest,account,opts),/session ended|files changed/);
    assert.deepEqual(account.writes,[]);
  }
});

test('racing writes are create-only, and a changed server digest prevents success',async()=>{
  for(const when of ['before','after']){
    const guest=tree({A:'guest'}),account=tree();
    const write=account.write;
    account.write=async(...args)=>{
      if(when==='before')account.data.set('A','account edit');
      const receipt=await write(...args);
      account.data.set('A','account edit');
      return receipt;
    };
    await assert.rejects(promote(guest,account,options()),/Already exists|files changed/);
    assert.equal(account.data.get('A'),'account edit');
  }
});

test('generated project receipts bind both the guest upload and accepted representation',async()=>{
  const guest=tree({'board.project':'uploaded'}),account=tree();
  account.write=async(path,data,expected)=>{
    assert.equal(expected,null);
    assert.equal(data.toString(),'uploaded');
    assert.ok(!account.data.has(path));
    account.data.set(path,'generated');
    return {representation:'generated',...version('generated'),uploadBytes:data.length,uploadSHA256:version(data).sha256};
  };
  const opts=options();
  await promote(guest,account,opts);
  await promote(guest,account,opts);
  account.data.set('board.project','changed');
  opts.review=()=>false;
  await assert.rejects(promote(guest,account,opts),/cancelled/);
});

function signInFixture(){
  const guest=tree({File:'guest'}),account=tree({File:'account','other-account-file':'private'});
  const prior={public:{kind:'anonymous',sub:'guest'}};
  const changes=[],state={accountId:'registered-a',sessionId:'session-a',phase:'authenticated',expiresAt:Date.now()/1000+300};
  const workspace={
    files:guest,writers:[()=>{changes.push('pause');return ()=>changes.push('resume');}],
    freeze(){changes.push('freeze');return ()=>changes.push('thaw');},
  };
  const client={inspect:()=>state,createFileAuthority:()=>({owner:state.accountId,sessionId:state.sessionId,actorKind:'human'})};
  const root={inert:false,querySelectorAll:()=>[]};
  const app={
    ...runtime,changes,state,workspace,account,root,accountTransition:false,sessionEnding:false,currentSession:prior,
    surfaces:new Map([['Desktop',{root,saveLayout:()=>true,closePopups(){},restoreLayout(){},render(){}}]]),
    temporaryWorkspaces:new WeakMap([[prior,workspace]]),sessionAccounts:new WeakMap(),
    sessionDirtyWindows:()=>[],sameDirtyWindows:()=>true,enabledApp:()=>true,
    confirmSessionEnd:async()=>({initial:[],tracker:{changed:()=>false,quiesce(){},dispose(){}}}),
    accountSession:async()=>{
      const next={public:{kind:'registered',sub:state.accountId,sid:state.sessionId}};
      app.sessionAccounts.set(next,client);
      return next;
    },
    logoutAccountSession:async value=>{changes.push('logout '+value.public.sub);},
    accountServices:{UserFiles:class{constructor(){return account;}}},
    v86Instance:null,terminalSessions:new Map(),stopGuest(){},closeAccountMirror(){},closeBrowserSourcePages(){},
    sessionViews:s=>s,refreshPreviewApps(){},startMirror(){},loadAccountPanelPins(){},identityConfig:null,feedback(){},
    confirmDesktop:async(message,details)=>{
      assert.ok(details.requireTrustedClick);
      assert.equal(details.confirmLabel,'Keep both');
      assert.match(message,/original paths/);
      assert.doesNotMatch(JSON.stringify(details.items),/other-account-file|private/);
      return app.approve();
    },
    approve:()=>false,
  };
  app.change=vm.runInNewContext(promotion+'\n'+transition+'\nchangeAccount',app);
  return app;
}

test('registration cancellation releases guest writers, pins retry to the same account and avoids repeat registration',async()=>{
  const app=signInFixture();
  await assert.rejects(app.change('register'),/cancelled.*account was created/);
  assert.deepEqual(app.changes,['pause','freeze','logout registered-a','thaw','resume']);
  assert.equal(app.currentSession.public.kind,'anonymous');
  assert.equal(app.root.inert,false);
  assert.equal(app.workspace.transferring,false);
  await assert.rejects(app.change('register'),/Choose Sign in/);
  app.state.accountId='registered-b';
  await assert.rejects(app.change('signin'),/unfinished Files transfer/);
  assert.deepEqual(app.account.writes,[]);
  app.state.accountId='registered-a';
  app.state.sessionId='session-new';
  app.approve=()=>true;
  await app.change('signin');
  assert.equal(app.currentSession.public.sub,'registered-a');
  assert.equal(app.account.data.get('File (guest)'),'guest');
});

test('session changes during review and internal storage errors retain the guest without exposing account paths',async()=>{
  for(const mode of ['session','error']){
    const app=signInFixture();
    if(mode==='session')app.approve=()=>{app.state.sessionId='changed';return true;};
    else app.account.version=async()=>{throw Error('private: other-account-file');};
    await assert.rejects(app.change('signin'),error=>/remain in this tab/.test(error.message)&&!/private|other-account-file/.test(error.message));
    assert.deepEqual(app.account.writes,[]);
    assert.equal(app.currentSession.public.kind,'anonymous');
    assert.equal(app.root.inert,false);
    assert.equal(app.changes.at(-1),'resume');
  }
});

test('registration or sign-in stops if authority, session expiry, or form identity changes',async()=>{
  for(const field of ['actor','expired','form']){
    const app=signInFixture();
    let connected=true;
    if(field==='actor'){
      const original=app.accountSession;
      app.accountSession=async()=>{
        const session=await original();
        const client=app.sessionAccounts.get(session);
        const human=client.createFileAuthority();
        client.createFileAuthority=()=>({...human,actorKind:'agent'});
        return session;
      };
    }
    app.approve=()=>{
      if(field==='expired')app.state.expiresAt=0;
      if(field==='form')connected=false;
      return true;
    };
    await assert.rejects(app.change('signin','','',()=>connected),/session or workspace changed/);
    assert.deepEqual(app.account.writes,[]);
    assert.equal(app.changes.at(-1),'resume');
  }
});

test('a stale duplicate review closes itself and forgets the prompt',async()=>{
  const app=signInFixture();
  let tick,cleared=false;
  app.setInterval=callback=>{tick=callback;return 42;};
  app.clearInterval=id=>{assert.equal(id,42);cleared=true;};
  app.confirmDesktop=async(message,{signal})=>{
    app.state.phase='signed-out';
    tick();
    assert.ok(signal.aborted);
    return false;
  };
  await assert.rejects(app.change('signin'),/session or workspace changed/);
  assert.ok(cleared);
  assert.deepEqual(app.account.writes,[]);
});

test('same-name files with identical contents are verified without reading guest bytes twice',async()=>{
  const guest=tree({name:'same'}),account=tree({name:'same'});
  guest.read=()=>assert.fail('no upload needed');
  await promote(guest,account,options());
  assert.deepEqual(account.writes,[]);
});

test('an overlong nested destination aborts preflight before writing siblings',async()=>{
  const nested={root:null,first:'one'};
  let path='root';
  for(let i=0;i<8;i++){
    path+='/'+String(i)+'x'.repeat(253);
    nested[path]=null;
  }
  assert.ok(Buffer.byteLength('/'+path)<=2048);
  const account=tree({root:'a file'});
  await assert.rejects(promote(tree(nested),account,options()),/folder path is too long/);
  assert.deepEqual(account.writes,[]);
});

test('the duplicate dialog uses text only, starts on Cancel and requires a trusted Keep both click',async()=>{
  let dialog,focused;
  const createElement=(tag,cls,text)=>({
    tag,cls,text,children:[],style:{},
    append(...children){this.children.push(...children);},
    get firstElementChild(){return this.children[0];},
    setAttribute(){},addEventListener(){},
    showModal(){this.open=true;},close(){this.open=false;},
    focus(){focused=this;},remove(){this.removed=true;}
  });
  const context={
    ...runtime,crypto:{randomUUID:()=>'fixture'},
    document:{createElement,body:{append(node){dialog=node;}}},
    make:createElement,textButton:(label,click)=>({...createElement('button','',label),click})
  };
  const confirm=host.slice(host.indexOf('function confirmDesktop'),host.indexOf('function promptDesktop'));
  const review=vm.runInNewContext(confirm+promotion+'\nreviewGuestCopies',context);
  const pending=review([{source:'<a>\u202efile.txt',target:'guest.txt'}],()=>{});
  const list=dialog.children[2],actions=dialog.children[3];
  assert.equal(list.tag,'ol');
  assert.equal(list.children[0].text,'"<a>\\u202efile.txt" → "guest.txt"');
  const [cancel,approve]=actions.children;
  assert.equal(focused,cancel);
  assert.equal(cancel.text,'Cancel');
  assert.equal(approve.text,'Keep both');
  approve.click({isTrusted:false});
  assert.ok(dialog.open);
  approve.click({isTrusted:true});
  assert.ok(await pending);
  assert.ok(dialog.removed);
});
