import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const read=name=>readFileSync(new URL('../active-system/'+name,import.meta.url),'utf8');
const host=read('desktop-apps.js'),desktop=read('app.js');
const promotion=host.slice(host.indexOf('class GuestTransferIssue'),host.indexOf('const temporaryWorkspaces'));
const transition=desktop.slice(desktop.indexOf('let guestPromotion ='),desktop.indexOf('async function maintainIdentity'));
const runtime={TextEncoder,TextDecoder,setInterval,clearInterval,AbortController};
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
    pendingWebUI:false,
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
    sessionViews:s=>s,locationSession(){},refreshPreviewApps(){},startMirror(){},loadAccountPanelPins(){},identityConfig:null,feedback(){},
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

test('a lost reply still reuses the approved file when the original name is now free',async()=>{
  const guest=tree({'Notes.txt':'guest','Next.txt':'next'});
  const account=tree({'Notes.txt':'original','Notes (guest).txt':'unrelated'});
  const opts=options(()=>true);
  const write=account.write;
  account.write=async(...args)=>{await write(...args);throw Error('Lost acknowledgement');};
  await assert.rejects(promote(guest,account,opts),/Lost acknowledgement/);
  account.data.delete('Notes.txt');
  account.write=write;
  opts.review=()=>assert.fail('already approved');
  await promote(guest,account,opts);
  assert.deepEqual(account.writes,['Notes (guest 2).txt','Next.txt']);
  assert.equal(account.data.get('Notes (guest 2).txt'),'guest');
  assert.equal(account.data.has('Notes.txt'),false);
  assert.equal(account.data.get('Notes (guest).txt'),'unrelated');
});

test('an approved folder keeps its path when the original item is removed or becomes a folder',async()=>{
  for(const replaced of [true,false]){
    const guest=tree({Notes:null,'Notes/First':'one','Notes/Second':'two'});
    const account=tree({Notes:'old'}),opts=options(()=>true);
    const write=account.write;
    account.write=async(...args)=>{await write(...args);throw Error('No reply');};
    await assert.rejects(promote(guest,account,opts),/No reply/);
    account.write=write;
    if(replaced)account.data.set('Notes',null);else account.data.delete('Notes');
    opts.review=()=>assert.fail('already approved');
    await promote(guest,account,opts);
    assert.deepEqual(account.writes,['Notes (guest)','Notes (guest)/First','Notes (guest)/Second']);
    assert.ok(!account.data.has('Notes/First'));
  }
});

test('a transformed project is recovered after verification failure using only its bound receipt',async()=>{
  const guest=tree({'Plan.project':'uploaded'});
  const account=tree({'Plan.project':'original'}),opts=options(()=>true);
  const read=account.version;
  account.version=async path=>{if(path!=='Plan.project')throw Error('Retry verification');return read(path);};
  const write=account.write;
  account.write=async(path,data,expected)=>{
    const saved=await write(path,Buffer.from('server representation'),expected);
    return {...saved,representation:'generated',uploadSHA256:version(data).sha256,uploadBytes:data.length};
  };
  await assert.rejects(promote(guest,account,opts),/Retry verification/);
  account.data.delete('Plan.project');
  account.version=read;
  opts.review=()=>assert.fail('verified against receipt');
  await promote(guest,account,opts);
  assert.deepEqual(account.writes,['Plan (guest).project']);
  assert.equal(account.data.get('Plan (guest).project'),'server representation');
});

test('an unconfirmed generated project is never assumed to match or silently copied again',async()=>{
  const account=tree({'Plan.project':'original'}),guest=tree({'Plan.project':'upload'});
  const opts=options(()=>true),write=account.write;
  account.write=async(path,data,expected)=>{
    await write(path,Buffer.from('generated'),expected);
    throw Error('Lost receipt');
  };
  await assert.rejects(promote(guest,account,opts),/Lost receipt/);
  account.data.delete('Plan.project');
  account.write=write;
  opts.review=(rows,links,uncertain)=>{
    assert.equal(rows.length,0);
    assert.equal(links.length,0);
    assert.deepEqual(JSON.parse(JSON.stringify(uncertain)),[{source:'Plan.project',target:'Plan (guest).project',destination:'Plan.project'}]);
    return false;
  };
  await assert.rejects(promote(guest,account,opts),/cancelled/);
  assert.deepEqual(account.writes,['Plan (guest).project']);
  assert.equal(guest.data.get('Plan.project'),'upload');
  assert.equal(account.data.get('Plan (guest).project'),'generated');
});

