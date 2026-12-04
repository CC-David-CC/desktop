import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {workspaceDrafts} from '../active-system/webos-app-bridges/mailcraft/drafts.mjs';

const address = 'harbor@example.org';
const data = (msg, subject) => ({messageId:msg, draft:true, body:{text:'Fog bell'}, subject});
function accountStorage() {
  let current;
  const error = status => Object.assign(Error('Storage error'), {status});
  return {
    async mkdir() {},
    async list() { return []; },
    async read() { if (!current) throw error(404); return current; },
    async write(path, bytes, expected) {
      if ((current?.sha256 ?? null) !== expected) throw error(409);
      current = {data:bytes.slice(), sha256:createHash('sha256').update(bytes).digest('hex')};
      return current;
    },
  };
}

test('an unsent draft reopens with its body, subject and Message-ID in the same account', async () => {
  const files = accountStorage();
  const open = () => workspaceDrafts({files,address,check(){},notice(){}});
  const first = await open();
  const draft = data('draft-one@harbor.example','First subject');
  first.bridge.save(JSON.stringify([draft]));
  await first.flush();
  const reopened = await open();
  assert.deepEqual(JSON.parse(reopened.bridge.initial), [draft]);
  draft.subject = 'Revised subject';
  reopened.bridge.save(JSON.stringify([draft]));
  await reopened.flush();
  assert.deepEqual(JSON.parse((await open()).bridge.initial), [draft]);
  const other = await workspaceDrafts({files:accountStorage(),address:'other@example.org',check(){},notice(){}});
  assert.deepEqual(JSON.parse(other.bridge.initial), []);
  reopened.bridge.save('[]');
  await reopened.flush();
  assert.deepEqual(JSON.parse((await open()).bridge.initial), []);
});

test('separate windows merge independent drafts and preserve conflicting edits', async () => {
  const files = accountStorage();
  const open = () => workspaceDrafts({files,address,check(){},notice(){}});
  const [left,right] = await Promise.all([open(),open()]);
  const a = data('a@harbor.example','Alpha');
  const b = data('b@harbor.example','Beta');
  left.bridge.save(JSON.stringify([a]));
  right.bridge.save(JSON.stringify([b]));
  await Promise.all([left.flush(),right.flush()]);
  const first = await open(), second = await open();
  assert.deepEqual(new Set(JSON.parse(first.bridge.initial).map(x => x.subject)), new Set(['Alpha','Beta']));
  first.bridge.save(JSON.stringify([{...a,subject:'Left edit'},b]));
  await first.flush();
  second.bridge.save(JSON.stringify([{...a,subject:'Right edit'},b]));
  await assert.rejects(second.flush(), /same draft changed/);
  assert.equal(JSON.parse(await second.snapshot().text()).drafts[0].subject, 'Right edit');
  assert.equal(JSON.parse((await open()).bridge.initial).find(x => x.messageId===a.messageId).subject,'Left edit');
});

test('an uncertain write is reconciled and changing accounts stops all later writes', async () => {
  const files = accountStorage();
  const write = files.write;
  let live = true, lost = true;
  files.write = async (...args) => {
    const result = await write(...args);
    if (lost) { lost = false; throw Error('Reply interrupted'); }
    return result;
  };
  const first = await workspaceDrafts({files,address,check(){if (!live) throw Error('Account changed');},notice(){}});
  first.bridge.save(JSON.stringify([data('a@harbor.example','Harbor')]));
  await first.flush();
  live = false;
  assert.throws(() => first.bridge.save('[]'), /Account changed/);
  const reopened = await workspaceDrafts({files,address,check(){},notice(){}});
  assert.equal(JSON.parse(reopened.bridge.initial)[0].subject,'Harbor');
});

test('a read from the wrong mailbox or an unreadable file never replaces the stored data', async () => {
  const files = accountStorage();
  const first = await workspaceDrafts({files,address,check(){},notice(){}});
  first.bridge.save(JSON.stringify([data('a@harbor.example','Harbor')]));
  await first.flush();
  const mismatch = await workspaceDrafts({files,address:'other@example.org',check(){},notice(){}});
  assert.deepEqual(JSON.parse(mismatch.bridge.initial), []);
  await assert.rejects(mismatch.flush(), /could not be opened/);
  const before = await files.read();
  files.read = async () => ({...before,data:new TextEncoder().encode('{')});
  const damaged = await workspaceDrafts({files,address,check(){},notice(){}});
  const newDraft = data('second@harbor.example','New draft');
  damaged.bridge.save(JSON.stringify([newDraft]));
  assert.ok(damaged.pending);
  await assert.rejects(damaged.flush(), /could not be opened/);
  assert.deepEqual(JSON.parse(await damaged.snapshot().text()).drafts, [newDraft]);
  assert.equal((await files.read()).sha256, before.sha256);
});
