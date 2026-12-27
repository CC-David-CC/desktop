import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const app=readFileSync(new URL('../active-system/app.js',import.meta.url),'utf8');
function declaration(name,after){
  const start=app.indexOf('async function '+name+'('),end=app.indexOf(after,start);
  assert.ok(start>=0 && end>start);
  return app.slice(start,end);
}

function setup(kind='anonymous'){
  const events=[];
  const session={public:{kind}};
  const ctx=vm.createContext({
    currentSession:session,accountTransition:false,sessionEnding:false,renewingIdentity:false,
    identityConfig:{},sessionAccounts:new WeakMap(),
    refreshRecoveryPolicy:async()=>events.push('policy'),
    endSession:async()=>events.push('end'),
  });
  const recover=declaration('recoverDesktopSession','function loadAccountPanelPins(')
    .replace("    const {refreshRecoveryPolicy}=await import('./assets/desktop/recovery-policy.mjs');",'');
  const renew=declaration('renewAccountSession','async function logoutAccountSession(');
  return {ctx,session,events,run:vm.runInContext(renew+'\n'+recover+'\nrecoverDesktopSession',ctx)};
}

test('anonymous score recovery checks the policy without an account renewal',async()=>{
  const {ctx,events,session,run}=setup();
  await run();
  assert.equal(ctx.currentSession,session);
  assert.deepEqual(events,['policy']);
  assert.equal(ctx.renewingIdentity,false);
});

test('guest recovery stays blocked on a policy change and retries with the same guest',async()=>{
  const {ctx,run}=setup();
  const policy=ctx.refreshRecoveryPolicy;
  ctx.refreshRecoveryPolicy=async()=>{throw Error('configuration changed');};
  await assert.rejects(run(),/configuration changed/);
  assert.equal(ctx.renewingIdentity,false);
  ctx.refreshRecoveryPolicy=policy;
  await run();
});

test('registered users still renew, end on 401, and retain transient errors',async()=>{
  const {ctx,events,session,run}=setup('registered');
  await assert.rejects(run(),/Account session unavailable/);
  ctx.sessionAccounts.set(session,{renew:async()=>events.push('renew')});
  await run();
  assert.deepEqual(events,['policy','policy','renew']);
  for(const status of [503,401]){
    ctx.sessionAccounts.set(session,{async renew(){throw Object.assign(Error('renewal'),{status});}});
    if(status===503)await assert.rejects(run(),/renewal/);
    else await run();
  }
  assert.deepEqual(events,['policy','policy','renew','policy','policy','end']);
  assert.equal(ctx.renewingIdentity,false);
});

test('a different session cannot take the place of one awaiting the recovery policy',async()=>{
  const {ctx,run,events}=setup();
  ctx.refreshRecoveryPolicy=async()=>{
    ctx.currentSession={public:{kind:'registered'}};
    ctx.sessionAccounts.set(ctx.currentSession,{renew:async()=>events.push('wrong account')});
  };
  await assert.rejects(run(),/account operation/);
  assert.deepEqual(events,[]);
  assert.equal(ctx.renewingIdentity,false);
});

test('a client-backed projection is always checked and an unknown kind stays blocked',async()=>{
  const {ctx,run,session,events}=setup();
  ctx.sessionAccounts.set(session,{renew:async()=>events.push('renew')});
  await run();
  assert.deepEqual(events,['policy','renew']);
  await assert.rejects(setup('unknown').run(),/Account session unavailable/);
});