test('a changed previous destination never authorizes replacing someone else’s data',async()=>{
  const opts=options(()=>true),guest=tree({Notes:'guest'}),account=tree({Notes:'account'});
  await promote(guest,account,opts);
  account.data.set('Notes (guest)','new version');
  opts.review=([row])=>{assert.equal(row.target,'Notes (guest 2)');return false;};
  await assert.rejects(promote(guest,account,opts),/cancelled/);
  account.data.delete('Notes');
  opts.review=(rows,links,uncertain)=>{
    assert.equal(rows.length,0);
    assert.equal(uncertain[0].destination,'Notes');
    assert.equal(uncertain[0].target,'Notes (guest)');
    return false;
  };
  await assert.rejects(promote(guest,account,opts),/cancelled/);
  assert.equal(account.data.get('Notes (guest)'),'new version');
  assert.deepEqual(account.writes,['Notes (guest)']);
});

test('a source file under a renamed folder is distinguished from a project name change',async()=>{
  const data='date,count\nFriday,5';
  const project=path=>JSON.stringify({version:'codi-data-project/4',source:{path,header:'present',sha256:version(data).sha256},sql:'SELECT * FROM data',viewer:{}});
  const guest=tree({Data:null,'Data/Rows.csv':data,'Report.codi-data.json':project('/Data/Rows.csv'),
    'Unrelated.codi-data.json':project('/private/account.csv'),'Broken.codi-data.json':'invalid'});
  const account=tree({Data:'collision','Report.codi-data.json':'preserve'});
  let approve=false;
  const opts=options((rows,links)=>{
    assert.deepEqual(account.writes,[]);
    assert.equal(rows.length,2);
    assert.deepEqual(JSON.parse(JSON.stringify(links)),[
      {project:'Report.codi-data.json',source:'Data/Rows.csv',target:'Data (guest)/Rows.csv'}]);
    return approve;
  });
  await assert.rejects(promote(guest,account,opts),/cancelled/);
  approve=true;
  await promote(guest,account,opts);
  assert.equal(account.data.get('Report.codi-data.json'),'preserve');
  assert.equal(account.data.get('Report (guest).codi-data.json'),project('/Data/Rows.csv'));
  assert.equal(account.data.get('Data (guest)/Rows.csv'),data);
});

test('only conflicts involving renamed data need a bounded project read before review',async()=>{
  const guest=tree({'notes.txt':'new','Plan.codi-data.json':'project'});
  const account=tree({'notes.txt':'old'});
  guest.read=()=>assert.fail('should not read unrelated guest bytes before review');
  await assert.rejects(promote(guest,account,options(()=>false)),/cancelled/);
  assert.equal(account.writes.length,0);
});

test('the review quotes project links and uncertain paths and preserves trusted confirmation',async()=>{
  let message,details;
  const review=vm.runInNewContext(promotion+'\nreviewGuestCopies',{...runtime,
    confirmDesktop:async(m,d)=>{message=m;details=d;return false;}
  });
  await review([],()=>{},[{project:'Plan\u202e.json',source:'S.csv',target:'S (guest).csv'}],
    [{source:'A.project',target:'A (guest).project',destination:'A.project'}]);
  assert.ok(details.requireTrustedClick);
  assert.match(details.items[0],/could not verify.*another copy at "A.project"/i);
  assert.match(details.items[1],/Plan\\u202e.*still links to "S.csv".*S \(guest\).csv/);
  assert.match(message,/original paths/);
});

test('partial registration reports receipts, protects secrets and checks matching copies on retry',async()=>{
  const app=signInFixture(),progress=[],results=[];
  app.workspace.files.data.set('Second','second');
  app.workspace.files.data.set('Third','third');
  app.approve=()=>true;
  app.feedback=message=>results.push(message);
  const write=app.account.write;
  app.account.write=async(...args)=>{
    const receipt=await write(...args);
    if(args[0]==='Second')throw Error('private account contents');
    return receipt;
  };
  await assert.rejects(app.change('register','','',()=>true,m=>progress.push(m)),error=>{
    assert.match(error.message,/account was created.*Confirmed 1 of 3.*One more.*Guest files remain/);
    assert.doesNotMatch(error.message,/private|other-account-file|Second/);
    return true;
  });
  assert.ok(progress.some(m=>m.includes('1 of 3 new files confirmed')));
  assert.equal(app.workspace.transferring,false);
  assert.equal(app.currentSession.public.kind,'anonymous');
  assert.equal(app.workspace.files.data.get('Third'),'third');
  assert.equal(app.root.inert,false);
  app.account.data.delete('File');
  app.account.write=write;
  app.state.sessionId='second-session';
  app.approve=()=>assert.fail('already approved');
  await app.change('signin','','',()=>true,m=>progress.push(m));
  assert.ok(progress.some(m=>m.includes('3 of 3 checked')));
  assert.match(results.at(-1),/Verified 3 guest files/);
  assert.deepEqual(app.account.writes,['File (guest)','Second','Third']);
  assert.equal(app.currentSession.public.kind,'registered');
});

