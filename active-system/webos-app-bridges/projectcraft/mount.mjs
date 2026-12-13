const types = ['.projectcraft', '.xml', '.csv'];
const revisionPattern = /^[a-f0-9]{64}$/;
const fileType = path => types.find(ext => path.toLowerCase().endsWith(ext));
const basename = path => path.split('/').at(-1);
const maxBytes = 128 * 1024 * 1024;

function filename(name) {
  if (!name || name === '.' || name === '..' || /[\\/:\u0000-\u001f]/.test(name)) throw Error('Enter a file name without slashes or a colon.');
  return name;
}

function filesPath(value, folder = false) {
  if (typeof value !== 'string') throw Error('Choose a location in My files.');
  const path = value.replace(/^(?:(?:webos|browser):)?\//, '');
  if (folder && !path) return path;
  path.split('/').forEach(filename);
  if (path === '.app' || path.startsWith('.app/')) throw Error('Choose a folder outside app settings.');
  if (!folder && !fileType(path)) throw Error('Choose a ProjectCraft, XML, or CSV file.');
  return path;
}

export function mount(host) {
  const owner = host.storage.workspaceOwner();
  const session = host.session();
  const lifetime = new AbortController();
  const signal = AbortSignal.any([lifetime.signal, host.signal]);
  const element = document.createElement('section');
  element.className = 'window-content projectcraft-workspace';
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./workspace.css', import.meta.url).href;
  const frame = document.createElement('iframe');
  frame.title = 'ProjectCraft Gantt editor';
  frame.inert = true;
  const guest = session?.public?.kind === 'anonymous';
  const footer = document.createElement('div');
  footer.className = 'projectcraft-bar';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  status.textContent = 'Starting ProjectCraft…';
  const controls = document.createElement('div');
  controls.className = 'projectcraft-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Project files and help');
  function button(label, action) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.addEventListener('click', action, {signal});
    controls.append(item);
    return item;
  }
  const fileButtons = [['Open', 'open'], ['Save', 'save'], ['Save As', 'save-as']].map(([label, action]) => {
    const item = button(label, () => void dispatch(action, item));
    item.disabled = true;
    return item;
  });
  const tips = document.createElement('div');
  tips.className = 'projectcraft-help';
  tips.id = 'projectcraft-help-' + crypto.randomUUID();
  tips.setAttribute('role', 'region');
  tips.setAttribute('aria-label', 'ProjectCraft help');
  tips.hidden = true;
  function showHelp(show) {
    tips.hidden = !show;
    help.setAttribute('aria-expanded', String(show));
  }
  const help = button('Help', () => showHelp(tips.hidden));
  help.setAttribute('aria-controls', tips.id);
  help.setAttribute('aria-expanded', 'false');
  footer.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || tips.hidden) return;
    event.stopPropagation();
    event.preventDefault();
    showHelp(false);
    help.focus();
  }, {signal});
  for (const text of [
    'Choose New Task. Double-tap or double-click its Task Name, replace the text and press Enter.',
    'Use the arrow keys to select a cell. F2 edits it, Escape cancels and Insert adds a task above the row.',
    'Save writes a .projectcraft file. Use Open to reopen it or import XML or CSV. Save As keeps a separate copy.',
    'With the editor focused, use Ctrl+S to save and Ctrl+O to open. On Mac use Command instead of Ctrl.',
    ...(guest ? ['Guest files are temporary. Save your changes before transferring files to an account.'] : []),
  ]) {
    const line = document.createElement('p');
    line.textContent = text;
    tips.append(line);
  }

  const legal = document.createElement('a');
  legal.href = new URL('./legal/NOTICES.txt', import.meta.url).href;
  legal.textContent = 'Source and licenses';
  legal.target = '_blank';
  legal.rel = 'noopener';
  tips.append(legal);
  footer.append(status, controls, tips);
  element.append(style, frame, footer);

  const connected = Promise.withResolvers();
  connected.promise.catch(() => {});
  let context, editor, binding, releaseWriter, pulse;
  let busy = false, transferring = false, interactive = false, failed = false;
  let dirty = false, watch = 0, progress = '', problem = false;
  let message = window.matchMedia('(pointer: coarse)').matches
    ? 'Choose New Task, then double-tap its name.'
    : 'Choose New Task, then double-click its name.';
  const timeout = setTimeout(() => connected.reject(Error('ProjectCraft took too long to start.')), 60000);
  function render() {
    if (signal.aborted) return;
    const changed = dirty && interactive;
    const text = (changed ? 'Unsaved changes. ' : '') + (progress || message);
    if (status.textContent !== text) status.textContent = text;
    status.dataset.state = progress ? 'busy' : problem ? 'error' : changed ? 'dirty' : 'ready';
    for (const item of fileButtons) item.disabled = !interactive || busy || transferring;
    frame.inert = !interactive || transferring;
  }
  function tell(text, error = false) {
    message = text;
    problem = error;
    render();
  }
  function checkEdits() {
    const changed = editor.dirty();
    if (changed === dirty) return;
    dirty = changed;
    if (!problem) {
      message = !dirty ? 'No unsaved changes.' :
        guest ? 'Choose Save for temporary Files.' : 'Choose Save to keep your edits.';
    }
    render();
  }
  function canvasFocus() {
    if (interactive && valid() && !transferring) frame.contentDocument?.querySelector('canvas')?.focus();
  }

  function valid() {
    return !signal.aborted && owner === host.storage.workspaceOwner() && session === host.session() && context?.valid();
  }
  function workspace() {
    if (!valid()) throw new DOMException('This Files workspace ended.', 'AbortError');
    if (transferring) throw Error('Files are being transferred.');
    return context.files;
  }
  function bind(next) {
    workspace();
    if (!binding && !next) return;
    host.desktop.updateAccountFileBinding(host.w, {owner, path: next?.path ?? null, sha256: next?.sha256 ?? null});
    binding = next;
  }
  function confirmDiscard() {
    workspace();
    if (!editor.dirty()) return true;
    return host.ui.confirm('Discard unsaved changes to the ProjectCraft project?', {
      title: 'Unsaved changes', confirmLabel: 'Discard changes', cancelLabel: 'Keep editing', danger: true, signal,
    });
  }
  async function pick(foldersOnly = false) {
    workspace();
    const result = await host.storage.pickWorkspaceFile({extensions: foldersOnly ? [] : types, foldersOnly, signal});
    workspace();
    return result == null ? null : filesPath(result, foldersOnly);
  }
  async function open(path, expected) {
    const {data, sha256} = await workspace().read(path, {signal});
    workspace();
    if (!revisionPattern.test(sha256) || expected && sha256 !== expected) throw Error('Open the current revision from Files.');
    if (data.byteLength > maxBytes) throw Error('Project files must be 128 MiB or smaller.');
    if (!await confirmDiscard()) return;
    workspace();
    editor.open(basename(path), data);
    const project = fileType(path) === '.projectcraft';
    bind(project ? {path, sha256} : null);
    dirty = editor.dirty();
    tell(project ? 'Opened ' + basename(path) + ' from Files.' :
      'Imported ' + basename(path) + '. Choose Save for a ProjectCraft copy.');
  }
  async function destination(wanted, ext) {
    const folder = await pick(true);
    if (folder == null) return null;
    const value = await host.ui.prompt('File name', {
      title: 'Save ProjectCraft file', value: wanted, confirmLabel: 'Save', signal,
    });
    if (value == null) return null;
    let name = filename(value.trim());
    const provided = fileType(name);
    if (provided && provided !== ext) throw Error('Use the ' + ext + ' extension for this file.');
    if (!provided) name += ext;
    return filesPath(folder ? folder + '/' + name : name);
  }
  async function save(asCopy, format) {
    const ext = format === 'mspdi' ? '.xml' : format === 'csv' ? '.csv' : '.projectcraft';
    const current = !asCopy && !format ? binding : null;
    const suggestion = editor.suggested_name().replace(/\.projectcraft$/i, '') + ext;
    const path = current?.path ?? await destination(suggestion, ext);
    if (!path) return;
    workspace();
    const snapshot = format ? editor.export(format) : editor.snapshot();
    const bytes = new TextEncoder().encode(snapshot);
    if (bytes.length > maxBytes) throw Error('Project files must be 128 MiB or smaller.');
    let result;
    try {
      result = await workspace().write(path, bytes, current?.sha256 ?? null, {signal});
    } catch (error) {
      if (error.status !== 409) throw error;
      throw Error(current ? 'This project changed in Files. Use Save As to keep both versions.' :
        'A file already has that name. Choose another name.');
    }
    workspace();
    if (!revisionPattern.test(result.sha256)) throw Error('Files did not confirm the save.');
    if (!format) {
      editor.saved(basename(path), snapshot);
      bind({path, sha256: result.sha256});
    }
    // saved() compares the confirmed snapshot, which may predate newer canvas edits.
    dirty = editor.dirty();
    if (dirty && !format) tell('Choose Save again to keep your newer edits.');
    else tell((format ? 'Exported ' : 'Saved ') + basename(path) + (guest ? ' in temporary Files.' : ' in Files.'));
  }
  async function dispatch(action, trigger) {
    if (!interactive || busy || transferring || !valid()) return;
    busy = true;
    progress = action === 'open' ? 'Opening…' : action.startsWith('export-') ? 'Exporting…' : 'Saving…';
    render();
    try {
      workspace();
      if (action === 'open') {
        const path = await pick();
        if (path != null) await open(path);
      } else if (action === 'save' || action === 'save-as') {
        await save(action === 'save-as');
      } else if (action === 'export-mspdi' || action === 'export-csv') {
        await save(true, action.slice(7));
      }
    } catch (error) {
      if (valid() && error?.name !== 'AbortError') {
        const detail = error instanceof Error ? error.message : String(error);
        const retry = action === 'open' ? 'Choose Open to try again.' :
          action.startsWith('export-') ? 'Try exporting again.' : 'Try Save again or use Save As.';
        tell(detail + (detail.includes('Save As') ? '' : ' ' + retry), true);
      }
    } finally {
      progress = '';
      busy = false;
      if (valid()) {
        checkEdits();
        render();
        if (document.activeElement === document.body) {
          if (trigger) trigger.focus();
          else canvasFocus();
        }
      }
    }
  }

  frame.projectcraftHost = {
    connect(value) {
      if (signal.aborted || failed || editor) { value.destroy(); return; }
      editor = value;
      connected.resolve();
    },
    fail(error) { connected.reject(Error(String(error))); },
  };
  signal.addEventListener('abort', () => {
    connected.reject(signal.reason);
    clearInterval(pulse);
    editor?.destroy();
  }, {once: true});

  const ready = (async () => {
    context = await host.storage.workspaceFileContext();
    if (context.owner !== owner) throw Error('The ProjectCraft editor belongs to another Files workspace.');
    workspace();
    const launch = host.w.launchContext;
    frame.src = new URL('./native/index.html', import.meta.url).href;
    await connected.promise;
    workspace();
    releaseWriter = context.registerFileWriter?.(async () => {
      workspace();
      if (!interactive || busy || editor.dirty()) throw Error('Finish saving the ProjectCraft file before transferring Files.');
      transferring = true;
      progress = 'Transferring files…';
      render();
      return () => {
        transferring = false;
        progress = '';
        if (valid()) render();
      };
    });
    if (launch) {
      if (launch.storage !== 'account' || launch.owner !== owner) throw Error('Open the project from My files.');
      if (!launch.restore && !revisionPattern.test(launch.sha256)) throw Error('Open the current revision from Files.');
      await open(filesPath(launch.path), launch.restore ? undefined : launch.sha256);
    }
    workspace();
    interactive = true;
    render();
    // Checking dirty() requests a native repaint. Sample after user input rather than repainting at idle.
    const edited = () => { watch = 3; };
    for (const event of ['pointerup', 'keydown', 'keyup', 'input', 'paste', 'compositionend', 'drop', 'focusout']) {
      frame.contentDocument?.addEventListener(event, edited, {signal, capture: true});
    }
    pulse = setInterval(() => {
      if (!valid() || busy || transferring) return;
      const action = editor.take_request();
      if (action) void dispatch(action);
      else if (watch > 0) {
        watch--;
        checkEdits();
      }
    }, 100);
  })().finally(() => clearTimeout(timeout));
  ready.catch(error => {
    failed = true;
    interactive = false;
    tell((error?.message || 'ProjectCraft could not start.') +
      (host.w.launchContext ? ' Close this window and reopen the project from Files.' :
        ' Close this window and reopen ProjectCraft.'), true);
  });
  window.addEventListener('beforeunload', event => {
    if (!interactive) return;
    let dirty = false;
    try { dirty = editor?.dirty(); } catch { dirty = true; }
    if (!dirty && !busy) return;
    event.preventDefault();
    event.returnValue = '';
  }, {signal});
  return {
    element,
    ready,
    focus: canvasFocus,
    async requestClose() {
      if (busy || transferring) {
        if (!progress) tell('Finish the file operation before closing ProjectCraft.', true);
        return false;
      }
      if (!interactive || !editor) return true;
      try { return await confirmDiscard(); }
      catch { return host.ui.confirm('Close the unavailable ProjectCraft editor?', {confirmLabel: 'Close', signal}); }
    },
    dispose() {
      lifetime.abort();
      releaseWriter?.();
    },
  };
}
