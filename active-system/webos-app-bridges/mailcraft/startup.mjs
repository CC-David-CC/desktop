import init from './mailcraft.js';

const loading = document.getElementById('mailcraft_loading');
if (parent === window) {
  loading.textContent = 'Open MailCraft from the WebOS Office menu.';
} else {
  const endpoint = new URL('/api/mailcraft/jmap/session', location.origin).href;
  const {account, billing} = await new Promise(resolve => {
    window.addEventListener('message', function receive(event) {
      if (event.origin !== location.origin || event.source !== parent ||
          !/^[a-z][a-z0-9]{2,27}@ksu\.codes$/.test(event.data?.mailcraftAccount ?? '') ||
          event.data?.mailcraftSession !== endpoint ||
          typeof window.mailcraftWebosTicket !== 'function') return;
      window.removeEventListener('message', receive);
      resolve({account:event.data.mailcraftAccount, billing:event.data.mailcraftBilling === true});
    });
    parent.postMessage('mailcraft-awaiting-account', location.origin);
  });
  window.mailcraftJmap = {
    accounts: [{email: account, session: endpoint, name: account, bearer: true}],
    secret(email, session) {
      return email === account && session === endpoint ? window.mailcraftWebosTicket() : null;
    },
  };
  if (billing && typeof window.mailcraftWebosReview === 'function') {
    const nativeFetch = window.fetch.bind(window);
    const base = new URL('/api/mailcraft/jmap', location.origin);
    window.fetch = async (input, options) => {
      const original = new Request(input, options);
      const target = new URL(original.url);
      if (original.method !== 'POST' || target.origin !== base.origin ||
          ![base.pathname, base.pathname + '/'].includes(target.pathname)) {
        return nativeFetch(original);
      }
      const request = await original.clone().json().catch(() => null);
      const submission = request?.methodCalls?.find?.(call => call?.[0] === 'EmailSubmission/set');
      if (!submission) return nativeFetch(original);
      const authorization = original.headers.get('Authorization');
      const headers = new Headers({'Content-Type':'application/json', Authorization:authorization});
      const review = await window.mailcraftWebosReview(async business => {
        const response = await nativeFetch(base.href + '/delivery-quote', {
          method:'POST', headers, body:JSON.stringify({request,business}), signal:original.signal,
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error ?? 'The delivery quote could not be reviewed.');
        return result;
      });
      if (!review) {
        window.mailcraftWebosDelivery('Send cancelled.');
        const keys = Object.keys(submission[1]?.create ?? {});
        return new Response(JSON.stringify({methodResponses:[['EmailSubmission/set',{
          accountId:submission[1]?.accountId,
          notCreated:Object.fromEntries(keys.map(key=>[key,{type:'forbidden',description:'Send cancelled.'}])),
        },submission[2]]]}),{status:200,headers:{'Content-Type':'application/json'}});
      }
      window.mailcraftWebosDelivery('Submitting delivery ' + review.reference + '…');
      const sentHeaders = new Headers(original.headers);
      sentHeaders.set('X-WebOS-Mail-Confirmation', review.confirmation);
      try {
        return await nativeFetch(new Request(original,{headers:sentHeaders}));
      } finally {
        try {
          const receipt = await nativeFetch(base.href + '/delivery/' + review.reference,{headers});
          const result = await receipt.json();
          if (receipt.ok) window.mailcraftWebosDelivery('Delivery ' + review.reference + ' · ' +
            result.charged + ' CC charged · ' + result.held + ' CC reserved · ' + result.released + ' CC released.');
        } catch {}
      }
    };
  }
  try {
    await init();
  } catch {
    loading.textContent = 'MailCraft could not open this mailbox.';
  }
}
