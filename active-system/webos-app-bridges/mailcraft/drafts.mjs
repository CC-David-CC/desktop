// MailCraft's local JMAP drafts are private to the signed-in WebOS account.
// Incoming mail, credentials and the Outbox use the ordinary mailbox service.
const directory = 'Documents/MailCraft Drafts';
const limit = 128 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal:true});

function rows(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw Error('Invalid MailCraft drafts.');
  const result = new Map();
  for (const row of data) {
    if (!row || row.draft !== true || typeof row.messageId !== 'string' || !row.messageId ||
        row.server || result.has(row.messageId)) throw Error('Invalid MailCraft draft.');
    // These numbers locate the message in one native session. The Message-ID
    // identifies the same editable draft across sessions.
    const {id, account, folder, ...draft} = row;
    result.set(row.messageId, JSON.stringify(draft));
  }
  return result;
}

function textOf(entries) {
  return '[' + Array.from(entries.values()).join(',') + ']';
}

function mergeDrafts(saved, before, next) {
  const merged = new Map(saved);
  for (const key of new Set([...before.keys(), ...next.keys()])) {
    const old = before.get(key);
    const value = next.get(key);
    if (old === value || saved.get(key) === value) continue;
    if (saved.get(key) !== old) {
      throw Error('The same draft changed in another window. Download your open copy before reopening MailCraft.');
    }
    if (value === undefined) merged.delete(key);
    else merged.set(key, value);
  }
  return merged;
}

export async function workspaceDrafts({files, address, check, notice}) {
  const path = directory + '/' + address + '.json';
  const busy = 'Saving drafts to this WebOS account…';
  const unavailable = 'Drafts could not be saved. Keep MailCraft open and retry, or download your copy.';
  let local, confirmedLocal, confirmedRemote, version;
  let pending = null;
  let fatal = false;
  let ensured = false;

  async function read() {
    check();
    let file;
    try { file = await files.read(path); }
    catch (err) {
      check();
      if (err.status === 404) return {saved:new Map(), version:null};
      throw err;
    }
    check();
    if (file.data.byteLength > limit) throw Error('The saved drafts exceed the workspace file size limit.');
    const envelope = JSON.parse(decoder.decode(file.data));
    if (envelope.format !== 'webos-mailcraft-drafts/1' || envelope.address !== address) {
      throw Error('The draft file does not belong to this mailbox.');
    }
    return {saved:rows(JSON.stringify(envelope.drafts)), version:file.sha256};
  }

  async function ensureDirectory() {
    if (ensured) return;
    check();
    try { await files.mkdir(directory); }
    catch (err) {
      if (err.status !== 409) throw err;
      check();
      await files.list(directory);
    }
    check();
    ensured = true;
  }

  let starting;
  try {
    starting = await read();
  } catch (err) {
    check();
    // The mailbox can still receive messages. Keep the inaccessible draft file
    // intact and let this window download any newly composed drafts.
    fatal = true;
    starting = {saved:new Map(), version:null};
    notice('Saved drafts could not be opened. New drafts can be downloaded from this window.', true);
  }
  confirmedRemote = starting.saved;
  version = starting.version;
  local = confirmedLocal = textOf(confirmedRemote);

  async function drain() {
    while (confirmedLocal !== local) {
      check();
      const before = rows(confirmedLocal);
      const nextText = local;
      const next = rows(nextText);
      let complete = false;
      for (let attempt = 0; attempt < 3 && !complete; attempt++) {
        const merged = mergeDrafts(confirmedRemote, before, next);
        if (textOf(merged) !== textOf(confirmedRemote)) {
          await ensureDirectory();
          const data = encoder.encode(JSON.stringify({format:'webos-mailcraft-drafts/1', address, drafts:JSON.parse(textOf(merged))}));
          if (data.byteLength > limit) throw Error('The drafts exceed the workspace file size limit.');
          check();
          try {
            const receipt = await files.write(path, data, version);
            check();
            version = receipt.sha256;
          } catch (err) {
            check();
            // A retry can follow an uncertain write, or a different window can
            // have saved first. Reconcile the local change with what is there.
            const latest = await read();
            if (latest.version === version) throw err;
            confirmedRemote = latest.saved;
            version = latest.version;
            continue;
          }
        }
        confirmedRemote = merged;
        confirmedLocal = nextText;
        complete = true;
      }
      if (!complete) throw Error('Another window is saving these drafts. Try again.');
    }
  }

  function flush() {
    check();
    if (fatal) return Promise.reject(Error('Saved drafts could not be opened. Download your copy before closing MailCraft.'));
    if (pending) return pending;
    if (local === confirmedLocal) return Promise.resolve();
    notice(busy, false);
    pending = drain().then(() => {
      notice('Drafts saved to this WebOS account.', false);
    }, error => {
      notice(error.message.includes('same draft changed') ? error.message : unavailable, true);
      throw error;
    }).then(() => {
      pending = null;
      if (local !== confirmedLocal) return flush();
    }, error => {
      pending = null;
      throw error;
    });
    return pending;
  }

  const bridge = {
    address,
    initial:local,
    save(text) {
      check();
      if (typeof text !== 'string' || text.length > limit) throw Error('The drafts exceed the workspace file size limit.');
      local = textOf(rows(text));
      void flush().catch(() => {});
    },
    failed() {
      fatal = true;
      notice('Saved drafts could not be opened. Close and reopen MailCraft to read them again.', true);
    },
  };
  return {
    bridge, flush,
    snapshot() { return new Blob([JSON.stringify({format:'webos-mailcraft-drafts/1', address, drafts:JSON.parse(local)})], {type:'application/json'}); },
    get pending() { return Boolean(pending) || local !== confirmedLocal; },
  };
}
