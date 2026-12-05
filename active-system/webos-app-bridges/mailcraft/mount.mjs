import {workspaceDrafts} from './drafts.mjs';

export function mount(host) {
  const owner = host.storage.signedInSubject();
  const session = host.session();
  if (!owner || host.w.ownerSub !== owner) {
    throw Error('Sign in to WebOS to use MailCraft.');
  }

  const element = document.createElement('div');
  element.className = 'window-content';
  element.textContent = 'Opening MailCraft…';
  const current = () => !host.signal.aborted &&
    session === host.session() && owner === host.storage.signedInSubject();
  const check = () => {
    if (!current()) throw new DOMException('The WebOS account changed.', 'AbortError');
  };
  const signedOut = 'Your WebOS session ended. Sign out and sign in again to reconnect MailCraft.';
  const mailSession = new URL('/api/mailcraft/jmap/session', location.origin).href;

  async function issue() {
    check();
    const context = await host.storage.accountFileContext();
    check();
    if (!context.valid()) throw Error('Sign in again to use MailCraft.');
    const result = await context.files.request('ticket', {resource: 'mailcraft'});
    check();
    if (!context.valid() || result?.session !== mailSession ||
        !/^[a-z][a-z0-9]{2,27}@ksu\.codes$/.test(result?.address ?? '') ||
        !/^[A-Za-z0-9_-]{43}$/.test(result?.ticket ?? '')) {
      throw Error('The mailbox authorization was invalid.');
    }
    return result;
  }

  const mailbox = document.createElement('div');
  mailbox.style.cssText = 'display:flex;flex-direction:column;height:100%;color:var(--desktop-text)';
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  status.style.cssText = 'background:var(--desktop-raised);overflow-wrap:anywhere';
  function showStatus(message) {
    status.style.padding = message ? '8px 12px' : '';
    status.textContent = message;
  }
  const deliveryStatus = document.createElement('p');
  deliveryStatus.setAttribute('role', 'status');
  deliveryStatus.hidden = true;
  function deliveryMessage(message) {
    if (!current()) return;
    deliveryStatus.textContent = message;
    deliveryStatus.hidden = !message;
  }
  const outsideMail = document.createElement('button');
  outsideMail.type = 'button';
  outsideMail.textContent = 'Outside mail';
  outsideMail.style.cssText = 'align-self:flex-end;margin:4px 8px';
  function openInboundBudget(context) {
    check();
    if (!context.valid() || outsideMail.disabled) return;
    outsideMail.disabled = true;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Outside mail');
    dialog.style.cssText = 'width:min(25rem,90vw);max-height:85dvh;overflow:auto';
    const title = document.createElement('h2');
    title.textContent = 'Outside mail';
    const description = document.createElement('p');
    description.textContent = 'Each delivered message costs 1 CC. Set the daily limit to 0 to turn off outside mail. The limit resets at midnight UTC.';
    const form = document.createElement('form');
    const cap = document.createElement('input');
    cap.type = 'number';
    cap.required = true;
    cap.min = '0';
    cap.max = '2147483647';
    cap.step = '1';
    cap.disabled = true;
    const label = document.createElement('label');
    label.append('Daily limit (CC) ', cap);
    const payer = document.createElement('select');
    payer.disabled = true;
    const payerLabel = document.createElement('label');
    payerLabel.append('Charge to ', payer);
    const saved = document.createElement('p');
    saved.setAttribute('role', 'status');
    saved.textContent = 'Checking your outside mail limit…';
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Save limit';
    save.disabled = true;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    const dismiss = () => dialog.close();
    close.addEventListener('click', dismiss);
    host.signal.addEventListener('abort', dismiss, {once:true});
    dialog.addEventListener('close', () => {
      host.signal.removeEventListener('abort', dismiss);
      outsideMail.disabled = false;
      dialog.remove();
    }, {once:true});
    const active = () => dialog.open && current() && context.valid();
    let savedPayer = '';
    async function readLimit(prefix = '') {
      const budget = await context.files.request('inbound-settings', {resource: 'mailcraft'});
      if (!active()) return;
      const sponsors = budget.sponsors ?? [];
      payer.replaceChildren(new Option('My wallet', ''));
      for (const sponsor of sponsors) {
        payer.append(new Option(sponsor.name + (sponsor.canCover ? '' : ' (paused)'), sponsor.id));
      }
      savedPayer = budget.sponsorship ?? '';
      payer.value = savedPayer;
      cap.value = budget.cap;
      cap.disabled = payer.disabled = save.disabled = !budget.permission;
      const paused = sponsors.find(sponsor => sponsor.id === budget.sponsorship && !sponsor.canCover);
      saved.textContent = budget.permission ?
        prefix + budget.used + ' CC charged or reserved today.' +
          (paused && budget.cap ? ' Outside mail is paused. Choose a payer that can cover the next delivery.' : '') :
        'Outside mail needs account approval.';
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!active() || save.disabled) return;
      save.disabled = true;
      try {
        await context.files.request('inbound-budget', {
          resource: 'mailcraft', cap: cap.valueAsNumber,
          ...(payer.value === savedPayer ? {} : {sponsorship: payer.value || null}),
        });
        if (active()) await readLimit('Limit saved. ');
      } catch (error) {
        if (!active()) return;
        saved.textContent = error.message;
        save.disabled = false;
      }
    });
    form.append(label, payerLabel, saved, save, close);
    dialog.append(title, description, form);
    element.append(dialog);
    dialog.showModal();
    void readLimit().catch(error => { if (active()) saved.textContent = error.message; });
  }
  async function reviewDelivery(makeQuote, context) {
    check();
    const {workspaces} = await context.files.request('billing-workspaces', {resource: 'mailcraft'});
    check();
    if (!context.valid()) throw Error('The WebOS account changed.');
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Review mail delivery');
    dialog.style.cssText = 'width:min(28rem,90vw);max-height:85dvh;overflow:auto';
    const title = document.createElement('h2');
    title.textContent = 'Review mail delivery';
    const payerLabel = document.createElement('label');
    payerLabel.textContent = 'Charge to ';
    const payer = document.createElement('select');
    payer.append(new Option('My wallet', ''));
    for (const account of workspaces) payer.append(new Option(account.name, account.id));
    payerLabel.append(payer);
    const details = document.createElement('p');
    details.setAttribute('role', 'status');
    const send = document.createElement('button');
    send.type = 'button';
    send.textContent = 'Confirm and send';
    send.disabled = true;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    dialog.append(title, payerLabel, details, send, cancel);
    element.append(dialog);
    let quote;
    let version = 0;
    async function update() {
      const revision = ++version;
      send.disabled = true;
      quote = null;
      details.textContent = 'Checking delivery price…';
      try {
        const accepted = await makeQuote(payer.value || null);
        check();
        if (!dialog.open || revision !== version) return;
        quote = accepted;
        const wallets = [];
        if (quote.funding.trial !== '0') wallets.push(quote.funding.trial + ' trial CC');
        if (quote.funding.regular !== '0') wallets.push(quote.funding.regular + ' regular CC');
        details.textContent = quote.local + ' local · ' + quote.external + ' outside · ' + quote.total + ' CC from ' +
          quote.funding.payerName + (wallets.length ? ' · ' + wallets.join(' and ') : '') + '. ' +
          (quote.external ? 'Each attempt at the paid relay costs 100 CC, including a rejection. ' : '') +
          (quote.funding.available ? '' : 'The funding wallet needs more available CC.');
        send.disabled = !quote.funding.available;
      } catch (error) {
        if (dialog.open && current() && revision === version) details.textContent = error.message;
      }
    }
    payer.addEventListener('change', update);
    const choice = new Promise(resolve => {
      const close = () => dialog.close();
      cancel.addEventListener('click', close);
      host.signal.addEventListener('abort', close, {once:true});
      dialog.addEventListener('close', () => {
        host.signal.removeEventListener('abort', close);
        dialog.remove();
        resolve(dialog.returnValue === 'send' && current() ? quote : null);
      }, {once:true});
      send.addEventListener('click', () => { if (quote && !send.disabled) dialog.close('send'); });
    });
    dialog.showModal();
    void update();
    return choice;
  }

  let drafts;
  const draftStatus = document.createElement('div');
  draftStatus.setAttribute('role', 'status');
  const draftMessage = document.createElement('span');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry save';
  retry.onclick = () => { if (current()) void drafts.flush().catch(() => {}); };
  const download = document.createElement('button');
  download.type = 'button';
  download.textContent = 'Download draft copy';
  download.onclick = () => {
    if (!current() || !drafts) return;
    const url = URL.createObjectURL(drafts.snapshot());
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'MailCraft draft copy.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  draftStatus.append(draftMessage, retry, download);
  function draftNotice(message, recover) {
    if (!current()) return;
    draftMessage.textContent = message;
    draftStatus.hidden = !message;
    retry.hidden = download.hidden = !recover;
  }
  draftNotice('', false);
  const frame = document.createElement('iframe');
  frame.title = 'MailCraft mailbox';
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText = 'display:block;width:100%;flex:1;min-height:0;border:0';
  const ready = (async () => {
    try {
      let initial = await issue();
      const address = initial.address;
      const billing = initial.billing === true;
      const context = await host.storage.accountFileContext();
      const checkDraftOwner = () => {
        check();
        if (!context.valid()) throw Error('The WebOS account changed.');
      };
      drafts = await workspaceDrafts({files:context.files, address, check:checkDraftOwner, notice:draftNotice});
      checkDraftOwner();
      window.addEventListener('beforeunload', event => {
        if (current() && drafts.pending) {
          event.preventDefault();
          event.returnValue = '';
        }
      }, {signal:host.signal});
      const receive = event => {
        if (event.origin !== location.origin || event.source !== frame.contentWindow ||
            event.data !== 'mailcraft-awaiting-account' || !current()) return;
        frame.contentWindow.mailcraftWebosDrafts = drafts.bridge;
        if (billing) {
          frame.contentWindow.mailcraftWebosReview = makeQuote => reviewDelivery(makeQuote,context);
          frame.contentWindow.mailcraftWebosDelivery = deliveryMessage;
        }
        frame.contentWindow.mailcraftWebosTicket = async () => {
          check();
          if (initial) {
            const ticket = initial.ticket;
            initial = null;
            return ticket;
          }
          let refreshed;
          try {
            refreshed = await issue();
          } catch (error) {
            if (current() && error.status === 401) showStatus(signedOut);
            if (current() && error.status === 403) showStatus('This WebOS account no longer has MailCraft access.');
            throw error;
          }
          if (refreshed.address !== address) {
            showStatus('The approved mailbox changed. Close and reopen MailCraft.');
            throw Error('The approved mailbox changed.');
          }
          showStatus('');
          return refreshed.ticket;
        };
        event.source.postMessage({mailcraftAccount: address, mailcraftSession: mailSession, mailcraftBilling: billing}, location.origin);
        window.removeEventListener('message', receive);
      };
      window.addEventListener('message', receive, {signal: host.signal});
      frame.src = new URL('./native/index.html?empty&webgl', import.meta.url).href;
      mailbox.append(status);
      if (initial.inboundBudget === true) {
        outsideMail.addEventListener('click', () => openInboundBudget(context), {signal:host.signal});
        mailbox.append(outsideMail);
      }
      mailbox.append(deliveryStatus, frame, draftStatus);
      element.replaceChildren(mailbox);
    } catch (error) {
      if (current()) {
        let message = 'MailCraft could not open this mailbox. Try opening MailCraft again.';
        if (error.status === 401) message = signedOut;
        if (error.status === 403) message = 'This WebOS account has no approved MailCraft mailbox.';
        showStatus(message);
        mailbox.append(status);
        element.replaceChildren(mailbox);
      }
    }
  })();

  return {
    element, ready,
    async requestClose() {
      if (!drafts) return true;
      // A save key can complete in the native UI on the preceding frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!drafts.pending) return true;
      try { await drafts.flush(); return true; }
      catch {
        return current() && window.confirm('Close MailCraft without saving your latest drafts? Choose Cancel to stay and download a copy.');
      }
    },
    dispose() { frame.remove(); },
    focus() { if (current()) frame.focus(); },
  };
}