test('failure to verify the last file reports only completed checks and retries without a write',async()=>{
  const app=signInFixture(),read=app.account.version;
  app.workspace.files.data.set('Second','second');
  app.approve=()=>true;
  app.account.version=path=>{if(path==='Second')throw Error('secret');return read(path);};
  await assert.rejects(app.change('signin'),error=>{
    assert.match(error.message,/Verified 1 of 2 guest files.*same account/);
    assert.doesNotMatch(error.message,/secret|One more/);
    return true;
  });
  const previous=[...app.account.writes];
  app.account.version=read;
  await app.change('signin');
  assert.deepEqual(app.account.writes,previous);
});

test('the authority check still blocks a write after a progress update',async()=>{
  const guest=tree({File:'abc'}),account=tree();
  const opts=options();
  let valid=true;
  opts.check=()=>{if(!valid)throw Error('session changed');};
  opts.progress=state=>{if(state.phase==='copy')valid=false;};
  await assert.rejects(promote(guest,account,opts),/session changed/);
  assert.deepEqual(account.writes,[]);
  assert.equal(opts.copies.size,0);
});

test('a folder acknowledgement survives a session change before any children are written',async()=>{
  const guest=tree({Data:null,'Data/One':'guest'}),account=tree({Data:'old'});
  let active=true;
  const original=account.mkdir,opts=options(()=>true);
  account.mkdir=async p=>{await original(p);active=false;};
  opts.check=()=>{if(!active)throw Error('Session expired');};
  await assert.rejects(promote(guest,account,opts),/Session expired/);
  assert.deepEqual(account.writes,['Data (guest)']);
  active=true;
  opts.review=()=>assert.fail('approved folder already exists');
  await promote(guest,account,opts);
  assert.deepEqual(account.writes,['Data (guest)','Data (guest)/One']);
  assert.equal(account.data.get('Data'),'old');
});

test('an interrupted registration opens Sign in, retains only the username and requires a fresh submission',async()=>{
  for(const failure of ['write','layout']){
    const app=signInFixture(),nodes=[],calls=[],authenticate=app.accountSession;
    app.accountSession=async mode=>{calls.push(mode);return authenticate();};
    app.approve=()=>true;
    const write=app.account.write;
    if(failure==='write')app.account.write=async()=>{throw Error('private file name');};
    else app.surfaces.get('Desktop').saveLayout=()=>false;
    const make=(tag,cls='',textContent='')=>{
      const node={tag,cls,textContent,dataset:{},style:{},children:[],value:'',isConnected:true,
        append(...children){this.children.push(...children);},setAttribute(){},focus(){this.focused=true;},
        addEventListener(type,listener){this[type]=listener;}};
      nodes.push(node);
      return node;
    };
    Object.assign(app,{make,textButton:label=>make('button','',label),applyScreenKeyboardPolicy(){}});
    const method=desktop.slice(desktop.indexOf('  showAccountForm('),desktop.indexOf('  async showDeviceStorage('));
    const surface=vm.runInContext('({'+method+'})',app);
    Object.assign(surface,{root:{append(){}},closePopups(){for(const n of nodes)n.isConnected=false;},
      popupBackdrop(){},positionPopup(){},localLeft(){},localTop(){}});
    surface.showAccountForm('register',{});
    const current=()=>nodes.filter(n=>n.isConnected);
    const form=()=>current().find(n=>n.tag==='form');
    const field=name=>current().find(n=>n.name===name);
    const secret=field('password'),repeat=field('confirmation');
    field('username').value='Tester';
    secret.value=repeat.value='secret';
    await form().submit({preventDefault(){}});
    assert.deepEqual(calls,['register']);
    assert.equal(secret.value,'');
    assert.equal(repeat.value,'');
    assert.equal(field('confirmation'),undefined);
    assert.equal(field('password').value,'');
    assert.equal(field('password').autocomplete,'current-password');
    assert.equal(field('username').value,'Tester');
    assert.equal(current().find(n=>n.tag==='h3').textContent,'Sign in');
    const problem=current().find(n=>n.cls==='account-error');
    assert.ok(problem.focused);
    assert.match(problem.textContent,/account was created.*sign in/i);
    assert.doesNotMatch(problem.textContent,/secret|private/);
    assert.equal(app.currentSession.public.kind,'anonymous');
    app.surfaces.get('Desktop').saveLayout=()=>true;
    app.account.write=write;
    field('password').value='secret';
    await form().submit({preventDefault(){}});
    assert.deepEqual(calls,['register','signin']);
    assert.equal(app.currentSession.public.kind,'registered');
    assert.deepEqual(app.account.writes,['File (guest)']);
  }
});
