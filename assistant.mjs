// Account settings only. No chat tickets, inference or document access.
export function mount(host) {
  const session = host.session();
  const owner = host.storage.signedInSubject();
  if (!owner || owner !== host.w.ownerSub) throw Error('Sign in to WebOS to use Assistant.');
  const {make, textButton} = host.ui;
  const element = make('div', 'window-content');
  element.style.cssText = 'display:block;overflow:auto;padding:1rem;overflow-wrap:anywhere';
  const content = make('div');
  content.style.cssText = 'max-width:44rem;margin:auto';
  const defaults = make('div'), editor = make('section'), status = make('p');
  status.setAttribute('role', 'status');
  defaults.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr));gap:.75rem';
  const refresh = textButton('Reload saved settings', load);
  content.append(make('h2', '', 'Assistant'), make('p', '', 'Manage your profile, memories and prompt skills for AI Chat and Open WebUI.'),
    refresh, status, make('h3', '', 'Chat defaults'), defaults,
    make('p', '', 'Conversation settings take priority. With search off, chats can still read attached text directly. Remove attachments to stop sharing them. Earlier messages stay in chat history.'), editor);
  element.append(content);
  let disposed = false, generation = 0;
  function dispose() {
    disposed = true;
    element.replaceChildren();
  }
  host.signal.addEventListener('abort', dispose, {once:true});
  function current() {
    return !disposed && !host.signal.aborted && session === host.session() && owner === host.storage.signedInSubject();
  }
  async function settings(ctx, valid, resource, title) {
    const params = {resource, thread:'default'};
    let options = await ctx.files.request('assistant-options', params);
    const group = make('fieldset');
    group.style.cssText = 'min-width:0;border:1px solid #8888;border-radius:.6rem;padding:.75rem';
    group.append(make('legend', '', title));
    for (const [key, text] of [['preferences','Use profile, memories and skills'], ['search','Search attachments with OpenViking']]) {
      const label = make('label'), box = make('input');
      label.style.cssText = 'display:block;padding:.35rem 0';
      box.type = 'checkbox';
      box.checked = options[key];
      label.append(box, document.createTextNode(' '+text));
      group.append(label);
      box.onchange = async () => {
        if (!valid()) return dispose();
        group.disabled = refresh.disabled = true;
        try {
          options = await ctx.files.request('assistant-set-options', {...params, ...options, [key]:box.checked});
          if (valid()) status.textContent = title+' defaults saved.';
        } catch {
          box.checked = options[key];
          status.textContent = 'Unable to save '+title+' defaults.';
        } finally {
          if (!valid()) dispose();
          group.disabled = false;
          refresh.disabled = !!defaults.querySelector('fieldset:disabled');
        }
      };
    }
    return group;
  }
  async function load() {
    if (!current()) return dispose();
    refresh.disabled = true;
    defaults.inert = editor.inert = true;
    status.textContent = 'Loading settings…';
    try {
      const version = generation + 1;
      const ctx = await host.storage.accountFileContext();
      const valid = () => current() && ctx.valid();
      if (!valid()) return dispose();
      const groups = await Promise.all([settings(ctx, valid, 'ai-chat', 'AI Chat'), settings(ctx, valid, 'open-webui', 'Open WebUI')]);
      if (!valid()) return dispose();
      generation = version;
      defaults.replaceChildren(...groups);
      status.textContent = '';
      await host.assistantEditor(host, ctx, () => version === generation && valid(), 'ai-chat', null, null, editor)();
      if (!valid()) dispose();
    } catch {
      if (current()) status.textContent = 'Could not load settings. Try reloading.';
    } finally {
      defaults.inert = editor.inert = false;
      refresh.disabled = false;
    }
  }
  return {element, ready:load(), dispose};
}
