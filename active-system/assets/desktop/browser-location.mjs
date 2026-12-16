// One visible-tab sensor per WebOS session. No storage, messaging, logging or network.
const names = new Map([['weather','Weather'], ['weather-maps','Weather Maps']]);
const disclosure = 'Weather can send rounded coordinates for forecasts. Weather Maps can request map and radar tiles for the area you view. WebOS keeps the latest reading only in memory while this tab is visible. No location is sent to chats.';
const failure = code => ({code, message: code === 1 ? 'Location is off. Choose a place manually or open Location settings.' :
  code === 3 ? 'Location timed out. Select a place or try again.' : 'Location unavailable. Select a place or try again.'});

export function createLocationService({valid, confirm, changed}) {
  const lifetime = new AbortController(), clients = new Set();
  const {signal} = lifetime;
  let permission, watch, latest, prompt, panel, generation = 0;
  let approved = false, off = false, suspended = false;
  const live = () => !signal.aborted && valid();
  const visible = () => live() && !suspended && !document.hidden;
  const labels = () => [...new Set([...clients].map(c => names.get(c.id)))];
  const active = () => watch !== undefined;
  function notify() {
    if (!live()) return;
    changed();
    panel?.refresh();
  }
  function clear() {
    ++generation;
    latest = undefined;
    prompt?.abort();
    prompt = undefined;
    if (active()) {
      const id = watch;
      watch = undefined;
      navigator.geolocation.clearWatch(id);
    }
  }
  function stop(code = 1) {
    clear();
    approved = false;
    off = true;
    for (const client of [...clients]) {
      client.remove();
      client.error(failure(code));
    }
    notify();
  }
  function start() {
    if (!visible() || off || !approved || active()) return;
    if (!navigator.geolocation) return stop(2);
    if (permission?.state === 'denied') return stop();
    const token = ++generation;
    const current = () => token === generation && visible() && !off;
    try {
      watch = navigator.geolocation.watchPosition(position => {
        if (!current()) return;
        const {latitude, longitude, accuracy} = position.coords;
        const {timestamp} = position;
        if (![latitude, longitude, accuracy, timestamp].every(Number.isFinite) ||
            Math.abs(latitude)>90 || Math.abs(longitude)>180 || accuracy<0 ||
            timestamp < Date.now()-60000 || timestamp > Date.now()+5000 ||
            (latest && timestamp < latest.timestamp)) return;
        latest = Object.freeze({latitude, longitude, accuracy, timestamp});
        for (const client of [...clients]) {
          if (current() && clients.has(client)) client.fix(latest);
        }
      }, err => {
        if (current()) stop(err.code === 1 ? 1 : err.code === 3 ? 3 : 2);
      }, {enableHighAccuracy:true, maximumAge:0, timeout:30000});
    } catch { return stop(2); }
    notify();
  }
  async function ask(explicit = false) {
    await ready;
    if (!visible() || active() || prompt || (!explicit && !clients.size)) return;
    if (permission?.state === 'denied' || (off && !explicit)) return stop();
    if (approved && !off) return start();
    const controller = prompt = new AbortController();
    let allow = false;
    try {
      allow = await confirm('Allow this tab to use your most accurate available location for Weather and Weather Maps? '+disclosure, {
        title:'WebOS location', confirmLabel:'Allow location', cancelLabel:'Use manual places',
        signal:controller.signal, requireTrustedClick:true
      });
    } finally {
      if (prompt === controller) {
        prompt = undefined;
        if (allow === true && visible()) {
          approved = true;
          off = false;
          start();
        } else stop();
      }
    }
  }
  function resume() {
    if (!visible() || off) return;
    if (permission?.state === 'granted') {
      approved = true;
      start();
    } else if (clients.size) {
      // Never trigger a native prompt on visibility restoration.
      stop();
    }
  }
  function pause() {
    clear();
    panel?.dialog.close();
    notify();
  }
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume(), {signal});
  window.addEventListener('pagehide', () => { suspended = true; pause(); }, {signal});
  window.addEventListener('pageshow', () => { suspended = false; resume(); }, {signal});
  const ready = (async () => {
    try {
      permission = await navigator.permissions.query({name:'geolocation'});
      if (!live()) return;
      permission.addEventListener('change', () => {
        if (permission.state !== 'granted') stop();
        else resume();
      }, {signal});
    } catch { permission = undefined; }
    if (!live()) return;
    if (permission?.state === 'denied') stop();
    else if (permission?.state === 'granted') resume();
    notify();
  })();
  function consumer(id, lifetimeSignal) {
    if (!names.has(id)) throw Error('Location is unavailable to this app.');
    function subscribe(onFix, onError, options = {}) {
      const end = options.signal ? AbortSignal.any([options.signal,lifetimeSignal]) : lifetimeSignal;
      if (!live() || end.aborted) return () => {};
      const client = {
        id,
        fix(value) { try { onFix(value); } catch { remove(); } },
        error(error) { try { onError?.(error); } catch { /* Isolate consumers. */ } },
        remove
      };
      function remove() {
        if (!clients.delete(client)) return;
        end.removeEventListener('abort',remove);
        if (!clients.size && prompt) {
          prompt.abort();
          prompt = undefined;
        }
        notify();
      }
      clients.add(client);
      end.addEventListener('abort',remove,{once:true});
      notify();
      queueMicrotask(() => {
        if (!clients.has(client) || !live()) return;
        if (!visible() || off) {
          remove();
          client.error(failure(1));
        } else if (latest && Date.now()-latest.timestamp < 60000) client.fix(latest);
        else if (!active()) void ask();
      });
      return remove;
    }
    function requestOnce({signal:abort} = {}) {
      return new Promise((resolve,reject) => {
        const end = AbortSignal.any([lifetimeSignal, signal, ...(abort?[abort]:[])]);
        const cancel = () => reject(new DOMException('Location cancelled.','AbortError'));
        if (!live() || end.aborted) return cancel();
        end.addEventListener('abort',cancel,{once:true});
        const finish = fn => value => {
          remove();
          end.removeEventListener('abort',cancel);
          fn(value);
        };
        const remove = subscribe(finish(resolve),finish(reject),{signal:end});
      });
    }
    return Object.freeze({watch:subscribe,requestOnce});
  }
  function settings() {
    if (!live() || panel) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'codi-confirm-dialog';
    dialog.setAttribute('aria-label','WebOS location');
    const node = (tag,text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      dialog.append(el);
      return el;
    };
    node('h2','Location');
    const status = node('p',''), apps = node('p','');
    status.setAttribute('role','status');
    node('p',disclosure);
    const toggle = node('button',''), close = node('button','Close');
    toggle.style.marginRight = '1rem';
    close.onclick = () => dialog.close();
    toggle.onclick = event => {
      if (!event.isTrusted) return;
      dialog.close();
      if (active() || prompt) stop();
      else void ask(true);
    };
    panel = {dialog, refresh() {
      const denied = permission?.state === 'denied';
      status.textContent = denied ? 'Location is blocked by your browser. Change site permissions to enable it.' :
        active() ? 'Location is on for this tab.' : 'Location is off.';
      apps.textContent = 'Using location: '+(labels().join(', ') || 'No apps');
      toggle.disabled = denied;
      toggle.textContent = active() || prompt ? 'Turn off location' : 'Turn on location';
    }};
    dialog.onclose = () => { dialog.remove(); panel = undefined; };
    panel.refresh();
    document.body.append(dialog);
    dialog.showModal();
  }
  function dispose() {
    lifetime.abort();
    panel?.dialog.remove();
    stop();
  }
  return {consumer,settings,active,dispose};
}
