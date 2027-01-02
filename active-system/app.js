'use strict';
window.CODI_PRIVATE_FILES_UI=1;
// Account Files supplies this precondition for stores with stable file revisions.
function accountRevision(resource) {
  if (resource.acceptedRevision == null) return {};
  if (typeof resource.acceptedRevision !== 'string' ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[1-9][0-9]{0,18}$/.test(resource.acceptedRevision)) throw Error('Invalid accepted file revision.');
  return {acceptedRevision:resource.acceptedRevision};
}
const reference = window.CODI_REFERENCE;
const $ = (s, root = document) => root.querySelector(s);
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
function installBrowserZoomGuard(root) {
  const observed = new WeakSet();
  const cancelZoom = event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
    if (['+', '=', '-', 'Add', 'Subtract'].includes(event.key) || ['NumpadAdd', 'NumpadSubtract'].includes(event.code)) {
      event.preventDefault();
    }
  };
  function observeFrame(frame) {
    observeDocument(frame.contentDocument);
  }
  function observeDocument(doc) {
    if (!doc || observed.has(doc)) return;
    observed.add(doc);
    // Cancel the browser action while continuing to deliver the key to the app.
    doc.addEventListener('keydown', cancelZoom, true);
    doc.addEventListener('load', event => {
      if (event.target.localName === 'iframe') observeFrame(event.target);
    }, true);
    for (const frame of doc.querySelectorAll('iframe')) observeFrame(frame);
  }
  observeDocument(root);
}
installBrowserZoomGuard(document);
const shipped = {
  panelHeight: reference.panelHeight, iconSize: reference.iconSize, panelFontSize: 13.3333,
  workspaceWidth: reference.workspaceWidth, workspaceCount: reference.workspaceCount,
  menuRowHeight: reference.menuRowHeight, menuFontSize: reference.menuFontSize,
  titleHeight: 30, controlWidth: 36,
  titleFontSize: 12, titleIconSize:18, controlGlyphSize:18,
  workspaceLabels: false, volumeButton: false, panelLabelsBold:false
};
let settings = {...shipped};
// Accounts owns retained sign-in; Desktop keeps only its public projection.
let resolution = [innerWidth,innerHeight], hitboxes = false;
const surfaces = new Map();
const models = new Map();
let currentSession = null;
let locationService, locationReady;
function updateLocationControl(control){
  const active=locationService?.active()===true;
  control.hidden=!locationService||(control.dataset.locationControl==='phone'&&!active);
  control.style.display=control.hidden?"none":"";
  control.textContent=active?'Location on':'Location';
  control.title=active?'Location is on. Review apps or turn off.':'Location settings';
  control.setAttribute('aria-label',control.title);
  control.style.backgroundColor=active?'#115e59':'';
  control.style.color=active?'white':'';
}
function locationControl(phone=false){
  const control=button('Location settings',event=>{
    if(event.isTrusted)locationService?.settings();
  });
  control.dataset.locationControl=phone?'phone':'panel';
  control.style.cssText='font:600 10px/1.2 sans-serif;white-space:normal;max-width:4rem;flex:none;padding:3px';
  control.setAttribute('aria-haspopup','dialog');
  updateLocationControl(control);
  return control;
}
function locationSession(session){
  locationService?.dispose();
  locationService=undefined;
  const changed=()=>document.querySelectorAll('[data-location-control]').forEach(updateLocationControl);
  changed();
  if(!session)return;
  locationReady=import('./assets/desktop/browser-location.mjs').then(({createLocationService})=>{
    const valid=()=>session===currentSession;
    if(!valid())return;
    locationService=createLocationService({valid,confirm:confirmDesktop,changed});
    changed();
    return locationService;
  }).catch(()=>undefined);
}
let identityConfig = null;
let accountServices = null;
let panelPins = null;
let defaultPanelPins = ['files'];
let desktopAgentOperations = null;
const sessionAccounts=new WeakMap();
const viewerProfile=window.CODI_VIEWER_PROFILE;
const cardboardDesktop=viewerProfile.edition==='cardboard';
// VectorCraft's current browser build requires a WebGL 2 surface. The
// workshop and its export paths work independently, including on CPUs.
function canStartVectorCraft(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  let gl;
  try{
    gl=canvas.getContext('webgl2');
    return !!gl&&!gl.isContextLost();
  }catch{return false;}
  finally{try{gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}}
}
function vectorCraftNotice(desktop){
  const session=currentSession;
  const dialog=make('dialog','codi-confirm-dialog');
  const title=make('h2','','VectorCraft needs WebGL 2');
  const message=make('p','','This browser cannot open the vector editor. You can still design in Cardboard Studio and export the PDF, AI or ZIP. Open Files to download a saved copy for another computer.');
  title.id='cardboard-vector-title';
  message.id='cardboard-vector-help';
  dialog.setAttribute('aria-labelledby',title.id);
  dialog.setAttribute('aria-describedby',message.id);
  const controls=make('div','codi-confirm-actions');
  const finish=files=>{
    dialog.close();
    dialog.remove();
    if(currentSession!==session)return;
    if(files)desktop.launch('files');
    else launchCardboardDesktop(session);
  };
  controls.append(textButton('Back to Cardboard',()=>finish(false)),textButton('Open Files',()=>finish(true)));
  dialog.append(title,message,controls);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
  controls.firstElementChild.focus();
}
function launchCardboardDesktop(session){
  if(!cardboardDesktop||session!==currentSession)return;
  const desktop=surfaces.get('Desktop');
  if(!desktop)return;
  const owner=signedInSubject();
  if(!owner){
    const button=desktop.root.querySelector('button.account');
    if(button && identityConfig?.accounts?.actions?.includes('signin'))desktop.showAccountForm('signin',button);
    return;
  }
  const win=desktop.windows.find(w=>w.app==='cardboard-studio'&&w.ownerSub===owner);
  if(win){win.rolled=false;desktop.activateWindow(win);return;}
  const created=desktop.launch('cardboard-studio');
  if(created&&!desktop.mobile&&!created.restore){desktop.toggleMaximize(created);desktop.render();}
}
let pendingWebUI = new URL(location.href).searchParams.get('open')==='open-webui';
function clearLinkedWebUI(){
  pendingWebUI=false;
  const link=new URL(location.href);
  if(link.searchParams.get('open')!=='open-webui')return;
  link.searchParams.delete('open');
  history.replaceState(history.state,'',link);
}
function launchLinkedWebUI(){
  if(!pendingWebUI || !enabledApp('open-webui'))return;
  const desktop=surfaces.get('Desktop');
  if(!desktop)return;
  if(!signedInSubject()){
    const button=desktop.root.querySelector('button.account');
    if(!button)return;
    desktop.showAccountForm('signin',button);
    const heading=desktop.root.querySelector('.account-popup h3');
    if(heading)heading.textContent='Sign in to use Open WebUI';
    return;
  }
  clearLinkedWebUI();
  const win=desktop.windows.find(w=>w.app==='open-webui' && w.ownerSub===signedInSubject());
  if(win)desktop.activateWindow(win);
  else desktop.launch('open-webui');
}
const previewApps=new Set(viewerProfile.accountCanaries||[]);
const previewSessions=new WeakMap();
const previewEnabled=id=>!previewApps.has(id)||!!previewSessions.get(currentSession)?.apps.has(id);
const enabledApp=(id,includePreviews=false)=>viewerProfile.apps.includes(id)&&(includePreviews||previewEnabled(id));

if (typeof BroadcastChannel !== 'undefined') {
  const wordcraftSaves = new BroadcastChannel('webos-wordcraft-saves');
  wordcraftSaves.onmessage = async ({data}) => {
    if (!data || !signedInSubject() || data.owner !== signedInSubject() ||
        typeof data.path !== 'string' || !/^[a-f0-9]{64}$/.test(data.sha256)) return;
    for (const desktop of surfaces.values()) {
      for (const w of desktop.windows) {
        const binding = w.launchContext;
        if (w.app !== 'wordcraft' || binding?.owner !== data.owner || binding.path !== data.path ||
            binding.sha256 === data.sha256) continue;
        const win = desktop.root.querySelector('[data-window="' + w.id + '"]');
        const view = win?.appView;
        if (!view?.lifecycle) continue;
        let lease;
        try {
          const context = await serverFileContext();
          const version = await context.files.request('version', {path: data.path});
          if (!context.valid() || version.sha256 !== data.sha256 || w.launchContext !== binding) continue;
          lease = await view.lifecycle.quiesce();
          if (!context.valid() || w.launchContext !== binding || win.appView !== view) continue;
          if (view.lifecycle.snapshot().dirty) {
            feedback('AI Chat saved a newer revision of ' + data.path + '. Your unsaved WordCraft edits are still open.');
            continue;
          }
          await view.lifecycle.commitClose();
          if (!context.valid() || w.launchContext !== binding || win.appView !== view) continue;
          desktop.updateAccountFileBinding(w, {owner:data.owner, path:data.path, sha256:version.sha256});
          disposePublicAppView(win, 'Reload saved WordCraft revision');
          win.remove();
          desktop.render();
        } catch {
          if (w.launchContext === binding) feedback('AI Chat saved ' + data.path + '. Reopen it from Files to see the new revision.');
        } finally {
          lease?.release();
        }
      }
    }
  };
}

async function refreshPreviewApps(){
  const session=currentSession;
  if(!previewApps.size||!signedInSubject())return;
  let state=previewSessions.get(session);
  if(!state){state={apps:new Set(),pending:null};previewSessions.set(session,state);}
  if(state.pending)return state.pending;
  state.pending=(async()=>{
    let apps=[];
    try{
      const context=await serverFileContext();
      const result=await context.files.request('list',{resource:'app-previews'});
      if(context.valid()&&Array.isArray(result.apps))apps=result.apps.filter(id=>previewApps.has(id));
    }catch{}
    if(currentSession!==session)return;
    const changed=apps.length!==state.apps.size||apps.some(id=>!state.apps.has(id));
    state.apps=new Set(apps);
    if(changed)for(const surface of surfaces.values()){surface.closePopups();surface.render();}
  })().finally(()=>{state.pending=null;});
  return state.pending;
}

async function previewMountPath(id){
  const context=await serverFileContext();
  const {ticket}=await context.files.request('open',{resource:'app-previews',app:id});
  if(!context.valid()||typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket))throw Error('Application preview unavailable.');
  const response=await fetch('/api/app-previews/activate',{method:'POST',credentials:'same-origin',redirect:'error',
    cache:'no-store',headers:{Authorization:'WebOS-Preview '+ticket}});
  if(!response.ok||!context.valid())throw Error('Application preview unavailable.');
  const {prefix}=await response.json();
  if(!context.valid()||typeof prefix!=='string'||!/^\/app-previews\/[0-9a-f]{32}\/$/.test(prefix))throw Error('Invalid application preview path.');
  return prefix;
}
const layerAccountApps=['photocraft','vectorcraft','figcraft','anicraft','lightcraft','designcraft','soundcraft','filmcraft','effectcraft','cadcraft','texturecraft','materialcraft','sketchcraft','solidcraft','pcbcraft','fieldcraft'];
const learningGames = Object.freeze({
  'math-path': 'Math Path',
  'fraction-farm': 'Fraction Farm',
  'word-weaver': 'Word Weaver',
  'rule-detective': 'Rule Detective',
  'market-math': 'Market Math',
  'pocket-conquest': 'Pocket Conquest',
  'tile-islands': 'Tile Islands'
});
const drakonApps = Object.freeze({'drakon-python':'DRAKON Python','drakon-javascript':'DRAKON JavaScript','drakon-bash':'DRAKON Bash'});
const integratedEditors = [
  ['motion-studio','Motion Studio','Animation & Video','image-editor'],
  ['cardboard-studio','Cardboard Studio','CAD','replicad'],
  ['bimcraft','WebOS Building Modeler','CAD','replicad'],
  ['accounting','Accounting','Finance & Sales','document-editor'],
  ['expenses','Expenses','Finance & Sales','document-editor'],
  ['invoicing','Invoicing','Finance & Sales','document-editor'],
  ['contracts','Contracts','Client Services','document-editor'],
  ['help-desk','Help Desk','Client Services','document-editor'],
  ['crm','CRM','Client Services','document-editor'],
  ['inventory','Inventory','Assets & Inventory','document-editor'],
  ['time-tracking','Time Tracking','People & Projects','document-editor'],
  ['point-of-sale','Point of Sale','Finance & Sales','document-editor'],
  ['cap-table','Cap Table','Finance & Sales','document-editor'],
  ['field-service','Field Service','Management','document-editor'],
  ['legal-case-management','Legal Case Management','Client Services','document-editor'],
  ['childcare','Childcare','Client Services','document-editor'],
  ['property-management','Property Management','Management','document-editor'],
  ['asset-register','Asset Register','Assets & Inventory','document-editor'],
  ['fleet','Fleet','Assets & Inventory','document-editor'],
  ['shifts','Shifts','People & Projects','document-editor'],
  ['hiring','Hiring','People & Projects','document-editor'],
  ['workspace-wiki','Workspace Wiki','Records & Reporting','document-editor'],
  ['surveys','Surveys','Records & Reporting','document-editor'],
  ['records','Records','Records & Reporting','spreadsheet'],
  ['sewing-pattern-drafter','Sewing Pattern Drafter','Crafts','cloth-pattern'],
  ['prosecraft','ProseCraft','Office','document-editor'],
  ['chiralcraft','ChiralCraft','CAD','replicad'],
  ['fashioncraft','FashionCraft','Crafts','cloth-pattern'],
  ['fontcraft','FontCraft','Graphics','text'],
  ['diacraft','DiaCraft','Diagramming','image-editor'],
];
const integratedEditorNames = Object.fromEntries(integratedEditors.map(([id,name])=>[id,name]));
const editorMenu = category => integratedEditors.filter(([id,,group])=>group===category && enabledApp(id,true))
  .map(([,name,,icon])=>({name,icon}));
const byMenuName=(a,b)=>a.name.localeCompare(b.name,'en');
function managementSection(name,icon,otherApps=[]) {
  const children=[...editorMenu(name),...otherApps];
  children.sort(byMenuName);
  return {name,icon,children};
}
const threeDApps=Object.freeze({
  'scene-viewer':'Scene Viewer',
  'splat-studio':'Splat Studio',
  'robot-workbench':'Robot Workbench',
});
const accountDocumentNames=Object.freeze({...threeDApps,lovecraft:'LoveCraft',freedawm:'FreeDAWm','metriccraft':'MetricCraft','projectcraft':'ProjectCraft','riscv-rust':'RISC-V Machine Lab','esp32sim':'ESP32 Firmware Lab','softfpga':'Virtual FPGA Board','circuit-lab':'Circuit Lab','opencadstudio':'OpenCADStudio','picasso-suite':'Picasso Suite','align':'Align','earthcraft':'EarthCraft','textcraft':'TextCraft','suhina':'Suhina','retake':'Retake','pro-wave':'Pro Wave','oxiguitar':'OxiGuitar','guitarcraft':'GuitarCraft','mixstudio':'MixStudio','lemon-studio':'Lemon Studio','honeydew':'Honeydew','procraft':'ProCraft','pixelcraft':'PixelCraft','chromaforge':'LightCraft Classic','firecraft':'FireCraft','oxybrush':'OxyBrush','humanmotioncraft':'HumanMotionCraft','hdl-workbench':'HDL Workbench',tracedraw:'TraceDraw',scriobh:'Scríobh',mathcraft2:'MathCraft2',subcraft:'SubCraft',transit:'Transit',paintcraft:'PaintCraft','paint-rs':'Paint.RS',cuepool:'CuePool',matcraft:'MatCraft',...integratedEditorNames,clothcraft:'ClothCraft',notecraft:'NoteCraft','i-success':'I-SUCCESS',narrator:'Narrator',...drakonApps,...learningGames,mathcraft:'MathCraft',text:'Text Editor',wordcraft:'WordCraft',pdfcraft:'PdfCraft',gridcraft:'GridCraft',deckcraft:'DeckCraft',photocraft:'PhotoCraft',vectorcraft:'VectorCraft',figcraft:'FigCraft',anicraft:'AniCraft',lightcraft:'LightCraft',designcraft:'DesignCraft',soundcraft:'SoundCraft',filmcraft:'FilmCraft',effectcraft:'EffectCraft',cadcraft:'CADCraft',texturecraft:'TextureCraft',materialcraft:'MaterialCraft',sketchcraft:'SketchCraft',solidcraft:'SolidCraft',pcbcraft:'PCBCraft',fieldcraft:'FieldCraft'});
async function renewAccountSession(session){const client=sessionAccounts.get(session);if(!client)throw Error('Account session unavailable.');await client.renew();}
async function logoutAccountSession(session){const client=sessionAccounts.get(session);if(client)await client.logout();}
let identityTimer = null;
let renewingIdentity = false;
let accountTransition = false;
let guestState = viewerProfile.guest ? 'idle' : 'disabled';
let guestMessage = viewerProfile.guest ? 'Open Terminal to start Linux.' : 'Linux is not enabled.';
const serialOutput = [];
let serialPending = '';
let serialFrame = 0;
let v86Instance = null;
let guestNetworkAdapter = null;
let guestAccountDevice = null;
let guestAccountSyncTimer = null;
let desktopLifecycle = null;
let deviceCacheModule = import('./assets/desktop/device-cache.mjs');
deviceCacheModule.then(module=>viewerProfile.offlineCache?module.registerDeviceCache():null).catch(error=>console.warn('Device app cache unavailable:',error.message));
let feedbackTimer = null;
let onScreenKeyboardEnabled = false;
let voiceControl = null;
const originalInputModes = new WeakMap();
function applyScreenKeyboardPolicy(root=document){
  const fields=[...(root.matches?.('input,textarea,[contenteditable]')?[root]:[]),...root.querySelectorAll('input,textarea,[contenteditable]')];
  for(const field of fields){
    if(field.matches('input')&&!['text','search','url','tel','email','number','password'].includes(field.type))continue;
    if(field.hasAttribute('contenteditable')&&!field.isContentEditable)continue;
    if(!originalInputModes.has(field))originalInputModes.set(field,field.getAttribute('inputmode'));
    const mode=onScreenKeyboardEnabled?originalInputModes.get(field):'none';
    if(mode===null)field.removeAttribute('inputmode');else field.setAttribute('inputmode',mode);
  }
}
function setScreenKeyboardEnabled(enabled){
  onScreenKeyboardEnabled=!!enabled;applyScreenKeyboardPolicy();
  document.documentElement.dataset.keyboardMode=enabled?'typing':'voice';
  if(!enabled&&document.activeElement?.matches('input,textarea,[contenteditable]'))document.activeElement.blur();
  document.dispatchEvent(new Event('codi-keyboard-mode'));
}


function sessionName() { return currentSession?.public.kind==='registered'?currentSession.displayName:'Anon'; }
const browserSourcePages=new Set();
function closeBrowserSourcePages(){for(const page of browserSourcePages)page.stop();browserSourcePages.clear();}
function showBrowserSources(){
  const session=currentSession;
  if(session?.public.kind!=='registered'||!identityConfig?.browserRelay){feedback('Sign in to view Browser licenses and source.');return;}
  const popup=window.open('about:blank','_blank');
  if(!popup){feedback('Allow pop-ups to open Browser licenses and source.');return;}
  popup.opener=null;popup.document.title='Browser licenses and source';popup.document.body.textContent='Opening licenses and source…';
  const sessionValid=()=>currentSession===session;
  const valid=()=>sessionValid()&&!popup.closed;
  (async()=>{try{
    const [{startBrowserSourcePage},{openBrowserRelay}]=await Promise.all([import('./assets/desktop/browser-source-launcher.mjs'),import('./assets/desktop/browser-relay-client.mjs')]);
    if(!valid()){popup.close();return;}
    let page;page=startBrowserSourcePage({popup,origin:location.origin,valid,notify:feedback,onStop:()=>browserSourcePages.delete(page),connect:options=>openBrowserRelay(identityConfig,session,{...options,valid:sessionValid})});
    browserSourcePages.add(page);await page.ready;if(!valid()){page.stop();browserSourcePages.delete(page);}
  }catch(error){popup.close();feedback('Could not open licenses and source: '+error.message);}})();
}
function compactDate(now){const two=n=>String(n).padStart(2,'0');return two(now.getMonth()+1)+'/'+two(now.getDate())+'/'+two(now.getFullYear()%100);}
function refreshDesktopClocks(){
  const now=new Date(),date=compactDate(now),time=now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  for(const clock of document.querySelectorAll('.panel .clock'))clock.textContent=date;
  for(const popup of document.querySelectorAll('.status-popup[data-status-type="clock"]')){
    const dateLine=popup.querySelector('.clock-date'),timeLine=popup.querySelector('.clock-time');
    if(dateLine)dateLine.textContent=now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
    if(timeLine)timeLine.textContent=time;
  }
}
let desktopClockTimer;
function scheduleDesktopClock(){clearTimeout(desktopClockTimer);refreshDesktopClocks();desktopClockTimer=setTimeout(scheduleDesktopClock,1000-Date.now()%1000+25);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleDesktopClock();});
window.addEventListener('focus',scheduleDesktopClock);
scheduleDesktopClock();
const accountAppCatalogs=new Map();
const accountAppTemplates=[
  {slot:'canvas',name:'Blank canvas',icon:'prototype-canvas',heading:'YOUR APP HERE',description:'A blank space for your next idea.'},
  {slot:'notes',name:'My notes',icon:'prototype-notes',heading:'My notes',description:'A simple starting point for a writing app.'},
  {slot:'dashboard',name:'My dashboard',icon:'prototype-dashboard',heading:'My dashboard',description:'A few empty cards, ready for your own tools.'}
];
function signedInSubject(){
  const s=currentSession;
  if(!s||sessionAccounts.get(s)?.inspect().phase!=='authenticated')return null;
  return s?.public.kind==='registered'&&['official','test-server'].includes(s.trust?.level)&&s.trust.claims?.sub===s.public.sub&&s.trust.claims.exp>Date.now()/1000?s.public.sub:null;
}
function accountApplications(){
  const subject=signedInSubject();if(!subject||!enabledApp('personal-template'))return [];
  if(!accountAppCatalogs.has(subject))accountAppCatalogs.set(subject,new Map(accountAppTemplates.map(template=>{
    const id='user-app:'+subject.slice(5)+':'+template.slot;
    return [id,{...template,id,ownerSub:subject,ownerName:currentSession.public.name}];
  })));
  return [...accountAppCatalogs.get(subject).values()];
}
const isAccountApp=app=>typeof app==='string'&&app.startsWith('user-app:');
const accountApp=app=>accountApplications().find(entry=>entry.id===app);
const availableApplication=app=>!isAccountApp(app)||!!accountApp(app);
const accountWindow=w=>(!w.ownerSub||w.ownerSub===workspaceOwner())&&(!isAccountApp(w.app)||!!accountApp(w.app));
function feedback(text, dismissOnMenu = false) {
  clearTimeout(feedbackTimer);const status=$('#feedback');status.textContent=text;
  status.toggleAttribute('data-dismiss-on-menu',dismissOnMenu===true);
  if(text)feedbackTimer=setTimeout(()=>{status.textContent='';feedbackTimer=null;},4000);
}
function icon(key, direct = false) {
  if(isAccountApp(key))key='prototype-'+key.split(':').at(-1);
  const drawings={
    applications:'<path d="M5 4h4l3 5 3-5h4l-5 8 5 8h-4l-3-5-3 5H5l5-8z" fill="#397fbb" stroke="#28639a"/>',
    'end-session':'<path d="M5 4h4l3 5 3-5h4l-5 8 5 8h-4l-3-5-3 5H5l5-8z" fill="#397fbb" stroke="#28639a"/>',
    microphone:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',
    keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M7 15h10"/>',
    browser:'<circle cx="12" cy="12" r="9" fill="#d9edf8"/><path d="M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18"/>',
    'prototype-canvas':'<rect x="3" y="3" width="18" height="18" rx="3" fill="#d5eeec"/><path d="M7 12h10M12 7v10"/>',
    'prototype-notes':'<path fill="#fff0ce" d="M5 2h13l3 4v16H5z"/><path d="M9 7h7M9 11h8M9 15h6M9 19h5"/>',
    'prototype-dashboard':'<rect x="2" y="3" width="20" height="18" rx="2" fill="#e8ddf5"/><path d="M2 8h20M10 8v13M10 14h12"/>',
    'kiri-moto':'<path d="M5 6h14v12H5zM7 3h10M8 18v3m8-3v3"/><path d="M9 11h6M12 8v6"/>',
    'mesh-tool':'<path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10"/>',
    'notebook':'<path d="M5 3h14v18H5zM8 7h8M8 11h8M8 15h5"/>',
    'diagrams-net':'<path d="M3 4h6v5H3zM15 15h6v5h-6zM6 9v4h12v2"/>',
    'replicad':'<path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10"/>',
    'jsketcher':'<path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10"/>',
    'excalidraw':'<path d="M4 17 16 5l3 3L7 20H4z"/>',
    'svg-editor':'<path d="M4 4h16v16H4zM7 16l5-9 5 9z"/>',
    'gcode-preview':'<path d="M4 4h16v16H4zM7 15l3-5 3 3 3-6"/>',
    spreadsheet:'<rect x="3" y="3" width="18" height="18" rx="2" fill="#dcf1e5"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    'pdf-viewer':'<path fill="#fce2e2" d="M5 2h10l5 5v15H5z"/><path d="M15 2v6h5M8 12h8M8 16h8M8 20h5"/>',
    mailcraft:'<rect x="2" y="5" width="20" height="14" rx="2" fill="#d4e8fb"/><path d="m3 6 9 7 9-7"/>',
    'ledger':'<rect x="4" y="2" width="16" height="20" rx="2" fill="#dceafa"/><path d="M8 7h8M8 12h8m-8 5h5"/>',
    'account-management':'<rect x="2" y="4" width="20" height="16" rx="2" fill="#e5e1f7"/><circle cx="8" cy="10" r="2"/><path d="M4.5 16c1-4 6-4 7 0M14 9h5m-5 4h5m-5 4h3"/>',
    'webos-chat':'<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" fill="#d7f0e5"/><path d="M7 9h10M7 12h7"/>',
    'town-clerk':'<path d="M2 8l10-6 10 6zm2 1v10h16V9M2 21h20M8 10v7m4-7v7m4-7v7" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    turnover:'<rect x="4" y="4" width="16" height="17" rx="2" fill="#dbefe8"/><path d="M9 4V2h6v2M7 12l3 3 6-6"/>',
    'remote-desktop':'<rect x="2" y="3" width="20" height="14" rx="2" fill="#d9edf8"/><path d="M8 21h8m-4-4v4m-5-9h10m-3-3 3 3-3 3"/>',
    'data-explorer':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#dcf1e5"/><path d="M7 17v-4m5 4V7m5 10v-7"/>',
    'document-editor':'<path fill="#e3f0fc" d="M5 2h10l5 5v15H5z"/><path d="M15 2v6h5M8 11h9M8 15h9M8 19h6"/>',
    'image-editor':'<rect x="3" y="4" width="18" height="16" rx="2" fill="#e3f0fc"/><circle cx="8" cy="9" r="2"/><path d="M5 18l5-5 3 3 2-2 4 4"/>',
    'paint-palette':'<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4c-1-1 0-2 1-2h3c4-5-1-12-7-12Z" fill="#f4d7b3"/><path d="M7 12h.1M9 8h.1m5-1h.1m4 4h.1" stroke="#805337" stroke-width="2.5"/>',
    'pixel-sprite':'<path d="M6 4h12v3h3v10h-3v3h-4v-3h-4v3H6v-3H3V7h3Z" fill="#b9e5d1"/><path d="M8 9v3m8-3v3" stroke-width="2"/>',
    'photo-filmstrip':'<rect x="2" y="5" width="20" height="14" rx="1" fill="#f3d89c"/><path d="M6 5v14m12-14v14M2 10h4m-4 4h4m12-4h4m-4 4h4M8 15l3-5 3 3 2-2"/>',
    flame:'<path d="M12 2c1 5-4 6-3 10-2-1-3-3-3-4-3 4-4 8-1 11a9 9 0 0 0 13 0c4-4 2-8 0-11-1 3-2 3-3 4 1-4 0-7-3-10Z" fill="#efa86c"/><path d="M12 13c-3 3-4 5-2 7a4 4 0 0 0 5-1c1-2-1-4-3-6Z" fill="#ffe4a9"/>',
    'sculpt-tool':'<circle cx="9" cy="14" r="7" fill="#c7bbd9"/><path d="M4 17c4 2 9 0 10-4M12 12l5-8 3 2-5 8Z" fill="#e5e0ed"/>',
    'motion-rig':'<circle cx="12" cy="4" r="2.7" fill="#9bc0e7"/><path d="M12 7v7m-7-4 7 1 7-3m-7 6-5 7m5-7 6 6" stroke="#426581" stroke-width="2.2"/><circle cx="12" cy="11" r="1.5" fill="#9bc0e7"/>',
    'trace-curve':'<path d="M3 17c4-1 4-9 9-9s5 6 9 4" stroke="#9883ae" stroke-width="2.4"/><path d="M3 21c5-1 5-8 9-8s5 5 9 3" stroke-dasharray="2 2"/><circle cx="12" cy="8" r="2" fill="#e2d4f1"/>',
    'surface-paint':'<path d="m12 2 9 5v10l-9 5-9-5V7Z" fill="#cfedf1"/><path d="m3 7 9 5 9-5m-9 5v10"/><path d="m4 9 7 4v6l-7-4Z" fill="#59adb9" stroke="none"/>',
    'paint-brush':'<path d="m10 14 7-10a2 2 0 1 1 3 3l-8 9Z" fill="#f2ccce"/><path d="M11 14c-3-3-6 0-6 3 0 1-1 2-2 3 4 1 8 0 9-3 0-1 0-2-1-3Z" fill="#d07c93"/>',
    'raster-layers':'<path d="m3 15 9 6 9-6m-18-4 9 6 9-6" stroke="#496384" stroke-width="1.9"/><path d="m3 7 9-5 9 5-9 6Z" fill="#b9c9ee"/>',
    'cloth-pattern':'<path d="m8 3-5 3-2 5 5 2 1-2v10h10V11l1 2 5-2-2-5-5-3c-1 4-7 4-8 0Z" fill="#b6ded4"/><path d="M10 12v6m4-6v6" stroke-dasharray="1 2"/>',
    'photo-camera':'<path d="M2 7h5l2-3h6l2 3h5v13H2Z" fill="#d8cbe8"/><circle cx="12" cy="13" r="4" fill="#f2ecf7"/><path d="M18 10h2"/>',
    'bezier-nodes':'<path d="M4 18c0-10 16 0 16-12M4 18h6M14 6h6" stroke="#327887" stroke-width="1.8"/><rect x="2" y="16" width="4" height="4" fill="#a9d9d9"/><rect x="18" y="4" width="4" height="4" fill="#a9d9d9"/><circle cx="10" cy="18" r="1.3" fill="#327887"/><circle cx="14" cy="6" r="1.3" fill="#327887"/>',
    'design-components':'<rect x="3" y="3" width="8" height="8" rx="1" fill="#f4b9a0"/><circle cx="17" cy="7" r="4" fill="#d9caef"/><path d="m3 20 4-7 4 7Z" fill="#b8dcce"/><rect x="13" y="13" width="8" height="7" rx="1" fill="#c5d8f1"/>',
    'photo-aperture':'<circle cx="12" cy="12" r="9" fill="#dee7f3"/><path d="m12 7 4 2v5l-4 3-4-3V9Zm0 0-4-3m8 5 4-1m-4 6 4 2m-8 1 1 4m-5-7-4 2m4-7-5 1" fill="#a7bed9"/>',
    text:'<path fill="#fff" d="M5 2h10l5 5v15H5z"/><path d="M15 2v6h5M8 11h9M8 15h9M8 19h6"/>',
    'falling-blocks':'<rect x="3" y="3" width="8" height="8" rx="1" fill="#69c9d0"/><rect x="12" y="3" width="8" height="8" rx="1" fill="#edc76a"/><rect x="12" y="12" width="8" height="8" rx="1" fill="#a693e8"/>',
    'owl-companion':'<circle cx="8" cy="10" r="5" fill="#d6b46a"/><circle cx="16" cy="10" r="5" fill="#d6b46a"/><path d="M4 7 8 3l1 5m11-1-4-4-1 5M7 18h10l-5 4z" fill="#8a6538"/><circle cx="8" cy="10" r="1.5" fill="#172238"/><circle cx="16" cy="10" r="1.5" fill="#172238"/>',
    microduck:'<circle cx="12" cy="11" r="8" fill="#f5d65c"/><circle cx="15" cy="9" r="1.4" fill="#303743"/><path d="M19 12h4l-4 3z" fill="#e7934e"/>',
    'physics-playground':'<circle cx="8" cy="8" r="4" fill="#74b8e5"/><rect x="13" y="12" width="8" height="8" rx="1" fill="#e7a764"/><path d="M2 21h20" stroke="#65758b"/>',
    'snake-garden':'<path d="M5 5h3v3H5zm0 3h3v3H5zm3 3h3v3H8zm3 0h3v3h-3zm3 3h3v3h-3z" fill="#6cab65"/><circle cx="18" cy="19" r="1" fill="#172238"/><path d="M3 20h18" stroke="#8f6b42"/>',
    'clockwork-room':'<circle cx="12" cy="12" r="8" fill="#d6b36a" stroke="#604a2a"/><circle cx="12" cy="12" r="2" fill="#604a2a"/><path d="M12 6v6l4 2M8 8l1.5 1.5" stroke="#604a2a"/>',
    'chess-study':'<rect x="4" y="4" width="16" height="16" rx="1" fill="#efe6d2"/><path d="M4 12h16M12 4v16" stroke="#6b5541"/><path d="M6 6h4v4H6zm8 8h4v4h-4z" fill="#6b5541"/>',
    solitaire:'<rect x="2" y="4" width="10" height="15" rx="1" fill="#f5f0e5" stroke="#59606a"/><rect x="8" y="7" width="10" height="15" rx="1" fill="#e8edf5" stroke="#59606a"/><path d="M17 10c-2 0-3 1.5-3 3 0 2.5 3 4 3 4s3-1.5 3-4c0-1.5-1-3-3-3z" fill="#b94e5c"/>',
    'sky-courier':'<path d="M3 15h12l4-8 2 10-6-1-5 4z" fill="#73b9e4" stroke="#4f6375"/><path d="M13 8 9 3 8 10" fill="#efc262"/><circle cx="16" cy="11" r="1" fill="#172238"/>',
    'marble-works':'<path d="M3 18c3-8 7-10 10-3s5 3 8-2" fill="none" stroke="#7b6750" stroke-width="3"/><circle cx="8" cy="12" r="3" fill="#7bb8eb"/><path d="M14 5h7v3" stroke="#7b6750"/>',
    'stack-balance':'<rect x="4" y="16" width="6" height="4" fill="#d59a5f"/><rect x="10" y="11" width="6" height="4" fill="#6ea7d8"/><rect x="16" y="6" width="5" height="4" fill="#d7be65"/><path d="M3 21h18" stroke="#59606a"/>',
    'crystal-defense':'<path d="m12 2 7 7-7 13-7-13z" fill="#8bd6df" stroke="#456d7b"/><path d="M5 9h14M12 2v20M8 10l4 8 4-8" stroke="#e8fbff"/>',
    'drone-circuit':'<path d="M8 9h8l3 5-7 3-7-3z" fill="#73b9e4" stroke="#4f6375"/><circle cx="5" cy="6" r="3" fill="#d5e9f5"/><circle cx="19" cy="6" r="3" fill="#d5e9f5"/><path d="M6 7l3 3m9-3-3 3" stroke="#59606a"/>',
    'reactive-control-desk':'<rect x="3" y="5" width="18" height="14" rx="2" fill="#d9dfe5" stroke="#59606a"/><circle cx="8" cy="12" r="3" fill="#7fcab9"/><path d="M13 10h5m-5 4h5" stroke="#59606a"/>',
    'story-cards':'<rect x="3" y="5" width="11" height="15" rx="1" fill="#f2e8d5" stroke="#6b5541"/><rect x="10" y="3" width="11" height="15" rx="1" fill="#e4edf5" stroke="#59606a"/><path d="M15 7h3m-3 3h3m-3 3h2" stroke="#59606a"/>',
    'expression-puppet':'<circle cx="12" cy="11" r="8" fill="#e4c89c" stroke="#6b5541"/><circle cx="9" cy="10" r="1.5" fill="#172238"/><circle cx="15" cy="10" r="1.5" fill="#172238"/><path d="M8 14c2 2 6 2 8 0" stroke="#7a3d3d"/><path d="M5 4 2 1m17 3 3-3" stroke="#8e6b4b"/>',
    'rhythm-garden':'<circle cx="7" cy="15" r="4" fill="#e48c9a"/><circle cx="12" cy="9" r="4" fill="#d4b85e"/><circle cx="17" cy="15" r="4" fill="#78b7d8"/><path d="M12 21v-9" stroke="#5a8b5b"/>',
    'lantern-leap':'<path d="M8 8h8l2 12H6z" fill="#e7b761" stroke="#7a5d35"/><path d="M10 8V5h4v3M9 4h6" stroke="#7a5d35"/><path d="M18 4l4 4-4 4-4-4z" fill="#e48c50"/>',
    'garden-defense':'<path d="M4 20c0-8 3-12 8-12s8 4 8 12" fill="#78ad68"/><path d="M12 8V3m0 3-4-3m4 3 4-3" stroke="#5b7d4e"/><circle cx="12" cy="13" r="4" fill="#d8c35d"/>',
    'pocket-rally':'<path d="M4 16h16l-2-6H8z" fill="#e46c57" stroke="#703f36"/><circle cx="8" cy="18" r="2.2" fill="#26313d"/><circle cx="16" cy="18" r="2.2" fill="#26313d"/><path d="M10 10h5" stroke="#f6d46a"/>',
    'sling-targets':'<path d="M4 20 9 8h6l5 12M12 8V3m-4 2 4-2 4 2" fill="none" stroke="#59606a" stroke-width="2"/><circle cx="12" cy="13" r="3" fill="#e46c57"/><circle cx="12" cy="13" r="1" fill="#f5f0e5"/>',
    'gravity-pinball':'<path d="M6 3h12l2 18H4z" fill="#202d3e"/><circle cx="12" cy="9" r="3" fill="#e7d35e"/><path d="M5 18l5-3v5zm14 0-5-3v5z" fill="#6dbddb"/><circle cx="8" cy="6" r="1" fill="#e46c57"/>',
    'kinetic-relay':'<path d="M4 18 10 6l4 12z" fill="#d39b66"/><circle cx="15" cy="9" r="4" fill="none" stroke="#73b9e4" stroke-width="2"/><circle cx="20" cy="17" r="2" fill="#e7d35e"/><path d="M2 20h20" stroke="#59606a"/>',
    'tabletop-bot-arena':'<circle cx="12" cy="12" r="9" fill="#d9dfe5" stroke="#59606a"/><rect x="6" y="8" width="5" height="4" rx="1" fill="#e46c57"/><rect x="13" y="12" width="5" height="4" rx="1" fill="#73b9e4"/><path d="M12 3v3m0 12v3" stroke="#59606a"/>',
    'pocket-golf':'<circle cx="8" cy="7" r="2" fill="#f5f0e5"/><path d="M10 7v11" stroke="#59606a" stroke-width="2"/><path d="M5 19c4-2 10-2 14 0" fill="none" stroke="#78ad68" stroke-width="2"/><circle cx="15" cy="16" r="1.6" fill="#172238"/>',
    'target-garden':'<circle cx="12" cy="12" r="8" fill="none" stroke="#e46c57" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="#d4b85e" stroke-width="2"/><circle cx="12" cy="12" r="1.5" fill="#59606a"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3" stroke="#59606a"/>',
    'orbital-courier':'<circle cx="12" cy="12" r="5" fill="#73b9e4" stroke="#4f6375"/><ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="#e7d35e" transform="rotate(-28 12 12)"/><circle cx="20" cy="8" r="1.5" fill="#e46c57"/><path d="M9 12h6M12 9v6" stroke="#f5f7fa"/>',
    'clockwork-quest':'<circle cx="12" cy="12" r="8" fill="#d6b36a" stroke="#604a2a"/><path d="M12 7v5l3 2M4 5l3 3m13-3-3 3M4 19l3-3m13 3-3-3" stroke="#604a2a"/><circle cx="12" cy="12" r="2" fill="#e46c57"/>',
    'memory-garden':'<rect x="3" y="4" width="7" height="9" rx="1" fill="#d8e8c0" stroke="#5b7d4e"/><rect x="14" y="11" width="7" height="9" rx="1" fill="#e8d7b7" stroke="#7a5d35"/><circle cx="7" cy="8" r="2" fill="#d4b85e"/><path d="M15 16h5m-2.5-2.5v5" stroke="#5b7d4e"/>',
    'image-studio':'<rect x="2" y="4" width="20" height="16" rx="2" fill="#d9edf8"/><circle cx="8" cy="9" r="1.5"/><path d="m3 18 5-5 3 3 4-6 6 8"/>',
    'gpu-text':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#d9edf8"/><path d="M7 8h10M7 12h10m-10 4h6"/>',
    'gpu-monitor':'<rect x="3" y="5" width="18" height="13" rx="2" fill="#d9edf8"/><path d="M6 12h3l2-3 3 5 2-2h2M8 21h8m-4-3v3"/>',
    'presentation-slides':'<rect x="3" y="4" width="18" height="13" rx="1.5" fill="#f7ddca"/><path d="M6 7h12M6 10h5m-5 3h5m3-2h4v3h-4zM12 17v4m-4 0h8"/>',
    'page-layout':'<path d="M5 2h14v20H5z" fill="#e8ddf5"/><path d="M8 6h8M8 9h8v4H8zM8 16h2m3 0h3m-8 3h2m3 0h3"/>',
    'report-chart':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#fbe5b9"/><path d="M6 6v11h12M9 17v-4m4 4V9m4 8v-6"/>',
    workbook:'<path d="M2 6h7V3h7v3h6v14H2z" fill="#d5f2ed"/><path d="M5 11h14M5 15h14M10 9v8m5-8v8"/>',
    matrix:'<rect x="2" y="3" width="20" height="18" rx="2" fill="#e2def7"/><path d="M8 7H6v10h2m8-10h2v10h-2M10 9h1m2 0h1m-4 6h1m2 0h1"/>',
    'open-book':'<path d="M12 6C9 4 6 3 2 5v14c4-2 7-1 10 1 3-2 6-3 10-1V5c-4-2-7-1-10 1Z" fill="#f3d8cb"/><path d="M12 6v14M5 9c2 0 3 0 4 1m6 0c1-1 2-1 4-1"/>',
    'writing-pen':'<path d="M4 20l2-6L16 4l4 4-10 10-6 2Z" fill="#cfe7fa"/><path d="m13 7 4 4M6 14l4 4m3 2h7"/>',
    'rich-text':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#dce5f8"/><path d="M7 15l3-7 3 7m-5-2h4m3-5h3m-3 4h3M7 18h10"/>',
    'word-document':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#306497"/><path d="m6 8 3 8 3-6 3 6 3-8" stroke="#fff" stroke-width="2"/>',
    markdown:'<rect x="2" y="5" width="20" height="14" rx="2" fill="#e0e7ed"/><path d="M5 15V9l3 4 3-4v6m6-6v6m-2-2 2 2 2-2"/>',
    'pdf-workbench':'<rect x="2" y="4" width="20" height="16" rx="2" fill="#f6d6dc"/><path d="M12 4v16M5 8h4m-4 4h4m6-4h4m-4 4h4m-4 4h4"/>',
    calculator:'<rect x="4" y="2" width="16" height="20" rx="2" fill="#d8dee2"/><path fill="#b8dcdf" d="M7 5h10v5H7z"/><path d="M7 13h2m2 0h2m2 0h2M7 16h2m2 0h2m2 0h2M7 19h2m2 0h2m2 0h2"/>',
    'audio-tools':'<path d="M2 12h3l2-5 3 10 3-14 3 18 2-9h4" stroke="#32808a" stroke-width="1.8"/>',
    'multitrack':'<rect x="2" y="3" width="20" height="18" rx="2" fill="#dcebf7"/><path d="M6 3v18M2 9h20M2 15h20"/><path d="M8 5h10m-6 6h8m-12 6h9" stroke="#4376a2" stroke-width="2.3"/>',
    'piano-roll':'<path d="M3 3v18h18" stroke="#5b507e"/><path d="M5 15h7v4H5zM10 9h8v4h-8zM16 3h5v4h-5z" fill="#cdbde9" stroke="#5b507e"/>',
    'audio-trim':'<path d="M2 6V3h20v3M2 18v3h20v-3M2 12h4l2-4 2 8 4-8 2 8 2-4h4" stroke="#944b69"/><path d="M8 3v18m8-18v18" stroke="#b87b93" stroke-dasharray="2 2"/>',
    'wave-display':'<rect x="2" y="4" width="20" height="16" rx="2" fill="#c9edf3"/><path d="M4 12c3 0 3-6 6-6s3 12 6 12 2-6 4-6" stroke="#2e6c83" stroke-width="1.8"/>',
    guitar:'<path d="M4 12c2-2 3-1 5-1l7-8 3 2-7 9c1 2 0 4-2 6-5 4-10-4-6-8Z" fill="#e9bf9d"/><circle cx="8" cy="16" r="2" fill="#936148"/><path d="m16 3 2-2 4 3-3 2Z" fill="#f2d7be"/>',
    'dj-decks':'<rect x="2" y="5" width="20" height="14" rx="2" fill="#dce2ed"/><circle cx="7" cy="12" r="3.5" fill="#5f718b"/><circle cx="17" cy="12" r="3.5" fill="#5f718b"/><path d="M7 12h.1m10 0h.1M12 9v6" stroke="#fafbfd"/>',
    'step-pattern':'<rect x="2" y="5" width="20" height="14" rx="2" fill="#f9e8ae"/><path d="M5 8h3v3H5zm7 0h3v3h-3zm4 5h3v3h-3zm-7 0h3v3H9z" fill="#c78a37" stroke="none"/>',
    'melody-notes':'<path d="M8 16V5l12-2v11M8 9l12-2" stroke="#4e7660" stroke-width="2"/><ellipse cx="5" cy="17" rx="3" ry="2.5" fill="#a5d8aa"/><ellipse cx="17" cy="15" rx="3" ry="2.5" fill="#a5d8aa"/>',
    'audio-routing':'<path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4" stroke="#2c7f75" stroke-width="2.2"/><circle cx="5" cy="7" r="2.5" fill="#b9e4d8"/><circle cx="19" cy="17" r="2.5" fill="#b9e4d8"/>',
    'sound-faders':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#f3d6dc"/><path d="M7 6v12m5-12v12m5-12v12"/><path d="M5 10h4m1 5h4m1-7h4" stroke="#9c5064" stroke-width="2.4"/>',
    'stereo-waveform':'<path d="M3 7h2l2-4 3 8 2-6 2 4 3-3 2 1h2M3 17h2l2-4 3 8 2-6 2 4 3-3 2 1h2" stroke="#47699e" stroke-width="1.7"/>',
    'cue-flag':'<path d="M6 3v18M6 4h14l-4 4 4 4H6" fill="#d3b8ed" stroke="#664983"/><path d="M9 16h10m-10 4h6" stroke="#664983"/>',
    electronics:'<rect x="6" y="6" width="12" height="12" rx="2" fill="#c4e4cc"/><path d="M9 2v4m6-4v4m-6 12v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4m-9-4h2v2h-2z"/>',
    'firmware-display':'<rect x="5" y="2" width="14" height="20" rx="2" fill="#a4cce5"/><rect x="8" y="5" width="8" height="9" rx="1" fill="#3e6786"/><path d="m9 9 2 2-2 2m4 0h2" stroke="#e3f1fa"/><circle cx="12" cy="18" r="1.4" fill="#3e6786"/>',
    'fpga-fabric':'<rect x="5" y="5" width="14" height="14" rx="1" fill="#c8c2ed"/><path d="M8 2v3m4-3v3m4-3v3M8 19v3m4-3v3m4-3v3M2 8h3m-3 4h3m-3 4h3m14-8h3m-3 4h3m-3 4h3"/><path d="M8 8h3v3H8zm5 0h3v3h-3zm-5 5h3v3H8zm5 0h3v3h-3z" fill="#6c5e9a" stroke="none"/>',
    breadboard:'<rect x="2" y="5" width="20" height="14" rx="2" fill="#f5ebd4"/><path d="M3 12h18M5 8h5m4 0h5m-14 8h5m4 0h5" stroke-dasharray="1 2"/><path d="M7 16V9c0-4 10-4 10 0v3" stroke="#ac5d53" stroke-width="2"/>',
    'hdl-code':'<rect x="2" y="4" width="20" height="16" rx="2" fill="#dce7f3"/><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-9-2 10" stroke="#526d8d" stroke-width="1.8"/>',
    'pcb-traces':'<rect x="3" y="3" width="18" height="18" rx="2" fill="#b6decb"/><path d="M7 7v7l3 3h7m0-10h-3l-3 3v3" stroke="#417961"/><circle cx="7" cy="7" r="1.5" fill="#e8df9b"/><circle cx="17" cy="7" r="1.5" fill="#e8df9b"/><circle cx="17" cy="17" r="1.5" fill="#e8df9b"/>',
    'arduino-board':'<path d="M3 6h14l4 4v8H3Z" fill="#a9d8d9"/><path d="M5 8h12M5 16h13" stroke-dasharray="1 2"/><rect x="1" y="9" width="5" height="6" fill="#eeeff2"/><rect x="11" y="10" width="6" height="4" rx=".5" fill="#4d7076"/>',
    'pico-board':'<rect x="6" y="2" width="12" height="20" rx="2" fill="#b7dfb0"/><path d="M6 6h2m-2 3h2m-2 3h2m-2 3h2m-2 3h2m8-12h2m-2 3h2m-2 3h2m-2 3h2m-2 3h2"/><path d="M10 2h4v4h-4Z" fill="#edf1ed"/><rect x="10" y="10" width="4" height="5" fill="#5b805b"/>',
    'circuit-resistor':'<path d="M2 12h4m12 0h4"/><rect x="6" y="8" width="12" height="8" rx="2" fill="#edc692"/><path d="M9 8v8m3-8v8m3-8v8" stroke="#966444"/>',
    'circuit-schematic':'<path d="M5 5h13v3m0 8v3H5v-5M5 5v5M2 10h6m-6 4h6" stroke="#8a5b59" stroke-width="1.7"/><circle cx="18" cy="12" r="4" fill="#f3c6c0"/><path d="m16 10 4 4m0-4-4 4"/>',
    'logic-gate':'<path d="M2 8h5m-5 8h5m12-4h3"/><path d="M7 4h4a8 8 0 0 1 0 16H7Z" fill="#f2d5ad"/><circle cx="20" cy="12" r="1.4" fill="#f6e3c9"/>',
    'function-plot':'<rect x="2" y="3" width="20" height="18" rx="2" fill="#e6def7"/><path d="M5 6v12h14M6 13c2 4 5 4 7-1s4-5 6-3" stroke="#68538f" stroke-width="1.7"/>',
    'graphical-desktop':'<rect x="2" y="3" width="20" height="15" rx="2" fill="#d3e6f6"/><path d="M2 7h20M7 21h10m-5-3v3"/><path d="m8 10 7 3-4 1-1 3Z" fill="#466b89"/>',
    'embroidery-hoop':'<circle cx="12" cy="13" r="8" fill="#f1d9ce"/><path d="M10 5V2h4v3M7 14l3-3 2 3 2-3 3 3" stroke="#945d63"/><path d="M8 17h8" stroke="#945d63" stroke-dasharray="1 2"/>',
    'stitch-transfer':'<path d="M3 5h7v3H9v8h1v3H3v-3h1V8H3Z" fill="#c9e2e1"/><path d="M4 10h5m-5 3h5m4-1h8m-3-3 3 3-3 3m-5 4h8" stroke="#477777"/>',
    'film-reel':'<circle cx="11" cy="11" r="9" fill="#d6c5eb"/><circle cx="11" cy="6.3" r="2" fill="#f7f0fb"/><circle cx="6.4" cy="13" r="2" fill="#f7f0fb"/><circle cx="15.6" cy="13" r="2" fill="#f7f0fb"/><path d="M11 20h11"/>',
    'sync-tracks':'<path d="M2 8h4l2-4 3 8 2-4h9M2 17h8l2-4 3 8 2-4h5" stroke="#347c7e" stroke-width="1.8"/><path d="M12 2v20" stroke="#6a6f83" stroke-dasharray="2 2"/>',
    'keyframe-motion':'<path d="M5 17c6 1 8-9 14-11" stroke="#836997" stroke-dasharray="2 2"/><path d="m5 13 3 4-3 4-3-4Zm7-6 3 4-3 4-3-4Zm7-5 3 4-3 4-3-4Z" fill="#dac7ee" stroke="#836997"/>',
    clapperboard:'<path d="M3 10h18v11H3Z" fill="#d6e3f0"/><path d="m3 10-1-4 18-4 1 4z" fill="#667d9a"/><path d="M6 5l3 3m3-4 3 3m-8 8h10" stroke="#f7fbff"/>',
    'effect-sparks':'<path d="m11 2 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm8 12 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#f2d091" stroke="#9d7143"/>',
    'drafting-compass':'<circle cx="12" cy="4" r="2.3" fill="#e3d0ef"/><path d="m11 6-6 15m8-15 6 15M7 14h10" stroke="#6d5385" stroke-width="2"/>',
    'dimensioned-part':'<path d="M3 12h5V8h11v11H3Z" fill="#cfdfed"/><path d="M8 3h11M8 2v4m11-4v4m-9 9h5" stroke="#4c6785"/>',
    'solid-part':'<path d="m12 2 9 5v10l-9 5-9-5V7Z" fill="#c6dafa"/><path d="m12 12 9-5v10l-9 5Z" fill="#819fcf"/><path d="m3 7 9 5 9-5"/>',
    'sketch-constraints':'<path d="M5 18V6h10m0 0 4 4v8H5m4-2 7-7" stroke="#667995" stroke-width="1.7"/><circle cx="5" cy="18" r="2" fill="#e8c59b"/><circle cx="15" cy="6" r="2" fill="#e8c59b"/><path d="M2 21h20" stroke="#667995"/>',
    'field-contours':'<path d="M21 11c0 6-3 10-10 10S2 18 3 11c0-5 4-8 10-8s8 3 8 8Z" fill="#cde9e1"/><path d="M17 11c0 4-2 6-6 6s-5-2-4-5c0-3 2-5 6-5s4 2 4 4Z" fill="none" stroke="#4e8e83"/><circle cx="12" cy="12" r="1.6" fill="#4e8e83"/>',
    'texture-checker':'<rect x="3" y="3" width="18" height="18" rx="1" fill="#f1e4ce"/><path d="M4 4h5v5H4zm5 5h6v6H9zm6 6h5v5h-5zm0-11h5v5h-5zM4 15h5v5H4z" fill="#b48c63" stroke="none"/>',
    'material-nodes':'<path d="M7 7h4l3 5h3M7 17h4l3-5" stroke="#6576a0" stroke-width="1.8"/><rect x="2" y="4" width="6" height="6" rx="1" fill="#f1bdac"/><rect x="2" y="14" width="6" height="6" rx="1" fill="#b8ddce"/><rect x="16" y="8" width="6" height="8" rx="1" fill="#c3cbed"/>',
    'triangle-mesh':'<path d="m12 2 10 18H2Z" fill="#c9e8ec"/><path d="m7 11 10 0-5 9-5-9m5-9v18m-10 0 5-9m10 0 5 9" stroke="#4d8089"/>',
    'combined-solids':'<circle cx="8" cy="10" r="6" fill="#ead3a9"/><path d="M10 9h11v11H10Z" fill="#b5d7d5"/><path d="M10 9l4-4h7v4m0 0-4 4v7" stroke="#597c79"/>',
    'constrained-sketch':'<path d="M5 5h14v14H5Z" fill="#ded5f2"/><path d="m5 19 14-14M9 19v-4H5" stroke="#786295"/><circle cx="5" cy="5" r="1.7" fill="#faf5ff"/><circle cx="19" cy="19" r="1.7" fill="#faf5ff"/>',
    'math-steps':'<path d="M3 20h6v-5h6v-5h6V4" stroke="#5776a1" stroke-width="2.3"/><path d="M5 5h6M8 2v6" stroke="#5776a1"/><circle cx="15" cy="10" r="1.6" fill="#bdd9ef"/>',
    'fraction-fruit':'<path d="M12 5C5 1 1 8 4 15c1 5 4 7 8 5 4 2 7 0 8-5C23 8 19 1 12 5Z" fill="#edb5a8"/><path d="M12 6c-1-3 0-4 4-4M12 6v14M4 13h16" stroke="#95675d"/>',
    'word-tiles':'<rect x="2" y="4" width="11" height="12" rx="1" fill="#d7ebe1"/><rect x="11" y="9" width="11" height="12" rx="1" fill="#d9c8eb"/><path d="m5 13 2-6 2 6m-3-2h2m6 2h5l-5 5h5" stroke="#5e6b77"/>',
    'pattern-search':'<circle cx="10" cy="10" r="7" fill="#f2e4bd"/><path d="m15 15 6 6M7 10h.1m3 0h.1m3 0h.1" stroke="#826e4e" stroke-width="2.2"/>',
    'market-tag':'<path d="M2 7h11l5 5-5 5H2Z" fill="#f1cf9b"/><circle cx="5" cy="12" r="1.3" fill="#fff1cf"/><circle cx="17" cy="16" r="5" fill="#f3deaa"/><path d="M17 13v6" stroke="#967044"/>',
    'territory-flag':'<path d="M6 2v20M6 4h14l-4 4 4 4H6" fill="#dcbad9" stroke="#795583"/><path d="M9 4v4h4V4m0 4v4h4V8" fill="#855f95" stroke="none"/>',
    'island-tiles':'<path d="m7 3 5 3v6l-5 3-5-3V6Zm10 3 5 3v6l-5 3-5-3V9ZM9 13l5 3v4l-5 3-5-3v-4Z" fill="#b7debc" stroke="#56867f"/><path d="m12 9 5 3 5-3M4 16l5 3 5-3" stroke="#79aaca"/>',
    'notes-tabs':'<rect x="4" y="3" width="13" height="18" rx="2" fill="#e5d7f4"/><path d="M8 3v18m3-13h3m-3 4h3m-3 4h3M17 7h4v4h-4m0 3h4v4h-4" stroke="#786198"/>',
    'study-star':'<path d="M3 6h5l4 2 4-2h5v13h-5l-4 2-4-2H3Z" fill="#d5e8dd"/><path d="M12 8v13m-6-9h3m-3 3h3m8-13 .7 2.1L20 5l-2.3.9L17 8l-.7-2.1L14 5l2.3-.9Z" stroke="#567e69"/>',
    'irc-channel':'<path d="M3 4h18v13H9l-5 4v-4H3Z" fill="#d5e4ed"/><path d="m11 7-2 7m6-7-2 7m-6-5h10M7 12h10" stroke="#486b84"/>',
    video:'<rect x="3" y="4" width="18" height="16" rx="2" fill="#dcd8f2"/><path d="M3 8h18M3 16h18M7 4v4m5-4v4m5-4v4M7 16v4m5-4v4m5-4v4M10 10l4 2-4 2z"/>',
    help:'<circle cx="12" cy="12" r="10" fill="#d4e8fb"/><path d="M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4m0 3v1"/>'
  };
  if(drawings[key]){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('icon');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','#45545b');svg.setAttribute('stroke-width','1.5');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.innerHTML=drawings[key];return svg;
  }
  const weatherIcons = {narrator:'assets/desktop/narrator.svg',weather:'assets/desktop/weather.svg','weather-maps':'assets/desktop/weather-maps.svg'};
  const path = (Object.hasOwn(drakonApps,key) ? 'assets/desktop/'+key+'.svg' : null) || (key === 'mathcraft' ? 'assets/desktop/mathcraft.svg' : null) || weatherIcons[key] || (direct ? key : reference.icons[key]);
  if (!path) return make('span','icon');
  const img = make('img','icon'); img.src = path; img.alt = ''; img.draggable = false; return img;
}
function button(label, handler, cls = '') {
  const n = make('button', cls); n.type='button'; n.setAttribute('aria-label',label);
  if (handler) n.addEventListener('click',handler); return n;
}
function textButton(label, handler, cls = '') { const n=button(label,handler,cls);n.textContent=label;return n; }
const desktopMenu=[
  {name:'Browser (in development)',icon:'browser',disabled:true,disabledTitle:'In development'},
  {name:'Management',icon:'turnover',children:[
    ...(enabledApp('turnover',true)?[{name:'Turnover',icon:'turnover'}]:[]),
    ...editorMenu('Management'),
    managementSection('Assets & Inventory','workbook'),
    managementSection('Client Services','account-management'),
    managementSection('Finance & Sales','ledger'),
    managementSection('People & Projects','prototype-dashboard',
      enabledApp('projectcraft',true)?[{name:'ProjectCraft',icon:'prototype-dashboard'}]:[]),
    managementSection('Records & Reporting','report-chart',[
      ...(enabledApp('data-explorer',true)?[{name:'Data Explorer (Perspective)',icon:'data-explorer'}]:[]),
      ...(enabledApp('metriccraft',true)?[{name:'MetricCraft',icon:'report-chart'}]:[]),
      ...(enabledApp('town-clerk',true)?[{name:'Town Clerk',icon:'town-clerk'}]:[]),
    ]),
  ]},
  ...(enabledApp('moodle')?[{name:'Education',icon:'document-editor',children:[{name:'Classes',icon:'document-editor'}]}]:[]),
  {name:'Office',icon:'document-editor',children:[
    ...editorMenu('Office'),
    ...(enabledApp('open-webui')?[{name:'Open WebUI',icon:'webos-chat'}]:[]),
    ...(enabledApp('assistant')?[{name:'Assistant',icon:'webos-chat'}]:[]),
    ...(enabledApp('ai-chat')?[{name:'AI Chat',icon:'webos-chat'}]:[]),
    ...(enabledApp('mailcraft')?[{name:'MailCraft',icon:'mailcraft'}]:[]),
    ...(enabledApp('lovecraft')?[{name:'LoveCraft',icon:'document-editor'}]:[]),
    ...(enabledApp('textcraft')?[{name:'TextCraft',icon:'help'}]:[]),
    ...(enabledApp('scriobh')?[{name:'Scríobh',icon:'document-editor'}]:[]),
    ...(enabledApp('notecraft')?[{name:'NoteCraft',icon:'notebook'}]:[]),
    {name:'WordCraft',icon:'document-editor'},
    {name:'PdfCraft',icon:'pdf-viewer'},
    {name:'GridCraft',icon:'spreadsheet'},
    ...(enabledApp('matcraft')?[{name:'MatCraft',icon:'spreadsheet'}]:[]),
    {name:'DeckCraft',icon:'document-editor'},
    {name:'DesignCraft',icon:'document-editor'},
    {name:'Text Editor',icon:'text'},
    {name:'Document Editor',icon:'document-editor'},
    {name:'Spreadsheet',icon:'spreadsheet'},
    {name:'PDF Viewer',icon:'pdf-viewer'},
  ].sort(byMenuName)},
  {name:'Weather & Maps',icon:'weather',children:[...(enabledApp('earthcraft')?[{name:'EarthCraft',icon:'help'}]:[]),{name:'Weather',icon:'weather'},{name:'Weather Maps',icon:'weather-maps'}]},
  ...(enabledApp('i-success')?[{name:'Learning',icon:'notebook',children:[{name:'I-SUCCESS',icon:'notebook'}]}]:[]),
  {name:'Programming',icon:'notebook',children:[...(enabledApp('riscv-rust')?[{name:'RISC-V Machine Lab',icon:'help'}]:[]),...Object.entries(drakonApps).filter(([id])=>enabledApp(id)).map(([icon,name])=>({name,icon})),...(enabledApp('mathcraft')?[{name:'MathCraft',icon:'mathcraft'}]:[]),...(enabledApp('mathcraft2')?[{name:'MathCraft2',icon:'notebook'}]:[]),{name:'Terminal',icon:reference.icons.terminal},...(enabledApp('terminal-arm64')?[{name:'Terminal (ARM64)',icon:reference.icons.terminal}]:[]),...(enabledApp('qcodex')?[{name:'qcodex',icon:reference.icons.terminal}]:[]),...(enabledApp('linux-x11')?[{name:'Linux X11',icon:reference.icons.terminal}]:[]),...(enabledApp('linux-x11-arm64')?[{name:'Linux X11 (ARM64)',icon:reference.icons.terminal}]:[]),{name:'Python Notebook — Browser',icon:'notebook'},{name:'Python Notebook — Linux (in development)',icon:'notebook',disabled:true,disabledTitle:'In development'}]},
  {name:'Electronics',icon:'help',children:[...(enabledApp('esp32sim')?[{name:'ESP32 Firmware Lab',icon:'help'}]:[]),...(enabledApp('softfpga')?[{name:'Virtual FPGA Board',icon:'help'}]:[]),...(enabledApp('analog-workbench')?[{name:'Analog Workbench',icon:'circuit-resistor'}]:[]),...(enabledApp('circuit-lab')?[{name:'Circuit Lab',icon:'help'}]:[]),...(enabledApp('hdl-workbench')?[{name:'HDL Workbench',icon:'help'}]:[]),{name:'PCBCraft',icon:'help'},{name:'Arduino Simulator',icon:'help'},{name:'Pico Simulator',icon:'help'},{name:'Circuit Simulator',icon:'help'},{name:'Electronics Design',icon:'help'},{name:'Digital Logic',icon:'help'}]},
  {name:'Crafts',icon:'image-editor',children:[...editorMenu('Crafts'),{name:'Embroidery Studio',icon:'image-editor'},{name:'Stitch Converter',icon:'image-editor'}]},
  ...(Object.keys(threeDApps).some(id=>enabledApp(id)) ? [{
    name:'3D', icon:'image-editor', children:Object.entries(threeDApps)
      .filter(([id])=>enabledApp(id)).map(([,name])=>({name,icon:'image-editor'})),
  }] : []),
  {name:'Graphics',icon:'image-editor',children:[...editorMenu('Graphics'),...(enabledApp('image-studio')?[{name:'Image Studio',icon:'image-studio'}]:[]),...(enabledApp('procraft')?[{name:'ProCraft',icon:'image-editor'}]:[]),...(enabledApp('pixelcraft')?[{name:'PixelCraft',icon:'image-editor'}]:[]),...(enabledApp('chromaforge')?[{name:'LightCraft Classic',icon:'image-editor'}]:[]),...(enabledApp('firecraft')?[{name:'FireCraft',icon:'image-editor'}]:[]),...(enabledApp('oxybrush')?[{name:'OxyBrush',icon:'image-editor'}]:[]),...(enabledApp('humanmotioncraft')?[{name:'HumanMotionCraft',icon:'image-editor'}]:[]),...(enabledApp('tracedraw')?[{name:'TraceDraw',icon:'image-editor'}]:[]),...(enabledApp('subcraft')?[{name:'SubCraft',icon:'image-editor'}]:[]),...(enabledApp('paintcraft')?[{name:'PaintCraft',icon:'image-editor'}]:[]),...(enabledApp('paint-rs')?[{name:'Paint.RS',icon:'image-editor'}]:[]),...(enabledApp('clothcraft')?[{name:'ClothCraft',icon:'image-editor'}]:[]),{name:'PhotoCraft',icon:'image-editor'},{name:'VectorCraft',icon:'image-editor'},{name:'FigCraft',icon:'image-editor'},{name:'LightCraft',icon:'image-editor'}]},
  {name:'Animation & Video',icon:'image-editor',children:[...editorMenu('Animation & Video'),...(enabledApp('picasso-suite')?[{name:'Picasso Suite',icon:'help'}]:[]),...(enabledApp('align')?[{name:'Align',icon:'help'}]:[]),{name:'AniCraft',icon:'image-editor'},{name:'FilmCraft',icon:'image-editor'},{name:'EffectCraft',icon:'image-editor'}]},
  {name:'CAD',icon:'replicad',children:[...editorMenu('CAD'),...(enabledApp('opencadstudio')?[{name:'OpenCADStudio',icon:'help'}]:[]),{name:'CADCraft',icon:'replicad'},{name:'SolidCraft',icon:'replicad'},{name:'SketchCraft',icon:'replicad'},{name:'FieldCraft',icon:'replicad'}]},
  {name:'Materials & Textures',icon:'image-editor',children:[{name:'TextureCraft',icon:'image-editor'},{name:'MaterialCraft',icon:'image-editor'}]},
  {name:'Diagramming',icon:'image-editor',children:[...editorMenu('Diagramming'),{name:'Image Editor',icon:'image-editor'},{name:'diagrams.net',icon:'diagrams-net'},{name:'Excalidraw',icon:'image-editor'},{name:'SVG-edit',icon:'image-editor'}]},
  {name:'3D Printing',icon:'help',children:[{name:'Kiri:Moto',icon:'kiri-moto'},{name:'Mesh:Tool',icon:'mesh-tool'},{name:'G-code Preview',icon:'gcode-preview'},{name:'Replicad',icon:'replicad'},{name:'jSketcher',icon:'replicad'}]},
  {name:'Games',icon:'falling-blocks',children:[
    {name:'Learning & Strategy',icon:'falling-blocks',children:Object.values(learningGames).map(name=>({name,icon:'falling-blocks'}))},
    {name:'Arcade games',icon:'falling-blocks',children:[{name:'Falling Blocks (preview)',icon:'falling-blocks'},{name:'Chess Study (preview)',icon:'chess-study'},{name:'Solitaire (preview)',icon:'solitaire'},{name:'Sky Courier (preview)',icon:'sky-courier'},{name:'Snake Garden',icon:'snake-garden'},{name:'Lantern Leap (preview)',icon:'lantern-leap'},{name:'Garden Defense',icon:'garden-defense'},{name:'Pocket Rally',icon:'pocket-rally'}]},
    {name:'Physics games (XR planned)',icon:'physics-playground',children:[{name:'Microduck',icon:'microduck'},{name:'Physics Playground (preview)',icon:'physics-playground'},{name:'Marble Works (preview)',icon:'marble-works'},{name:'Stack & Balance (preview)',icon:'stack-balance'},{name:'Sling Targets (preview)',icon:'sling-targets'},{name:'Gravity Pinball (preview)',icon:'gravity-pinball'},{name:'Kinetic Relay',icon:'kinetic-relay'},{name:'Tabletop Bot Arena (preview)',icon:'tabletop-bot-arena'}]},
    {name:'World games (XR planned)',icon:'clockwork-room',children:[{name:'Clockwork Room (preview)',icon:'clockwork-room'},{name:'Crystal Defense (preview)',icon:'crystal-defense'},{name:'Drone Circuit (preview)',icon:'drone-circuit'},{name:'Pocket Golf',icon:'pocket-golf'},{name:'Target Garden (preview)',icon:'target-garden'},{name:'Orbital Courier (preview)',icon:'orbital-courier'},{name:'Clockwork Quest (preview)',icon:'clockwork-quest'}]},
    {name:'Interactive games',icon:'owl-companion',children:[{name:'Owl Companion (preview)',icon:'owl-companion'},{name:'Reactive Control Desk (preview)',icon:'reactive-control-desk'},{name:'Story Cards (preview)',icon:'story-cards'},{name:'Expression Puppet (preview)',icon:'expression-puppet'},{name:'Rhythm Garden',icon:'rhythm-garden'},{name:'Memory Garden (preview)',icon:'memory-garden'}]},
  ]},
  {name:'Audio Tools',icon:'help',children:[...(enabledApp('freedawm')?[{name:'FreeDAWm',icon:'help'}]:[]),...(enabledApp('suhina')?[{name:'Suhina',icon:'help'}]:[]),...(enabledApp('retake')?[{name:'Retake',icon:'help'}]:[]),...(enabledApp('pro-wave')?[{name:'Pro Wave',icon:'help'}]:[]),...(enabledApp('oxiguitar')?[{name:'OxiGuitar',icon:'help'}]:[]),...(enabledApp('guitarcraft')?[{name:'GuitarCraft',icon:'help'}]:[]),...(enabledApp('mixstudio')?[{name:'MixStudio',icon:'help'}]:[]),...(enabledApp('lemon-studio')?[{name:'Lemon Studio',icon:'help'}]:[]),...(enabledApp('honeydew')?[{name:'Honeydew',icon:'help'}]:[]),...(enabledApp('transit')?[{name:'Transit',icon:'help'}]:[]),{name:'Narrator',icon:'narrator'},{name:'SoundCraft',icon:'help'},{name:'Audio Editor',icon:'help'},...(enabledApp('cuepool')?[{name:'CuePool',icon:'help'}]:[])]},
  {name:'System Tools',icon:'help',children:[...(enabledApp('account-management')?[{name:'Account Management',icon:'account-management'}]:[]),...(enabledApp('ledger')?[{name:'Ledger',icon:'ledger'}]:[]),...(enabledApp('gpu-text')?[{name:'GPU Text',icon:'gpu-text'}]:[]),...(enabledApp('remote-desktop')?[{name:'Remote Desktop',icon:'remote-desktop'}]:[]),...(enabledApp('rustirc')?[{name:'RustIRC',icon:'help'}]:[]),...(enabledApp('webos-chat')?[{name:'WebOS Chat',icon:'webos-chat'}]:[]),...(enabledApp('gpu-monitor')?[{name:'GPU Monitor',icon:'gpu-monitor'}]:[]),{name:'Files',icon:reference.icons.files},{name:'Calculator',icon:'calculator'},{name:'Voice input',icon:'microphone',action:()=>voiceControl?.activate()},{name:'Keyboard lock',icon:'keyboard',action:()=>{setScreenKeyboardEnabled(!onScreenKeyboardEnabled);feedback(onScreenKeyboardEnabled?'On-screen keyboard enabled':'On-screen keyboard locked');}},{separator:true},{name:'CodeMirror 6',icon:'help',disabled:true},{name:'OpenCascade.js',icon:'help',disabled:true},{name:'glTF-Transform',icon:'help',disabled:true},{name:'FFmpeg',icon:'help',disabled:true},{name:'WaveSurfer.js',icon:'help',disabled:true},{name:'Tone.js',icon:'help',disabled:true},{name:'zip.js',icon:'help',disabled:true},{name:'Mermaid.js',icon:'help',disabled:true},{name:'Apache ECharts',icon:'help',disabled:true},{name:'Plotly.js',icon:'help',disabled:true},{name:'pdfme',icon:'help',disabled:true},{name:'MapLibre GL JS',icon:'help',disabled:true},{name:'Transformers.js',icon:'help',disabled:true},{name:'Trystero (WebRTC)',icon:'help',disabled:true},{name:'TanStack Virtual',icon:'help',disabled:true},{name:'ONNX Runtime Web',icon:'help',disabled:true},{name:'WebTorrent',icon:'help',disabled:true},{name:'Yjs',icon:'help',disabled:true}]},
  {separator:true},{name:'Help',icon:'help'},{name:'End session',icon:'end-session'}
];
const applicationIds=Object.freeze({'Classes':'moodle','Town Clerk':'town-clerk',...Object.fromEntries(Object.entries(threeDApps).map(([id,name])=>[name,id])),'Turnover':'turnover','Linux X11 (ARM64)':'linux-x11-arm64','Terminal (ARM64)':'terminal-arm64',qcodex:'qcodex','Account Management':'account-management','Ledger':'ledger','Image Studio':'image-studio','GPU Text':'gpu-text','MailCraft':'mailcraft','MetricCraft':'metriccraft','FreeDAWm':'freedawm','LoveCraft':'lovecraft','Remote Desktop':'remote-desktop','RustIRC':'rustirc','Open WebUI':'open-webui','AI Chat':'ai-chat','Assistant':'assistant','WebOS Chat':'webos-chat','GPU Monitor':'gpu-monitor','ProjectCraft':'projectcraft','RISC-V Machine Lab':'riscv-rust','ESP32 Firmware Lab':'esp32sim','Virtual FPGA Board':'softfpga','Analog Workbench':'analog-workbench','Circuit Lab':'circuit-lab','OpenCADStudio':'opencadstudio','Picasso Suite':'picasso-suite','Align':'align','EarthCraft':'earthcraft','TextCraft':'textcraft','Suhina':'suhina','Retake':'retake','Pro Wave':'pro-wave','OxiGuitar':'oxiguitar','GuitarCraft':'guitarcraft','MixStudio':'mixstudio','Lemon Studio':'lemon-studio','Honeydew':'honeydew','ProCraft':'procraft','PixelCraft':'pixelcraft','LightCraft Classic':'chromaforge','FireCraft':'firecraft','OxyBrush':'oxybrush','HumanMotionCraft':'humanmotioncraft','HDL Workbench':'hdl-workbench','TraceDraw':'tracedraw','Scríobh':'scriobh','MathCraft2':'mathcraft2','SubCraft':'subcraft','Transit':'transit','PaintCraft':'paintcraft','Paint.RS':'paint-rs','CuePool':'cuepool','MatCraft':'matcraft',...Object.fromEntries(integratedEditors.map(([id,name])=>[name,id])),'ClothCraft':'clothcraft','NoteCraft':'notecraft','I-SUCCESS':'i-success','Narrator':'narrator',...Object.fromEntries(Object.entries({...drakonApps,...learningGames}).map(([id,name])=>[name,id])),'Linux X11':'linux-x11','MathCraft':'mathcraft','Weather':'weather','Weather Maps':'weather-maps','Microduck':'microduck','Falling Blocks (preview)':'falling-blocks','Owl Companion (preview)':'owl-companion','Physics Playground (preview)':'physics-playground','Snake Garden (preview)':'snake-garden','Snake Garden':'snake-garden','Clockwork Room (preview)':'clockwork-room','Chess Study (preview)':'chess-study','Solitaire (preview)':'solitaire','Sky Courier (preview)':'sky-courier','Marble Works (preview)':'marble-works','Stack & Balance (preview)':'stack-balance','Crystal Defense (preview)':'crystal-defense','Drone Circuit (preview)':'drone-circuit','Reactive Control Desk (preview)':'reactive-control-desk','Story Cards (preview)':'story-cards','Expression Puppet (preview)':'expression-puppet','Rhythm Garden (preview)':'rhythm-garden','Rhythm Garden':'rhythm-garden','Lantern Leap (preview)':'lantern-leap','Garden Defense (preview)':'garden-defense','Garden Defense':'garden-defense','Pocket Rally (preview)':'pocket-rally','Pocket Rally':'pocket-rally','Sling Targets (preview)':'sling-targets','Gravity Pinball (preview)':'gravity-pinball','Kinetic Relay (preview)':'kinetic-relay','Kinetic Relay':'kinetic-relay','Tabletop Bot Arena (preview)':'tabletop-bot-arena','Pocket Golf (preview)':'pocket-golf','Pocket Golf':'pocket-golf','Target Garden (preview)':'target-garden','Orbital Courier (preview)':'orbital-courier','Clockwork Quest (preview)':'clockwork-quest','Memory Garden (preview)':'memory-garden','Browser (in development)':'browser','Terminal':'terminal','Files':'files','Text Editor':'text','Document Editor':'document-editor','Spreadsheet':'spreadsheet','Data Explorer (Perspective)':'data-explorer','Audio Editor':'audio-editor','G-code Preview':'gcode-preview','Excalidraw':'excalidraw','SVG-edit':'svg-editor','diagrams.net':'diagrams-net','Python Notebook — Browser':'notebook','Arduino Simulator':'arduino-simulator','Pico Simulator':'pico-simulator','Circuit Simulator':'circuitjs','jSketcher':'jsketcher','Electronics Design':'electronics-design','Digital Logic':'digital-logic','Embroidery Studio':'embroidery-studio','Stitch Converter':'stitch-converter','Replicad':'replicad','Kiri:Moto':'kiri-moto','Mesh:Tool':'mesh-tool','PDF Viewer':'pdf-viewer','Image Editor':'image-editor','Calculator':'calculator','Help':'help','WordCraft':'wordcraft','PdfCraft':'pdfcraft','GridCraft':'gridcraft','DeckCraft':'deckcraft','PhotoCraft':'photocraft','VectorCraft':'vectorcraft','DesignCraft':'designcraft','FigCraft':'figcraft','AniCraft':'anicraft','LightCraft':'lightcraft','FilmCraft':'filmcraft','EffectCraft':'effectcraft','SoundCraft':'soundcraft','CADCraft':'cadcraft','SolidCraft':'solidcraft','PCBCraft':'pcbcraft','FieldCraft':'fieldcraft','SketchCraft':'sketchcraft','TextureCraft':'texturecraft','MaterialCraft':'materialcraft'});
const categoryIcons = Object.freeze({
  'Audio Tools':'audio-tools', Electronics:'electronics', 'Animation & Video':'video',
  'System Tools':'calculator', '3D Printing':'kiri-moto'
});
const appIconOverrides = Object.freeze({
  metriccraft:'report-chart', projectcraft:'prototype-dashboard', textcraft:'markdown',
  gridcraft:'workbook', matcraft:'matrix', lovecraft:'open-book', scriobh:'writing-pen',
  'document-editor':'rich-text', wordcraft:'word-document', pdfcraft:'pdf-workbench',
  deckcraft:'presentation-slides', designcraft:'page-layout',
  procraft:'paint-palette', pixelcraft:'pixel-sprite', chromaforge:'photo-filmstrip',
  firecraft:'flame', oxybrush:'sculpt-tool', humanmotioncraft:'motion-rig',
  tracedraw:'trace-curve', subcraft:'surface-paint', paintcraft:'paint-brush', 'paint-rs':'raster-layers',
  ...Object.fromEntries(integratedEditors.map(([id,,,icon])=>[id,icon])),clothcraft:'cloth-pattern', photocraft:'photo-camera', vectorcraft:'bezier-nodes',
  figcraft:'design-components', lightcraft:'photo-aperture',
  freedawm:'multitrack', suhina:'piano-roll', retake:'audio-trim', 'pro-wave':'wave-display',
  oxiguitar:'guitar', guitarcraft:'guitar', mixstudio:'dj-decks', 'lemon-studio':'step-pattern', honeydew:'melody-notes',
  transit:'audio-routing', soundcraft:'sound-faders', 'audio-editor':'stereo-waveform', cuepool:'cue-flag',
  esp32sim:'firmware-display', softfpga:'fpga-fabric', 'circuit-lab':'breadboard', 'hdl-workbench':'hdl-code',
  pcbcraft:'pcb-traces', 'arduino-simulator':'arduino-board', 'pico-simulator':'pico-board',
  'analog-workbench':'circuit-resistor', circuitjs:'circuit-resistor', 'electronics-design':'circuit-schematic', 'digital-logic':'logic-gate',
  mathcraft2:'function-plot', 'linux-x11':'graphical-desktop','linux-x11-arm64':'graphical-desktop',
  'embroidery-studio':'embroidery-hoop', 'stitch-converter':'stitch-transfer',
  'picasso-suite':'film-reel', align:'sync-tracks', anicraft:'keyframe-motion', filmcraft:'clapperboard', effectcraft:'effect-sparks',
  opencadstudio:'drafting-compass', cadcraft:'dimensioned-part', solidcraft:'solid-part',
  sketchcraft:'sketch-constraints', fieldcraft:'field-contours',
  texturecraft:'texture-checker', materialcraft:'material-nodes', excalidraw:'excalidraw', 'svg-editor':'svg-editor',
  'mesh-tool':'triangle-mesh', replicad:'combined-solids', jsketcher:'constrained-sketch',
  'math-path':'math-steps', 'fraction-farm':'fraction-fruit', 'word-weaver':'word-tiles',
  'rule-detective':'pattern-search', 'market-math':'market-tag',
  'pocket-conquest':'territory-flag', 'tile-islands':'island-tiles',
  notecraft:'notes-tabs', 'i-success':'study-star', rustirc:'irc-channel',
  earthcraft:'browser', 'riscv-rust':'electronics'
});
const applicationIconKeys = new Map();
function indexApplicationMenu(entries, category) {
  for (const entry of entries) {
    if (entry.children) {
      indexApplicationMenu(entry.children, categoryIcons[entry.name] || entry.icon);
      continue;
    }
    const app = applicationIds[entry.name];
    if (!app) continue;
    applicationMenuItems.add(entry);
    const label=applicationMenuLabels.get(entry.name);
    if(label)applicationMenuNames.set(entry,label);
    const key = appIconOverrides[app] || (entry.icon === 'help' && app !== 'help' ? category || entry.icon : entry.icon);
    if (key) applicationIconKeys.set(app,key);
  }
}
function appIcon(app) {
  const key = applicationIconKeys.get(app);
  return key ? icon(key,!!reference.icons[key]||key.includes('/')) : icon(app);
}

// Presentation only: menu dispatch, persisted IDs, and app-owned titles stay unchanged.
// Each entry lists the existing menu name, the user-facing name, and former title aliases.
function menuDisabledTitle(entry){if(entry.disabled)return entry.disabledTitle||'Background tool available to applications';if((applicationIds[entry.name]&&!enabledApp(applicationIds[entry.name]))||(entry.name==='Voice input'&&!viewerProfile.speech))return 'Not enabled in this test release';return null;}

const applicationDisplayNames=Object.freeze({'town-clerk':['Town Clerk','Town Clerk'],...Object.fromEntries(Object.entries(threeDApps).map(([id,name])=>[id,[name,name]])),turnover:['Turnover','Turnover'],'linux-x11-arm64':['Linux X11 (ARM64)','Linux X11 (ARM64)'],'terminal-arm64':['Terminal (ARM64)','Terminal (ARM64)'],qcodex:['qcodex','qcodex'],'account-management':['Account Management','Account Management'],'ledger':['Ledger','Ledger'],'image-studio':['Image Studio','Image Studio'],'gpu-text':['GPU Text','GPU Text'],'mailcraft':['MailCraft','MailCraft'],'metriccraft':['MetricCraft','MetricCraft'],'freedawm':['FreeDAWm','FreeDAWm'],'lovecraft':['LoveCraft','LoveCraft'],'remote-desktop':['Remote Desktop','Remote Desktop'],'rustirc':['RustIRC','RustIRC'],'webos-chat':['WebOS Chat','WebOS Chat'],'gpu-monitor':['GPU Monitor','GPU Monitor'],'projectcraft':['ProjectCraft','ProjectCraft'],'riscv-rust':['RISC-V Machine Lab','RISC-V Machine Lab'],'esp32sim':['ESP32 Firmware Lab','ESP32 Firmware Lab'],'softfpga':['Virtual FPGA Board','Virtual FPGA Board'],'circuit-lab':['Circuit Lab','Circuit Lab'],'opencadstudio':['OpenCADStudio','OpenCADStudio'],'picasso-suite':['Picasso Suite','Picasso Suite'],'align':['Align','Align'],'earthcraft':['EarthCraft','EarthCraft'],'textcraft':['TextCraft','TextCraft'],'suhina':['Suhina','Suhina'],'retake':['Retake','Retake'],'pro-wave':['Pro Wave','Pro Wave'],'oxiguitar':['OxiGuitar','OxiGuitar'],'guitarcraft':['GuitarCraft','GuitarCraft'],'mixstudio':['MixStudio','MixStudio'],'lemon-studio':['Lemon Studio','Lemon Studio'],'honeydew':['Honeydew','Honeydew'],'procraft':['ProCraft','ProCraft'],'pixelcraft':['PixelCraft','PixelCraft'],'chromaforge':['LightCraft Classic','LightCraft Classic'],'firecraft':['FireCraft','FireCraft'],'oxybrush':['OxyBrush','OxyBrush'],'humanmotioncraft':['HumanMotionCraft','HumanMotionCraft'],'hdl-workbench':['HDL Workbench','HDL Workbench'],tracedraw:['TraceDraw','TraceDraw'],scriobh:['Scríobh','Scríobh'],mathcraft2:['MathCraft2','MathCraft2'],subcraft:['SubCraft','SubCraft'],transit:['Transit','Transit'],paintcraft:['PaintCraft','PaintCraft'],'paint-rs':['Paint.RS','Paint.RS'],cuepool:['CuePool','CuePool'],matcraft:['MatCraft','MatCraft'],...Object.fromEntries(integratedEditors.map(([id,name])=>[id,[name,name]])),clothcraft:['ClothCraft','ClothCraft'],notecraft:['NoteCraft','NoteCraft'],'i-success':['I-SUCCESS','I-SUCCESS'],narrator:['Narrator','Narrator'],...Object.fromEntries(Object.entries(drakonApps).map(([id,name])=>[id,[name,name]])),'linux-x11':['Linux X11','Linux X11'],mathcraft:['MathCraft','MathCraft'],
  weather:['Weather','Weather'], 'weather-maps':['Weather Maps','Weather Maps'],
  text:['Text Editor','Text Editor (CodeMirror 6)'],
  'document-editor':['Document Editor','Document Editor (Tiptap)'],
  spreadsheet:['Spreadsheet','Spreadsheet (Jspreadsheet CE + SheetJS CE)'],
  'data-explorer':['Data Explorer (Perspective)','Data Explorer (Perspective + DuckDB)','Data Explorer'],
  'pdf-viewer':['PDF Viewer','PDF Viewer (PDF.js)'],
  notebook:['Python Notebook — Browser','Python Notebook (JupyterLite + Pyodide)','Python Notebook'],
  'arduino-simulator':['Arduino Simulator','Arduino Simulator (AVR8js)'],
  'pico-simulator':['Pico Simulator','Pico Simulator (RP2040js)'],
  'analog-workbench':['Analog Workbench','Analog Workbench'],
  circuitjs:['Circuit Simulator','Circuit Simulator (CircuitJS)'],
  jsketcher:['jSketcher','CAD Modeler (JSketcher inspired)'],
  'electronics-design':['Electronics Design','Electronics Design (designElectronics)'],
  'digital-logic':['Digital Logic','Digital Logic Simulator (DigitalJS)'],
  'embroidery-studio':['Embroidery Studio','Embroidery Studio (StitchFoundry)'],
  'stitch-converter':['Stitch Converter','Stitch Converter (tsembroidery)'],
  'image-editor':['Image Editor','Image Editor (Filerobot)'],
  'diagrams-net':['diagrams.net','Diagram Editor (diagrams.net)'],
  excalidraw:['Excalidraw','Sketch Board (Excalidraw)'],
  'svg-editor':['SVG-edit','Vector Editor (SVG-Edit)','SVG-Edit'],
  'kiri-moto':['Kiri:Moto','Fabrication Studio (Kiri:Moto)'],
  'mesh-tool':['Mesh:Tool','Mesh Editor (Mesh:Tool)'],
  'gcode-preview':['G-code Preview','G-code Viewer (G-code Preview)'],
  replicad:['Replicad','Primitive 3D Modeler (Replicad)'],
  'audio-editor':['Audio Editor','Audio Editor (AudioMass)']
});
const applicationMenuLabels=new Map(Object.values(applicationDisplayNames).map(([menu,label])=>[menu,label]));
// Bind labels only to the static catalog entries, never similarly named personal apps.
const applicationMenuNames=new WeakMap();
const applicationMenuItems=new WeakSet();
indexApplicationMenu(desktopMenu);

const guestSignInApps=new Set([...(globalThis.CODI_VIEWER_PROFILE?.edition==='cardboard'?['cardboard-studio','account-management']:[]),'ai-chat','open-webui','assistant','image-studio','gpu-text','ledger']);
const signedInMenuApps=new Set(['cardboard-studio','qcodex','motion-studio','moodle','turnover','mailcraft','open-webui','ai-chat','assistant','account-management','webos-chat','remote-desktop']);
function visibleMenuEntries(entries, signedIn) {
  const visible=[];
  for(const entry of entries) {
    if(entry.children) {
      const children=visibleMenuEntries(entry.children,signedIn);
      if(children.length)visible.push({...entry,children});
    } else {
      const id=applicationIds[entry.name];
      if(previewEnabled(id)&&(signedIn||!signedInMenuApps.has(id)||guestSignInApps.has(id)))visible.push(entry);
    }
  }
  return visible;
}
function applicationName(app,fallback=app){return applicationDisplayNames[app]?.[1]||fallback;}
function displayedWindowTitle(w){
  if(w.previousGuestRevision&&w.previousGuestRevision===w.launchContext?.acceptedRevision){
    return 'Previous version — '+w.title;
  }
  if((w.app==='weather'||w.app==='weather-maps')&&w.placeLabel)return w.placeLabel+' — '+applicationName(w.app);
  if(w.app==='files' && w.filesFolder)return w.filesFolder+' — '+applicationName('files','Files');
  if(w.catalogTitle)return w.catalogTitle+' — '+applicationName(w.app,accountDocumentNames[w.app]);
  const entry=applicationDisplayNames[w.app];if(!entry)return w.title;
  const [menu,label,...aliases]=entry,oldNames=[menu,label,...aliases];
  if(oldNames.includes(w.title))return label;
  for(const name of oldNames){const suffix=' — '+name;if(w.title.endsWith(suffix))return w.title.slice(0,-suffix.length)+' — '+label;}
  return w.title+' — '+label;
}
function initialWindows(){return [];}
const windowRect=w=>({x:w.x,y:w.y,w:w.w,h:w.h});
const compactDesktop=width=>width<=720||(matchMedia('(pointer:coarse)').matches&&width<1024);
const phoneDesktop=width=>width<600||(width<1024&&matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600);
function windowHasChanges(w){return !!(w.microduck?.dirty||w.calculator?.saving||w.editor?.dirty||w.imageEditor?.dirty||w.documentEditor?.dirty||w.dataExplorer?.dirty||w.spreadsheet?.dirty||(w.audioEditor?.dirty||w.audioEditor?.hasChanges?.())||w.fallingBlocks?.dirty||w.owlCompanion?.dirty||w.physicsPlayground?.dirty||w.snakeGarden?.dirty||w.clockworkRoom?.dirty||w.chessStudy?.dirty||w.solitaire?.dirty||w.skyCourier?.dirty||w.marbleWorks?.dirty||w.stackBalance?.dirty||w.crystalDefense?.dirty||w.droneCircuit?.dirty||w.reactiveControlDesk?.dirty||w.storyCards?.dirty||w.expressionPuppet?.dirty||w.rhythmGarden?.dirty||w.lanternLeap?.dirty||w.gardenDefense?.dirty||w.pocketRally?.dirty||w.slingTargets?.dirty||w.gravityPinball?.dirty||w.kineticRelay?.dirty||w.tabletopBotArena?.dirty||w.pocketGolf?.dirty||w.targetGarden?.dirty||w.orbitalCourier?.dirty||w.clockworkQuest?.dirty||w.memoryGarden?.dirty||w.replicad?.dirty||w.gridTools?.dirty||w.logic?.dirty||w.jsketcher?.hasChanges?.()||w.analogWorkbench?.hasChanges?.()||w.circuitjs?.hasChanges?.()||w.electronicsDesign?.dirty||w.arduinoSketch?.dirty||w.arduinoSimulator?.saving||w.picoSimulator?.hasChanges?.()||w.stitchConverter?.dirty||w.embroideryStudio?.dirty||w.excalidraw?.dirty||w.svgEditor?.dirty||w.diagramsNet?.dirty||w.notebook?.dirty||w.browserDownloadState?.dirty);}

// Built-in Games and their five category illustrations.
const gameMenuArtwork = Object.freeze({
  categories: new Map([
    ['Learning & Strategy', 'learning'],
    ['Arcade games', 'arcade'],
    ['Physics games (XR planned)', 'physics'],
    ['World games (XR planned)', 'world'],
    ['Interactive games', 'interactive']
  ]),
  games: new Set([
    'math-path','fraction-farm','word-weaver','rule-detective','market-math','pocket-conquest','tile-islands',
    'falling-blocks','chess-study','solitaire','sky-courier','snake-garden','lantern-leap','garden-defense','pocket-rally',
    'microduck','physics-playground','marble-works','stack-balance','sling-targets','gravity-pinball','kinetic-relay','tabletop-bot-arena',
    'clockwork-room','crystal-defense','drone-circuit','pocket-golf','target-garden','orbital-courier','clockwork-quest',
    'owl-companion','reactive-control-desk','story-cards','expression-puppet','rhythm-garden','memory-garden'
  ]),
  folder: '/assets/desktop/game-menus/2609bfb6ce7f88a467abfefa280a61d27071fd3dd41b5f77d86d692d3c5de7cc/'
});
// Catalog IDs are deliberately independent of the visible label. Only leaves
// indexed from desktopMenu can use this artwork. Account apps keep their icons.
const applicationMenuArtwork = Object.freeze({
  ids: new Set([
    // Management
    'turnover', 'field-service', 'property-management', 'asset-register', 'fleet', 'inventory',
    'childcare', 'contracts', 'crm', 'help-desk', 'legal-case-management', 'accounting',
    'cap-table', 'expenses', 'invoicing', 'point-of-sale', 'hiring', 'projectcraft',
    'shifts', 'time-tracking', 'data-explorer', 'metriccraft', 'records', 'surveys',
    'town-clerk', 'workspace-wiki',
    // Education
    'moodle',
    // Office
    'ai-chat', 'assistant', 'deckcraft', 'designcraft', 'document-editor', 'gridcraft',
    'lovecraft', 'mailcraft', 'matcraft', 'notecraft', 'open-webui', 'pdf-viewer',
    'pdfcraft', 'prosecraft', 'scriobh', 'spreadsheet', 'text', 'textcraft',
    'wordcraft',
    // Weather & Maps
    'earthcraft', 'weather', 'weather-maps',
    // Learning
    'i-success',
    // Programming
    'riscv-rust', 'drakon-python', 'drakon-javascript', 'drakon-bash', 'mathcraft', 'mathcraft2',
    'terminal', 'terminal-arm64', 'qcodex', 'linux-x11-arm64', 'notebook',
    // Electronics
    'esp32sim', 'softfpga', 'analog-workbench', 'circuit-lab', 'hdl-workbench', 'pcbcraft',
    'arduino-simulator', 'pico-simulator', 'circuitjs', 'electronics-design', 'digital-logic',
    // Crafts
    'sewing-pattern-drafter', 'fashioncraft', 'embroidery-studio', 'stitch-converter',
    // Public Safety
    'custody-management', 'vehicle-registry', 'public-safety-portal', 'police-dispatch', 'police-records',
    // 3D
    'scene-viewer', 'splat-studio', 'robot-workbench',
    // Graphics
    'fontcraft', 'image-studio', 'procraft', 'pixelcraft', 'chromaforge', 'firecraft',
    'oxybrush', 'humanmotioncraft', 'tracedraw', 'subcraft', 'paintcraft', 'paint-rs',
    'clothcraft', 'photocraft', 'vectorcraft', 'figcraft', 'lightcraft',
    // Animation & Video
    'motion-studio', 'picasso-suite', 'align', 'anicraft', 'filmcraft', 'effectcraft',
    // CAD
    'cardboard-studio', 'chiralcraft', 'opencadstudio', 'cadcraft', 'solidcraft', 'sketchcraft',
    'fieldcraft',
    // Materials & Textures
    'texturecraft', 'materialcraft',
    // Diagramming
    'diacraft', 'image-editor', 'diagrams-net', 'excalidraw', 'svg-editor',
    // 3D Printing
    'kiri-moto', 'mesh-tool', 'gcode-preview', 'replicad', 'jsketcher',
    // Audio Tools
    'freedawm', 'suhina', 'retake', 'pro-wave', 'oxiguitar', 'guitarcraft',
    'mixstudio', 'lemon-studio', 'honeydew', 'transit', 'narrator', 'soundcraft',
    'audio-editor', 'cuepool',
    // System Tools
    'account-management', 'ledger', 'gpu-text', 'remote-desktop', 'rustirc', 'webos-chat',
    'gpu-monitor', 'files', 'calculator',
    // Help & Support
    'help', 'support'
  ]),
  folder: '/assets/desktop/app-menus/6d9dc25cbff79c6af39c5372a17ec419568795ad95ae9194e6e453c34066e6df/'
});

function addApplicationMenuArtwork(row, glyph, app, entry, mobile) {
  if (row.disabled || entry.children || entry.action || !applicationMenuItems.has(entry)) return;
  if (!applicationMenuArtwork.ids.has(app)) return;
  showMenuArtwork(row, glyph, app, applicationMenuArtwork.folder, 'app', mobile, false);
}

function addGameMenuArtwork(row, glyph, app, parent, entry, mobile) {
  if (entry.action) return;
  const {games, categories, folder} = gameMenuArtwork;
  const id = entry.children
    ? parent === 'Games' && categories.get(entry.name)
    : categories.has(parent) && games.has(app) && app;
  if (id) showMenuArtwork(row, glyph, id, folder, 'game', mobile, !!entry.children);
}

function showMenuArtwork(row, glyph, id, folder, kind, mobile, category) {
  const game = kind === 'game';
  const small = mobile && innerWidth < 368;
  const picture = make('img',kind+'-menu-art');
  picture.alt = '';
  picture.setAttribute('aria-hidden','true');
  picture.draggable = false;
  picture.decoding = 'async';
  if (game) {
    picture.width = small ? 66 : mobile ? 86 : 75;
    picture.height = small ? 44 : mobile ? 54 : 48;
  } else {
    picture.width = small ? 57 : mobile ? 69 : 60;
    picture.height = small ? 38 : mobile ? 46 : 40;
    row.querySelector('.arrow').hidden = true;
    row.querySelector('.row-text').style.overflowWrap = 'anywhere';
  }
  Object.assign(picture.style,{
    borderRadius:'4px', objectFit:'cover', objectPosition:game?'68% 50%':'center', flex:'none',
    boxShadow:'0 0 0 1px #8397a66b', pointerEvents:'none', opacity:row.disabled?'.66':'1'
  });
  row.style.paddingBlock = game || mobile ? '4px' : '3px';
  row.style.columnGap = small ? '8px' : '10px';
  row.dataset[kind+'Art'] = id;
  picture.onerror = () => {
    dismiss();
    picture.replaceWith(glyph);
  };
  glyph.replaceWith(picture);
  picture.src = folder + 'thumbs/' + id + '.webp';

  // Menu rows stay single-click launchers. Keep the preview outside every pane
  // and request a larger painting only on a sustained hover or keyboard focus.
  let timer, large, pane;
  function dismiss() {
    clearTimeout(timer);
    pane?.removeEventListener('scroll',dismiss);
    large?.remove();
    large = null;
  }
  if (mobile || category || row.disabled || !('showPopover' in picture)) return;
  function eligible() {
    return picture.isConnected && row.matches(':hover,:focus-visible');
  }
  function leftEdge() {
    // Help and Support can be hovered while a submenu is still open.
    const menus = pane.parentElement.querySelectorAll('.menu-pane');
    return Math.min(...Array.from(menus, menu => menu.getBoundingClientRect().left));
  }
  function preview(e) {
    if (e.pointerType === 'touch') return;
    dismiss();
    pane = row.closest('.menu-pane');
    timer = setTimeout(() => {
      if (!eligible()) return;
      const width = Math.min(478, Math.floor(leftEdge() - 28), Math.floor(innerHeight * .77));
      if (width < 226) return;
      const frame = make('img',kind+'-menu-preview');
      frame.popover = 'manual';
      frame.alt = '';
      frame.setAttribute('aria-hidden','true');
      frame.draggable = false;
      frame.onload = () => {
        if (large !== frame || !eligible()) return;
        const rect = row.getBoundingClientRect();
        const height = Math.round(frame.naturalHeight * width / frame.naturalWidth);
        const left = leftEdge();
        if (left < width + 24 || height > innerHeight - 24) return;
        const top = Math.max(12,Math.min(innerHeight-height-12,rect.top+(rect.height-height)/2));
        Object.assign(frame.style,{
          position:'fixed',inset:'auto',left:(left-width-12)+'px',top:top+'px',
          margin:'0',padding:'0',width:width+'px',height:height+'px',pointerEvents:'none',
          border:'1px solid #93a4b6',borderRadius:'7px',boxShadow:'0 8px 26px #0006'
        });
        row.append(frame);
        frame.showPopover();
      };
      pane?.addEventListener('scroll',dismiss,{passive:true});
      large = frame;
      frame.src = folder + 'covers/' + id + '.webp';
    },220);
  }
  row.addEventListener('pointerenter',preview);
  row.addEventListener('focus',preview);
  row.addEventListener('blur',dismiss);
  row.addEventListener('pointerleave',dismiss);
  row.addEventListener('pointerdown',dismiss);
}

class Desktop {
  constructor(parent, config, label, state) {
    this.baseConfig = {...config};this.config={...config}; this.windows = state?.windows || initialWindows(); this.current=state?.current || 0;this.active=state?.active ?? null;
    this.initialPins=state?.pins ?? null;this.menuPath=[]; this.menu=state?.menu || null; this.nextId=Math.max(10,...this.windows.map(w=>w.id))+1;
    this.root=make('div','desktop');this.root.dataset.screen=label;
    this.spacer=make('div','screen-spacer');this.spacer.append(this.root);
    this.viewport=make('div','viewport');this.viewport.append(this.spacer);parent.append(this.viewport);
    this.root.addEventListener('click',e=>{if(e.target===this.root){this.closePopups();this.active=null;this.render();}});
    this.root.addEventListener('pointerdown',e=>{if(!e.target.closest('.popup,.popup-backdrop,.window-layout')&&!e.target.closest('.panel'))this.closePopups();});
    this.root.addEventListener('keydown',e=>{
      if(e.key!=='Escape')return;
      const restoreLauncher=this.menu&&e.target.closest('.menu-pane');
      const layoutAnchor=e.target.closest('.window-layout-popup')?$('.window-layout[aria-expanded=true]',this.root):null;
      this.closePopups();
      this.render();
      layoutAnchor?.focus({preventScroll:true});
      if(restoreLauncher)$('.app-menu-button',this.root)?.focus();
    });
    this.observer=new ResizeObserver(()=>this.scale());this.observer.observe(this.viewport);
    this.render();
  }
  dispose(){this.observer.disconnect();}
  get isCardboardDesktop(){return globalThis.CODI_VIEWER_PROFILE?.edition==='cardboard';}
  layoutKey(owner){return JSON.stringify([this.isCardboardDesktop?'cardboard-window-layout/1':'codi-window-layout/1',identityConfig?.identity?.issuer||location.origin,owner]);}
  saveLayout(){const owner=signedInSubject();if(!owner||this.layoutOwner!==owner)return true;try{const windows=this.windows.filter(w=>accountWindow(w)&&w.app!=='qcodex'&&!w.previewBytes&&!isAccountApp(w.app)&&w.launchContext?.storage!=='guest').slice(0,64).map(w=>{const saved=w.documentEditor||w.spreadsheet||w.editor||w.imageEditor||w.audioEditor||w.excalidraw||w.svgEditor||w.diagramsNet||w.replicad||w.logic||w.jsketcher||w.analogWorkbench||w.circuitjs||w.electronicsDesign||w.arduinoSimulator||w.picoSimulator||w.stitchConverter||w.embroideryStudio||w.notebook;const path=saved?.version&&typeof saved.path==='string'?saved.path:w.launchContext?.path,rect=w.desktopRect||windowRect(w),restore=w.desktopRect?w.desktopRestore:w.restore;return {id:w.id,app:w.app,title:w.title,workspace:w.workspace,x:rect.x,y:rect.y,w:rect.w,h:rect.h,minimized:!!w.minimized,rolled:!!w.rolled,restore:restore||undefined,tileSide:w.tileSide||undefined,tileSlot:Number.isInteger(w.tileSlot)?w.tileSlot:undefined,path,storage:w.launchContext?.storage,sha256:w.launchContext?.sha256,mirrorVersion:w.app==='audio-editor'&&w.launchContext?.storage==='mirror'?w.launchContext.mirrorVersion:undefined,textDraftId:w.app==='text'?w.textDraftId:undefined,wordcraftDraftId:w.app==='wordcraft'?w.wordcraftDraftId:undefined,pdfcraftDraftId:w.app==='pdfcraft'?w.pdfcraftDraftId:undefined,gridcraftDraftId:w.app==='gridcraft'?w.gridcraftDraftId:undefined,deckcraftDraftId:w.app==='deckcraft'?w.deckcraftDraftId:undefined,wordcraftRecoveryAsCopy:w.app==='wordcraft'&&w.wordcraftRecoveryAsCopy?true:undefined,pdfcraftRecoveryAsCopy:w.app==='pdfcraft'&&w.pdfcraftRecoveryAsCopy?true:undefined,gridcraftRecoveryAsCopy:w.app==='gridcraft'&&w.gridcraftRecoveryAsCopy?true:undefined,deckcraftRecoveryAsCopy:w.app==='deckcraft'&&w.deckcraftRecoveryAsCopy?true:undefined,...(layerAccountApps.includes(w.app)?{[w.app+'DraftId']:w[w.app+'DraftId'],[w.app+'RecoveryAsCopy']:w[w.app+'RecoveryAsCopy']===true||undefined}:{})};});localStorage.setItem(this.layoutKey(owner),JSON.stringify({version:1,current:this.current,active:this.active,windows}));return true;}catch(error){console.warn('Could not save window layout:',error.message);return false;}}
  restoreLayout(){const owner=signedInSubject();if(!owner||this.layoutOwner===owner)return;this.layoutOwner=owner;this.windows=[];this.current=0;this.active=null;try{const raw=localStorage.getItem(this.layoutKey(owner));if(!raw||raw.length>65536)return;const data=JSON.parse(raw),allowed=new Set([...['mailcraft', 'account-management', 'ledger', 'gpu-text', 'image-studio'].filter(enabledApp),...(enabledApp('metriccraft')?['metriccraft']:[]),...(enabledApp('projectcraft')?['projectcraft']:[]),...(enabledApp('riscv-rust')?['riscv-rust']:[]),...(enabledApp('esp32sim')?['esp32sim']:[]),...(enabledApp('softfpga')?['softfpga']:[]),...(enabledApp('circuit-lab')?['circuit-lab']:[]),...(enabledApp('opencadstudio')?['opencadstudio']:[]),...(enabledApp('picasso-suite')?['picasso-suite']:[]),...(enabledApp('align')?['align']:[]),...(enabledApp('earthcraft')?['earthcraft']:[]),...(enabledApp('textcraft')?['textcraft']:[]),...(enabledApp('suhina')?['suhina']:[]),...(enabledApp('retake')?['retake']:[]),...(enabledApp('pro-wave')?['pro-wave']:[]),...(enabledApp('oxiguitar')?['oxiguitar']:[]),...(enabledApp('guitarcraft')?['guitarcraft']:[]),...(enabledApp('mixstudio')?['mixstudio']:[]),...(enabledApp('lemon-studio')?['lemon-studio']:[]),...(enabledApp('honeydew')?['honeydew']:[]),...(enabledApp('procraft')?['procraft']:[]),...(enabledApp('pixelcraft')?['pixelcraft']:[]),...(enabledApp('chromaforge')?['chromaforge']:[]),...(enabledApp('firecraft')?['firecraft']:[]),...(enabledApp('oxybrush')?['oxybrush']:[]),...(enabledApp('humanmotioncraft')?['humanmotioncraft']:[]),...(enabledApp('hdl-workbench')?['hdl-workbench']:[]),...(enabledApp('tracedraw')?['tracedraw']:[]),...(enabledApp('scriobh')?['scriobh']:[]),...(enabledApp('mathcraft2')?['mathcraft2']:[]),...(enabledApp('subcraft')?['subcraft']:[]),...(enabledApp('transit')?['transit']:[]),...(enabledApp('paintcraft')?['paintcraft']:[]),...(enabledApp('paint-rs')?['paint-rs']:[]),...(enabledApp('cuepool')?['cuepool']:[]),...(enabledApp('matcraft')?['matcraft']:[]),...integratedEditors.map(([id])=>id).filter(enabledApp),...(enabledApp('clothcraft')?['clothcraft']:[]),...(enabledApp('notecraft')?['notecraft']:[]),...(enabledApp('i-success')?['i-success']:[]),...(enabledApp('narrator')?['narrator']:[]),...Object.keys(drakonApps).filter(enabledApp),...Object.keys(learningGames).filter(enabledApp),...(enabledApp('mathcraft')?['mathcraft']:[]),'weather','weather-maps','wordcraft','pdfcraft','gridcraft','deckcraft',...layerAccountApps.filter(enabledApp),'microduck','terminal','files','browser','text','document-editor','spreadsheet','data-explorer','pdf-viewer','image-editor','calculator','help','audio-editor','gcode-preview','kiri-moto','mesh-tool','excalidraw','svg-editor','replicad','diagrams-net','notebook','arduino-simulator','pico-simulator','analog-workbench','circuitjs','jsketcher','electronics-design','digital-logic','embroidery-studio','stitch-converter','falling-blocks','owl-companion','physics-playground','snake-garden','clockwork-room','chess-study','solitaire','sky-courier','marble-works','stack-balance','crystal-defense','drone-circuit','reactive-control-desk','story-cards','expression-puppet','rhythm-garden','lantern-leap','garden-defense','pocket-rally','sling-targets','gravity-pinball','kinetic-relay','tabletop-bot-arena','pocket-golf','target-garden','orbital-courier','clockwork-quest','memory-garden']);if(data?.version!==1||!Array.isArray(data.windows)||data.windows.length>64)return;const seen=new Set();for(const v of data.windows){if(!v||!allowed.has(v.app)||!Number.isSafeInteger(v.id)||v.id<1||seen.has(v.id)||![v.x,v.y,v.w,v.h,v.workspace].every(Number.isFinite))continue;seen.add(v.id);const win={id:v.id,app:v.app,title:typeof v.title==='string'?v.title.slice(0,256):v.app,workspace:Math.max(0,Math.min(2,Math.floor(v.workspace))),x:v.x,y:v.y,w:Math.max(300,Math.min(4000,v.w)),h:Math.max(150,Math.min(4000,v.h)),minimized:!!v.minimized,rolled:!!v.rolled};if(['left','right','top','bottom'].includes(v.tileSide))win.tileSide=v.tileSide;if(Number.isInteger(v.tileSlot)&&v.tileSlot>=0&&v.tileSlot<4){win.tileSlot=v.tileSlot;delete win.tileSide;}if(v.restore&&[v.restore.x,v.restore.y,v.restore.w,v.restore.h].every(Number.isFinite)&&v.restore.w>0&&v.restore.h>0)win.restore={x:v.restore.x,y:v.restore.y,w:Math.min(4000,v.restore.w),h:Math.min(4000,v.restore.h)};if(v.storage==='account'&&typeof v.path==='string'&&!v.path.startsWith('/')&&v.path.length<=2048){win.launchContext=Object.freeze({version:1,storage:'account',path:v.path,sha256:v.sha256,owner,...(Object.hasOwn(accountDocumentNames,v.app)?{restore:true}:{})});win.ownerSub=owner;}else if(typeof v.path==='string'&&v.path.startsWith('/')&&v.path.length<=2048){win.launchContext=Object.freeze({version:1,storage:'mirror',path:v.path,owner,...(v.app==='audio-editor'&&v.storage==='mirror'&&/^[0-9a-f]{64}$/.test(v.sha256)&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v.mirrorVersion)?{sha256:v.sha256,mirrorVersion:v.mirrorVersion}:{}),...(['notebook','replicad','embroidery-studio'].includes(v.app)&&/^[0-9a-f]{64}$/.test(v.sha256)?{sha256:v.sha256}:{})});win.ownerSub=owner;}if(v.app==='text'&&typeof v.textDraftId==='string'&&/^[0-9a-f-]{36}$/.test(v.textDraftId))win.textDraftId=v.textDraftId;if(v.app==='wordcraft'&&typeof v.wordcraftDraftId==='string'&&/^[0-9a-f-]{36}$/.test(v.wordcraftDraftId))win.wordcraftDraftId=v.wordcraftDraftId;if(v.app==='pdfcraft'&&typeof v.pdfcraftDraftId==='string'&&/^[0-9a-f-]{36}$/.test(v.pdfcraftDraftId))win.pdfcraftDraftId=v.pdfcraftDraftId;if(v.app==='gridcraft'&&typeof v.gridcraftDraftId==='string'&&/^[0-9a-f-]{36}$/.test(v.gridcraftDraftId))win.gridcraftDraftId=v.gridcraftDraftId;if(v.app==='gridcraft'&&v.gridcraftRecoveryAsCopy===true)win.gridcraftRecoveryAsCopy=true;if(v.app==='deckcraft'&&typeof v.deckcraftDraftId==='string'&&/^[0-9a-f-]{36}$/.test(v.deckcraftDraftId))win.deckcraftDraftId=v.deckcraftDraftId;if(v.app==='deckcraft'&&v.deckcraftRecoveryAsCopy===true)win.deckcraftRecoveryAsCopy=true;if(layerAccountApps.includes(v.app)){const draft=v.app+'DraftId',copy=v.app+'RecoveryAsCopy';if(typeof v[draft]==='string'&&/^[0-9a-f-]{36}$/.test(v[draft]))win[draft]=v[draft];if(v[copy]===true)win[copy]=true;}if(v.app==='wordcraft'&&v.wordcraftRecoveryAsCopy===true)win.wordcraftRecoveryAsCopy=true;if(v.app==='pdfcraft'&&v.pdfcraftRecoveryAsCopy===true)win.pdfcraftRecoveryAsCopy=true;
      // Registered windows rebind to the current subject before their app mounts.
      // The persisted layout has no trusted session fields.
      if (['cardboard-studio','moodle','open-webui','ai-chat','assistant','turnover','town-clerk','motion-studio','mailcraft','account-management','ledger','gpu-text','image-studio'].includes(win.app)) win.ownerSub = owner;
      if(!this.isCardboardDesktop||enabledApp(win.app))this.windows.push(win);
    }
    this.current=Math.max(0,Math.min(2,Math.floor(data.current)||0));this.active=seen.has(data.active)?data.active:null;this.nextId=Math.max(10,...seen)+1;}catch(error){console.warn('Could not restore window layout:',error.message);}}
  get pins(){return (panelPins?.pins(this.current)??this.initialPins??defaultPanelPins).filter(app=>availableApplication(app)&&(!this.isCardboardDesktop||(enabledApp(app)&&(signedInSubject()||!signedInMenuApps.has(app)))));}
  panelWidth(){return this.mobile?52:72;}
  workWidth(){return Math.max(1,this.viewport.clientWidth-(this.phoneApp?0:this.panelWidth()));}
  largeWorkspace(){return this.viewport.clientWidth>1920&&this.viewport.clientHeight>1080;}
  scale() {
    const width=this.viewport.clientWidth,height=this.viewport.clientHeight;
    if(compactDesktop(width)!==this.mobile||phoneDesktop(width)!==this.singleApp){this.render();return;}
    resolution=[width,height];this.scaleFactor=1;
    this.root.style.width=width+'px';this.root.style.height=height+'px';this.root.style.transform='none';
    this.spacer.style.width=width+'px';this.spacer.style.height=height+'px';
    for(const w of this.windows){
      this.fitWindow(w);
      const el=this.root.querySelector('[data-window="'+w.id+'"]');
      if(!el)continue;
      Object.assign(el.style,{left:w.x+'px',top:w.y+'px',width:w.w+'px',height:(!this.singleApp&&w.rolled?this.config.titleHeight:w.h)+'px'});
      const layout=el.querySelector('.window-layout');
      layout.hidden=this.singleApp||width<this.panelWidth()+300||height<300;
      if(layout.hidden&&layout.getAttribute('aria-expanded')==='true')this.closePopups();
      el.querySelector('.resize-handle').tabIndex=this.singleApp||w.rolled?-1:0;
      const maximize=el.querySelector('.window-maximize');
      const maximizeLabel=w.restore?'Restore':'Maximize';
      if(maximize.title!==maximizeLabel){
        maximize.setAttribute('aria-label',maximizeLabel);
        maximize.title=maximizeLabel;
      }
    }
    this.root.querySelectorAll('.mini-window').forEach(el=>{const w=this.windows.find(w=>w.id===Number(el.dataset.windowId));if(w)Object.assign(el.style,{left:100*w.x/this.workWidth()+'%',top:100*w.y/height+'%',width:100*w.w/this.workWidth()+'%',height:100*w.h/height+'%'});});
    this.root.querySelectorAll('.popup').forEach(p=>this.positionPopup(p,parseFloat(p.style.left)||0,parseFloat(p.style.top)||0));
  }
  updateLayout(){
    const mobile=compactDesktop(this.viewport.clientWidth);
    this.singleApp=phoneDesktop(this.viewport.clientWidth);
    this.mobile=mobile;
    this.config={...this.baseConfig,...(mobile?{panelHeight:48,iconSize:24,panelFontSize:16,menuRowHeight:44,menuFontSize:16,titleHeight:48,controlWidth:44,titleFontSize:14,titleIconSize:24,controlGlyphSize:20}:{})};
    this.root.classList.toggle('compact-desktop',mobile);
    this.root.classList.toggle('single-app-phone',this.singleApp);
  }
  fitWindow(w){
    const width=this.workWidth(),height=this.viewport.clientHeight,top=0;
    // Keep the preferred bounds when a compact viewport temporarily clips a window.
    if(this.mobile&&!w.desktopRect){
      w.desktopRect=windowRect(w);
      w.desktopRestore=w.restore;
    }
    if(w.desktopRect){
      Object.assign(w,w.desktopRect);
      if(!this.mobile){delete w.desktopRect;delete w.desktopRestore;}
    }
    if(this.singleApp && (w.app!=='analog-workbench' || w.restore)){
      Object.assign(w,{x:0,y:0,w:this.viewport.clientWidth,h:Math.max(1,height)});
    }
    else if(w.restore){Object.assign(w,{x:0,y:top,w:width,h:Math.max(1,height-top)});}
    else if(Number.isInteger(w.tileSlot)){const right=w.tileSlot%2===1,split=Math.floor(width/2),quarter=this.largeWorkspace(),middle=Math.floor(height/2),bottom=quarter&&w.tileSlot>=2;Object.assign(w,{x:right?split:0,y:bottom?middle:top,w:right?width-split:split,h:quarter?(bottom?height-middle:middle):height});}
    else if(w.tileSide){
      const across=w.tileSide==='left'||w.tileSide==='right';
      const split=Math.floor((across?width:height)/2);
      const second=w.tileSide==='right'||w.tileSide==='bottom';
      if(across&&split>=300){
        Object.assign(w,{x:second?split:0,y:top,w:second?width-split:split,h:height});
      }else if(!across&&split>=150){
        Object.assign(w,{x:0,y:second?split:top,w:width,h:second?height-split:split});
      }else{
        Object.assign(w,{x:0,y:top,w:width,h:height});
      }
    }
    w.w=Math.min(w.w,Math.max(1,width));w.h=Math.min(w.h,Math.max(this.config.titleHeight,height-top));
    w.x=Math.max(0,Math.min(w.x,width-w.w));w.y=Math.max(top,Math.min(w.y,height-w.h));
  }
  toggleMaximize(w){
    delete w.desktopRect;
    if(w.restore){
      Object.assign(w,w.restore);
      delete w.restore;
    }else{
      w.restore=windowRect(w);
    }
  }
  closePopups(){
    // A successful sign-in installs the account before dismissing its form.
    if(pendingWebUI && !signedInSubject() && this.root.querySelector('.account-popup form'))clearLinkedWebUI();
    this.menu=null;this.menuPath=[];
    this.root.querySelectorAll('.popup,.popup-backdrop').forEach(n=>n.remove());
    $('.app-menu-button',this.root)?.setAttribute('aria-expanded','false');
    $('.window-layout[aria-expanded=true]',this.root)?.setAttribute('aria-expanded','false');
  }
  popupBackdrop(){if(this.mobile&&!this.root.querySelector('.popup-backdrop'))this.root.append(button('Close menu',()=>this.closePopups(),'popup-backdrop'));}
  render() {
    const wasMobile=this.mobile;this.updateLayout();const c=this.config;
    this.current=Math.min(this.current,c.workspaceCount-1);
    this.windows.forEach(w=>{w.workspace=Math.min(w.workspace,c.workspaceCount-1);});
    const visible=this.windows.filter(w=>w.workspace===this.current&&!w.minimized&&accountWindow(w));
    if(this.singleApp&&!visible.some(w=>w.id===this.active))this.active=null;
    else if(!this.singleApp&&(this.windows.some(w=>w.id===this.active&&!accountWindow(w))||
      (this.mobile&&!visible.some(w=>w.id===this.active))))this.active=visible.at(-1)?.id??null;
    this.phoneApp=this.singleApp&&this.active!==null;
    const keepMenu=!this.phoneApp&&!!this.menu&&wasMobile===this.mobile&&!!this.root.querySelector('.menu-pane');
    if(this.phoneApp&&this.menu)this.closePopups();
    const fileGateway=typeof serverFilesAvailable==='function'&&serverFilesAvailable();
    let layoutPopup=$('.window-layout-popup',this.root);
    if(layoutPopup&&(this.singleApp||wasMobile!==this.mobile||!visible.some(w=>w.id===Number(layoutPopup.dataset.windowId)))){
      this.closePopups();
      layoutPopup=null;
    }
    const switcher=$('.window-switcher',this.root);
    const keepSwitcher=switcher&&!this.phoneApp&&wasMobile===this.mobile&&switcher.stillApplies();
    // Keep app DOM, drafts and cursor positions while rebuilding desktop chrome.
    for(const child of [...this.root.children]){
      if(child.matches('.window')||keepMenu&&child.matches('.menu-pane,.popup-backdrop'))continue;
      if(child===layoutPopup||keepSwitcher&&child===switcher)continue;
      if((layoutPopup||keepSwitcher)&&child.matches('.popup-backdrop'))continue;
      child.remove();
    }
    for(const win of this.root.querySelectorAll('.window'))if(!this.windows.some(w=>w.id===Number(win.dataset.window)&&accountWindow(w))){disposePublicAppView(win);win.remove();}
    this.root.classList.toggle('hitboxes',hitboxes);
    this.root.classList.toggle('panel-labels-bold',c.panelLabelsBold);
    const vars={'panel-height':c.panelHeight,'panel-width':this.panelWidth(),'icon-size':c.iconSize,'panel-font':c.panelFontSize,
      'workspace-width':c.workspaceWidth,'menu-row':c.menuRowHeight,'menu-font':c.menuFontSize,
      'title-height':c.titleHeight,'control-width':c.controlWidth,'title-font':c.titleFontSize,
      'title-icon-size':c.titleIconSize,'control-glyph-size':c.controlGlyphSize};
    for(const [key,value] of Object.entries(vars))this.root.style.setProperty('--'+key,value+'px');
    this.appIdentity=signedInSubject();
    if(!this.phoneApp)this.renderPanel();
    for(const w of this.windows){
      if(!accountWindow(w))continue;
      let win=this.root.querySelector('[data-window="'+w.id+'"]');
      const changed=win&&(win.editorState!==w.editor||(w.app==='files'&&(win.fileGateway!==fileGateway||win.fileOwner!==signedInSubject())));
      if(changed){disposePublicAppView(win,'View replaced');win.remove();win=null;}
      if(!win){this.renderWindow(w);win=this.root.querySelector('[data-window="'+w.id+'"]');win.editorState=w.editor;win.fileGateway=fileGateway;win.fileStorage=w.storage||'guest';win.fileOwner=signedInSubject();}
      // Retire guarded offers even after minimize/restore or workspace A → B → A.
      if(typeof recordReviewVisibility==='function')recordReviewVisibility(this,w);
      win.hidden=w.workspace!==this.current||!!w.minimized||(this.singleApp&&this.active!==w.id);
      const caption=win.querySelector('.window-caption');
      const control=caption?.querySelector('[data-location-control]');
      if(this.phoneApp && !control)caption?.insertBefore(locationControl(true),caption.querySelector('.window-controls'));
      else if(!this.phoneApp)control?.remove();
      if(previewApps.has(w.app))win.inert=!previewEnabled(w.app);
      this.setWindowFocus(win,this.active===w.id);
      win.classList.toggle('rolled',!this.singleApp&&!!w.rolled);
      win.querySelector('.caption-text').textContent=displayedWindowTitle(w);win.setAttribute('aria-label',displayedWindowTitle(w));
      const roll=win.querySelector('.window-controls button');roll.setAttribute('aria-label',w.rolled?'Unroll':'Roll up');roll.title=w.rolled?'Unroll':'Roll up';
      roll.querySelector('path').setAttribute('d',w.rolled?'M5 9 L12 16 L19 9':'M5 16 L12 9 L19 16');
    }
    if(layoutPopup&&!layoutPopup.layoutAnchor.isConnected)this.closePopups();
    this.scale();
    if(this.menu&&!keepMenu)this.showMenu(this.applicationItems(),0,0,0);
    this.saveLayout();
  }
  applicationItems(){
    if(this.isCardboardDesktop)return [
      {name:'Cardboard Studio',icon:'replicad'},
      {name:'Files',icon:reference.icons.files},
      {name:'VectorCraft',icon:'image-editor'},
      {name:'Account Management',icon:'account-management'}
    ];
    const apps=accountApplications();
    const menu=visibleMenuEntries(desktopMenu,!!signedInSubject());
    return apps.length?[{name:'YOUR APP HERE',icon:'prototype-canvas',children:apps.map(entry=>({name:entry.name,icon:entry.icon,action:()=>this.launch(entry.id)}))},...menu]:menu;
  }
  appAvailable(id){return enabledApp(id);}
  setWindowFocus(win,focused){
    win.classList.toggle('focused',focused);
    // Dragging cancels the browser's default focus change. Release xterm's
    // keyboard immediately, including Ctrl+C, without touching PTY traffic.
    const input=win.shellInput;
    if(!input)return;
    if(!focused&&document.activeElement===input)input.blur();
    // A shell that completes startup in the background must not take focus.
    input.inert=!focused;
  }
  // The browser delivers typing to an editor frame, not its parent window.
  // Remember only the input in that mounted window. Never move an editor
  // selection, transfer a command or steal focus on a background event.
  trackWorkspaceInput(w,win){
    const terminal=['terminal','terminal-arm64','qcodex'].includes(w.app);
    if(!terminal&&!['wordcraft','gridcraft','deckcraft','pdfcraft','solidcraft','cadcraft','opencadstudio'].includes(w.app))return;
    const visible=()=>win.isConnected&&!win.hidden&&!win.inert&&!w.minimized&&!w.rolled&&
      this.current===w.workspace&&this.windows.includes(w)&&accountWindow(w)&&
      !document.hidden&&!document.querySelector('dialog[open]');
    if(terminal){
      // The terminal can mount after a different window has taken focus.
      // Watch only until its input arrives, never the output stream.
      const mounted=new MutationObserver(()=>{
        const input=win.querySelector('textarea.terminal-input');
        if(!input)return;
        mounted.disconnect();
        // Signed ARM64 registers its program controls after Linux starts.
        // Only that initial binding can add the existing workspace owner.
        const owner=workspaceOwner(),bound=w.ownerSub,view=win.appView;
        win.shellInput=input;
        win.ownsShell=()=>this.active===w.id&&view===win.appView&&owner===workspaceOwner()&&
          (bound===w.ownerSub||(w.app==='terminal-arm64'&&bound==null&&owner&&w.ownerSub===owner))&&visible();
        input.inert=this.active!==w.id;
      });
      mounted.observe(win,{childList:true,subtree:true});
      const typing=event=>{
        if(!event.isTrusted||event.target!==win.shellInput||win.typedShell===event.target||!win.ownsShell())return;
        win.typedShell=event.target;
      };
      win.addEventListener('input',typing,true);
      win.addEventListener('keydown',event=>{
        // Keyboard traversal through the window controls activates the
        // window before the browser chooses the next tabbable element.
        if(event.isTrusted&&event.key==='Tab'&&!event.defaultPrevented&&
           !event.ctrlKey&&!event.altKey&&!event.metaKey&&visible())this.focusWindowInPlace(w,win);
        typing(event);
      },true);
      win.addEventListener('focusin',event=>{
        // Minimize and other caption buttons must not replace the last
        // input. Keep qcodex's Apps search and other in-app controls distinct.
        if(!event.isTrusted||!visible()||event.target.closest('.window-caption'))return;
        win.workspaceInput=(w.app==='qcodex'||event.target===win.shellInput)?event.target:null;
      });
      return;
    }
    win.addEventListener('load',event=>{
      const frame=event.target;
      if(!(frame instanceof HTMLIFrameElement)||!win.contains(frame))return;
      const doc=frame.contentDocument;
      if(!doc)return;
      const current=()=>visible()&&win.contains(frame)&&frame.contentDocument===doc;
      doc.addEventListener('pointerdown',event=>{
        if(!event.isTrusted||!current())return;
        this.focusWindowInPlace(w,win);
        win.workspaceInput=frame;
      },true);
      doc.addEventListener('focusin',event=>{
        if(!event.isTrusted||!current()||document.activeElement!==frame)return;
        win.workspaceInput=frame;
        if(this.active===w.id)win.workspaceField=event.target;
      },true);
    },true);
  }
  restoreWordCraftInput(win,frame,field){
    const view=win.appView,doc=frame.contentDocument;
    const target=this.windows.find(w=>w.id===this.active);
    if(!target||!accountWindow(target))return;
    const binding=target.launchContext,owner=target.ownerSub,workspace=this.current;
    const mounted=()=>typeof craftEditors==='undefined'?null:craftEditors.get(target);
    const editor=mounted(),file=editor?.resource();
    const lifetime=new AbortController(),opts={capture:true,signal:lifetime.signal};
    // A native frame can take several paints to bring its text input back.
    // Keep plain typing local to this handoff, only until that same input
    // regains focus. No synthetic key events or background editor commands.
    let text='',expiry,delivery;
    const cancel=()=>{
      clearTimeout(expiry);
      clearTimeout(delivery);
      lifetime.abort();
      if(win.cancelCaretReturn===cancel)delete win.cancelCaretReturn;
      if(text){
        text='';
        feedback('WordCraft lost focus before typing was ready. Check the document and retype the last characters.');
      }
    };
    win.cancelCaretReturn?.();
    win.cancelCaretReturn=cancel;
    const current=()=>!lifetime.signal.aborted&&win.cancelCaretReturn===cancel&&
      this.active===target.id&&this.current===workspace&&this.windows.includes(target)&&
      target.workspace===workspace&&target.launchContext===binding&&target.ownerSub===owner&&
      mounted()===editor&&(!editor||(file&&editor.resource()===file))&&
      accountWindow(target)&&!target.minimized&&!target.rolled&&win.isConnected&&win.appView===view&&
      !win.hidden&&!win.inert&&win.contains(frame)&&frame.contentDocument===doc&&
      field.isConnected&&field.ownerDocument===doc&&!field.disabled&&!field.readOnly&&
      field.matches('input[type=text]')&&!document.hidden&&document.activeElement===frame&&
      !frame.closest('[hidden],[inert]')&&!document.querySelector('dialog[open]')&&!doc.querySelector('dialog[open]');
    const ready=()=>{
      if(!current()||doc.activeElement!==field)return cancel();
      // Wait until the editor has finished handling focusin before inserting
      // through its native text input and normal undo and input handlers.
      const pending=text;
      text='';
      cancel();
      if(pending&&!doc.execCommand('insertText',false,pending))feedback('WordCraft could not insert the first characters. Please type them again.');
    };
    frame.focus({preventScroll:true});
    for(const node of [doc,document])node.addEventListener('pointerdown',cancel,opts);
    window.addEventListener('blur',cancel,opts);
    document.addEventListener('visibilitychange',cancel,opts);
    doc.defaultView.addEventListener('pagehide',cancel,opts);
    doc.addEventListener('compositionstart',cancel,opts);
    doc.addEventListener('focusin',event=>{
      if(event.target===field){
        clearTimeout(delivery);
        delivery=setTimeout(ready,0);
      }else if(event.target!==doc.body&&event.target.tagName!=='CANVAS')cancel();
    },opts);
    doc.defaultView.addEventListener('keydown',event=>{
      if(!event.isTrusted||event.defaultPrevented)return;
      if(!current())return cancel();
      if(event.target===field&&!text)return cancel();
      if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey||
          (event.target!==field&&event.target!==doc.body&&event.target.tagName!=='CANVAS'))return cancel();
      if(event.key==='Shift'||event.key==='CapsLock')return;
      if(event.key==='Backspace'&&text)text=Array.from(text).slice(0,-1).join('');
      else if(Array.from(event.key).length===1&&text.length<256)text+=event.key;
      else return cancel();
      event.preventDefault();
      event.stopImmediatePropagation();
    },opts);
    expiry=setTimeout(cancel,5000);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(!current()||view.focus()===false)cancel();
    }));
  }
  restoreWorkspaceInput(shellWindow=null,control=document.body){
    if(this.active==null||document.hidden||document.querySelector('dialog[open]')||
       (document.activeElement!==document.body&&document.activeElement!==control))return;
    const win=this.root.querySelector('.window.focused[data-window="'+this.active+'"]');
    const node=win?.workspaceInput;
    if(!node||!win.contains(node)||win.hidden||win.inert||win.classList.contains('rolled')||
       !node.getClientRects().length||node.closest('[hidden],[inert]'))return;
    // Window controls hand back only the same live shell, never an editor.
    if(shellWindow&&(this.active!==shellWindow.id||node!==win.shellInput))return;
    if(node===win.shellInput&&!win.ownsShell())return;
    // On touch devices leave an untouched shell and other apps alone.
    if(matchMedia('(pointer: coarse)').matches&&node!==win.typedShell)return;
    if(node instanceof HTMLIFrameElement){
      const field=win.workspaceField;
      if(!node.contentDocument||node.contentDocument.querySelector('dialog[open]'))return;
      // WordCraft's native focus operation restores the document caret.
      // Focusing only the browser input leaves egui swallowing text.
      if(win.dataset.appId==='wordcraft'&&field?.isConnected&&field.ownerDocument===node.contentDocument&&
          field.matches('input[type=text]')&&win.appView?.focus){
        this.restoreWordCraftInput(win,node,field);
        return;
      }
      if(field?.isConnected&&field.ownerDocument===node.contentDocument&&
          field.matches('canvas,input[type=text],textarea,[contenteditable=true]')&&!field.disabled){
        field.focus({preventScroll:true});
      }else node.focus({preventScroll:true});
    }else if(!node.disabled&&!node.readOnly){
      node.focus({preventScroll:true});
      return document.activeElement===node;
    }
  }
  switchWorkspace(index){
    this.root.querySelector('.window.focused')?.cancelCaretReturn?.();
    this.closePopups();this.workspaceFocus??=new Map();
    if(this.active!==null)this.workspaceFocus.set(this.current,this.active);
    this.current=index;
    const windows=this.windows.filter(w=>w.workspace===index&&!w.minimized&&accountWindow(w));
    this.active=windows.find(w=>w.id===this.workspaceFocus.get(index))?.id??windows[0]?.id??null;
    this.render();
    this.restoreWorkspaceInput();
  }
  renderPanel() {
    const c=this.config,p=make('div','panel');
    const apps=button('Applications',()=>{
      const open=this.menu;
      if(!open && $('#feedback').hasAttribute('data-dismiss-on-menu'))feedback('');
      this.closePopups();
      if(open)return;
      this.menu=true;
      const menu=this.showMenu(this.applicationItems(),0,0,0);
      $('button:not(:disabled)',menu)?.focus();
    },'app-menu-button');
    apps.setAttribute('aria-haspopup','menu');
    apps.setAttribute('aria-expanded',String(!!this.menu));
    apps.textContent='APPs';p.append(apps);
    const tasks=make('div','tasks');
    const appIds=[...new Set([...this.pins,...this.windows.filter(w=>w.workspace===this.current&&accountWindow(w)).map(w=>w.app)])];
    for(const app of appIds) {
      const windows=this.windows.filter(w=>w.app===app&&w.workspace===this.current&&accountWindow(w));
      const active=windows.some(w=>w.id===this.active&&w.workspace===this.current&&!w.minimized);
      const label=accountApp(app)?.name||applicationName(app);
      const b=button(label+' windows',e=> {
        this.closePopups();
        if(e.shiftKey||e.ctrlKey||e.metaKey||!windows.length){this.launch(app);return;}
        const popup=this.showTasks(app,windows,b);
        if(e.detail===0)$('button[data-window-id]',popup)?.focus({preventScroll:true});
      },'task'+(windows.length?' running':'')+(active?' active':''));
      b.dataset.app=app;b.append(appIcon(app));b.disabled=!enabledApp(app);
      b.setAttribute('aria-pressed',String(active));b.title=label+': '+windows.length+' open'+(windows.some(w=>w.minimized)?' (including minimized)':'');
      if(windows.length)b.append(make('span','count',windows.length));
      b.addEventListener('contextmenu',e=>{e.preventDefault();this.closePopups();this.showTasks(app,windows,b);});
      tasks.append(b);
    }
    p.append(tasks,make('div','expand'));
    const tray=(key,label,type)=>{const b=button(label,()=>{this.closePopups();this.showStatus(type,b);},'tray-button');b.append(icon(key));p.append(b);};
    const workspaces=button('Workspaces',()=>{const open=this.root.querySelector('.status-popup[data-status-type="workspaces"]');this.closePopups();if(!open)this.showStatus('workspaces',workspaces);},'tray-button workspace-toggle');
    workspaces.title='Workspaces';workspaces.append(icon('network'),make('span','workspace-current',String(this.current+1)));p.append(workspaces);
    p.append(locationControl());
    const update=textButton('Update',event=>reviewDesktopUpdate?.(event),'webos-update');
    update.title='WebOS update ready';
    update.setAttribute('aria-label',update.title);
    update.setAttribute('aria-haspopup','dialog');
    p.append(update);
    if(c.volumeButton)tray('volume','Volume','volume');
    const clock=button('Date and time',()=>{const open=this.root.querySelector('.status-popup[data-status-type="clock"]');this.closePopups();if(!open)this.showStatus('clock',clock);},'clock');
    clock.textContent=compactDate(new Date());p.append(clock);
    const account=button('Session: '+sessionName(),()=>{this.closePopups();this.showStatus('account',account);},'account');
    const symbol=make('span','account-symbol','●');symbol.setAttribute('aria-hidden','true');account.append(symbol,make('span','account-label',sessionName()));account.title=sessionName();p.append(account);this.root.append(p);
  }
  closeSubmenus(depth){
    this.root.querySelectorAll('.menu-pane').forEach(pane=>{
      if(Number(pane.dataset.depth)>depth)pane.remove();
    });
  }
  returnToMenuParent(depth,restoreFocus){
    const parentDepth=depth-1;
    this.closeSubmenus(parentDepth);
    const label=this.menuParentLabels[depth];
    const parent=this.mobile
      ? this.showMenu(this.menuLevels[parentDepth],parentDepth,8,0,this.menuParentLabels[parentDepth])
      : $('.menu-pane[data-depth="'+parentDepth+'"]',this.root);
    if(!parent)return;
    const rows=[...parent.querySelectorAll('button:not(:disabled)')];
    const trigger=rows.find(row=>row.getAttribute('aria-label')===label);
    trigger?.classList.remove('selected');
    trigger?.setAttribute('aria-expanded','false');
    if(restoreFocus)(trigger||rows[0])?.focus();
  }
  showMenu(items,depth,x,y,parentLabel) {
    this.menuLevels??=[];this.menuLevels[depth]=items;this.menuLevels.length=depth+1;
    this.root.querySelectorAll('.menu-pane').forEach(p=>{if(this.mobile||Number(p.dataset.depth)>=depth)p.remove();});
    const pane=make('div','menu-pane popup');pane.dataset.depth=depth;pane.setAttribute('role','menu');
    pane.setAttribute('aria-label',parentLabel||'Applications');
    pane.style.left='0px';pane.style.top=y+'px';pane.style.maxHeight=(resolution[1]-y-10)+'px';
    this.menuParentLabels??=[];
    this.menuParentLabels[depth]=parentLabel;
    if(this.mobile&&depth>0){
      pane.classList.add('has-menu-back');
      const back=textButton('‹ Back',event=>this.returnToMenuParent(depth,event.detail===0),'menu-row menu-back');
      back.setAttribute('role','menuitem');
      back.tabIndex=-1;
      pane.append(back);
    }
    for(const entry of items) {
      if(entry.separator){
        const separator=make('div','menu-separator');separator.setAttribute('role','separator');pane.append(separator);continue;
      }
      const displayName=applicationMenuNames.get(entry)||entry.name;
      const row=button(displayName,null,'menu-row');row.setAttribute('role','menuitem');row.tabIndex=-1;
      const disabledTitle=menuDisabledTitle(entry);if(disabledTitle){row.disabled=true;row.title=disabledTitle;}
      const arrow=make('span','arrow',entry.children?'‹':'');arrow.setAttribute('aria-hidden','true');
      const app=applicationIds[entry.name], key=categoryIcons[entry.name] || entry.icon;
      const glyph=app ? appIcon(app) : icon(key,!!reference.icons[key]||String(key||'').includes('/'));
      row.append(arrow,glyph,make('span','row-text',displayName));
      addGameMenuArtwork(row,glyph,app,parentLabel,entry,this.mobile);
      addApplicationMenuArtwork(row,glyph,app,entry,this.mobile);
      const promptSignIn=!disabledTitle&&!entry.action&&!entry.children&&guestSignInApps.has(app)&&!signedInSubject();
      if(promptSignIn){
        const hint=make('small','sign-in-hint','Sign in');
        hint.setAttribute('aria-hidden','true');
        row.append(hint);
        row.title='Sign in to use this app';
        row.setAttribute('aria-description',row.title);
        row.setAttribute('aria-haspopup','dialog');
      }
      const open=()=>{
        pane.querySelectorAll('.selected').forEach(item=>{
          item.classList.remove('selected');item.setAttribute('aria-expanded','false');
        });
        row.classList.add('selected');
        row.setAttribute('aria-expanded','true');
        const rect=row.getBoundingClientRect(),base=this.root.getBoundingClientRect();
        const nx=(rect.left-base.left)/this.scaleFactor,ny=(rect.top-base.top)/this.scaleFactor;
        return this.showMenu(entry.children,depth+1,nx,ny,displayName);
      };
      if(entry.children){
        row.setAttribute('aria-haspopup','menu');
        row.setAttribute('aria-expanded','false');
        row.addEventListener('pointerenter',event=>{if(!this.mobile&&event.pointerType!=='touch')open();});
      }
      row.addEventListener('click',()=>{
        if(entry.children){
          $('button:not(:disabled)',open())?.focus();
          return;
        }
        this.closePopups();
        if(promptSignIn&&!signedInSubject()){
          const anchor=this.root.querySelector('button.account');
          if(accountTransition)return;
          if(!anchor||identityConfig?.identity?.mode!=='server'||!identityConfig.accounts?.actions?.includes('signin')){
            feedback('Accounts are unavailable in this preview.');
            return;
          }
          this.showAccountForm('signin',anchor);
          return;
        }
        this.launchEntry(entry);
      });
      row.addEventListener('keydown',event=>{
        if(!entry.children||(event.key!=='ArrowRight'&&(event.key!=='ArrowLeft'||depth)))return;
        event.preventDefault();
        $('button:not(:disabled)',open())?.focus();
      });
      pane.append(row);
    }
    pane.addEventListener('focusin',event=>{
      const selected=$('.selected',pane);
      if(!selected||event.target===selected)return;
      selected.classList.remove('selected');selected.setAttribute('aria-expanded','false');
      this.closeSubmenus(depth);
    });
    pane.addEventListener('keydown',e=>{
      if(e.key==='Escape'||(depth&&e.key==='ArrowLeft')){
        e.preventDefault();e.stopPropagation();
        if(depth)this.returnToMenuParent(depth,true);
        else {this.closePopups();$('.app-menu-button',this.root)?.focus();}
        return;
      }
      if(e.key==='Tab'){
        this.closePopups();$('.app-menu-button',this.root)?.focus();
        return;
      }
      const rows=[...pane.querySelectorAll('button:not(:disabled)')],index=rows.indexOf(document.activeElement);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();rows[(index+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length]?.focus();}
      if(e.key==='Home'||e.key==='End'){e.preventDefault();rows.at(e.key==='Home'?0:-1)?.focus();}
    });
    this.root.append(pane);this.popupBackdrop();this.positionPopup(pane,x,y);
    $('.app-menu-button',this.root)?.setAttribute('aria-expanded','true');
    return pane;
  }
  launchEntry(entry) {
    if(typeof entry.action==='function'){entry.action();return;}
    const name=entry.name;
    if(name==='End session'){endSession();return;}
    const app=applicationIds[name];
    if(!app)return;
    this.launch(app);
  }
  activateWindow(w){
    if(!accountWindow(w)){feedback('Sign in to the app owner’s account.');return;}
    this.workspaceFocus??=new Map();if(this.active!==null)this.workspaceFocus.set(this.current,this.active);
    w.minimized=false;this.current=w.workspace;this.active=w.id;this.workspaceFocus.set(w.workspace,w.id);this.closePopups();this.render();
  }
  markPreviousGuestFiles(app,selection){
    for(const w of this.windows){
      const bound=w.launchContext;
      if(w.app!==app||w.ownerSub!==selection.owner||bound?.path!==selection.path||!bound.acceptedRevision||
        bound.acceptedRevision===selection.acceptedRevision)continue;
      // Save As and a fresh binding automatically retire this label.
      w.previousGuestRevision=bound.acceptedRevision;
      const win=this.root?.querySelector('[data-window="'+w.id+'"]');
      if(win){
        const title=displayedWindowTitle(w);
        win.querySelector('.caption-text').textContent=title;
        win.setAttribute('aria-label',title);
      }
    }
  }
  open(app,context){
    const keys=context&&Object.keys(context).sort().join(',');
    const checkpointApp=['pocket-golf','memory-garden','gravity-pinball','kinetic-relay','lantern-leap','garden-defense','sky-courier','pocket-rally','sling-targets','stack-balance','physics-playground','tabletop-bot-arena'].includes(app);
    const revisionApp=['audio-editor','calculator','jsketcher','notebook','image-editor','svg-editor','excalidraw','diagrams-net','replicad','embroidery-studio','stitch-converter','arduino-simulator','pico-simulator','digital-logic','analog-workbench','circuitjs','electronics-design','kiri-moto','mesh-tool','document-editor','spreadsheet','data-explorer','pdf-viewer','gcode-preview'].includes(app)||checkpointApp;
    const temporaryFile=revisionApp&&context?.storage==='temporary'&&currentSession?.public.kind==='anonymous';
    const pinnedAudioMirror=app==='audio-editor'&&context?.storage==='mirror'&&
      keys==='mirrorVersion,owner,path,sha256,storage,version'&&typeof context.mirrorVersion==='string'&&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(context.mirrorVersion);
    const pinnedGuestFile=temporaryFile&&(app==='document-editor'||app==='spreadsheet'||app==='audio-editor'||app==='image-editor'||app==='replicad')&&
      keys==='acceptedRevision,owner,path,sha256,storage,version'&&context.acceptedRevision!=null;
    const hasSelectedRevision=revisionApp&&(context?.storage==='mirror'||temporaryFile)&&
      (keys==='owner,path,sha256,storage,version'||pinnedGuestFile||pinnedAudioMirror)&&typeof context.sha256==='string'&&/^[a-f0-9]{64}$/.test(context.sha256);
    if(!['calculator','microduck','text','image-editor','document-editor','pdf-viewer','spreadsheet','data-explorer','audio-editor','gcode-preview','mesh-tool','kiri-moto','excalidraw','svg-editor','replicad','digital-logic','analog-workbench','circuitjs','jsketcher','electronics-design','arduino-simulator','pico-simulator','stitch-converter','embroidery-studio','diagrams-net','notebook','falling-blocks','owl-companion','physics-playground','snake-garden','clockwork-room','chess-study','solitaire','sky-courier','marble-works','stack-balance','crystal-defense','drone-circuit','reactive-control-desk','story-cards','expression-puppet','rhythm-garden','lantern-leap','garden-defense','pocket-rally','sling-targets','gravity-pinball','kinetic-relay','tabletop-bot-arena','pocket-golf','target-garden','orbital-courier','clockwork-quest','memory-garden'].includes(app)||!context||(keys!=='owner,path,storage,version'&&!hasSelectedRevision)||context.version!==1||(app==='calculator'&&!hasSelectedRevision)||(context.storage!=='mirror'&&!(temporaryFile&&hasSelectedRevision)&&!(context.storage==='guest'&&app==='text'))||typeof context.path!=='string'||context.path.length>2048||typeof context.owner!=='string')throw Error('Unsupported document launch context');
    if(app==='audio-editor'&&!(pinnedGuestFile||pinnedAudioMirror))throw Error('Select the current audio file in Files.');
    const fileOwner=temporaryFile?workspaceOwner():signedInSubject();
    if(!fileOwner||context.owner!==fileOwner)throw Error('The selected file belongs to a different session.');
    if(revisionApp&&(!context.path.startsWith('/')||context.path.slice(1).split('/').some(part=>!part||part==='.'||part==='..'||/[\\\0]/.test(part))))throw Error('Invalid project path.');
    const launchContext=Object.freeze({version:1,storage:context.storage,path:context.path,owner:context.owner,
      ...(hasSelectedRevision?{sha256:context.sha256}:{}),...(pinnedGuestFile?accountRevision(context):{}),...(pinnedAudioMirror&&{mirrorVersion:context.mirrorVersion})});
    if(pinnedGuestFile)this.markPreviousGuestFiles(app,launchContext);
    const matchesSelection = w => {
      if(!pinnedGuestFile&&!pinnedAudioMirror&&(!checkpointApp||!hasSelectedRevision))return true;
      const bound=w.launchContext;
      return bound?.storage===launchContext.storage&&bound.sha256===launchContext.sha256&&
        (!pinnedGuestFile||bound.acceptedRevision===launchContext.acceptedRevision)&&
        (!pinnedAudioMirror||bound.mirrorVersion===launchContext.mirrorVersion);
    };
    const found=this.windows.find(w=>w.app===app&&w.ownerSub===context.owner&&matchesSelection(w)&&(w.spreadsheet?.path||w.documentEditor?.path||w.editor?.path||w.audioEditor?.path||w.replicad?.path||w.logic?.path||w.jsketcher?.path||w.analogWorkbench?.path||w.circuitjs?.path||w.electronicsDesign?.path||w.arduinoSimulator?.path||w.picoSimulator?.path||w.stitchConverter?.path||w.embroideryStudio?.path||w.launchContext?.path)===context.path);
    if(found){this.activateWindow(found);return found;}
    const title=app==='calculator'?'Calculator':app==='microduck'?'Microduck':app==='falling-blocks'?'Falling Blocks':app==='owl-companion'?'Owl Companion':app==='physics-playground'?'Physics Playground':app==='snake-garden'?'Snake Garden':app==='clockwork-room'?'Clockwork Room':app==='chess-study'?'Chess Study':app==='solitaire'?'Solitaire':app==='sky-courier'?'Sky Courier':app==='marble-works'?'Marble Works':app==='stack-balance'?'Stack & Balance':app==='crystal-defense'?'Crystal Defense':app==='drone-circuit'?'Drone Circuit':app==='reactive-control-desk'?'Reactive Control Desk':app==='story-cards'?'Story Cards':app==='expression-puppet'?'Expression Puppet':app==='rhythm-garden'?'Rhythm Garden':app==='lantern-leap'?'Lantern Leap':app==='garden-defense'?'Garden Defense':app==='pocket-rally'?'Pocket Rally':app==='sling-targets'?'Sling Targets':app==='gravity-pinball'?'Gravity Pinball':app==='kinetic-relay'?'Kinetic Relay':app==='tabletop-bot-arena'?'Tabletop Bot Arena':app==='pocket-golf'?'Pocket Golf':app==='target-garden'?'Target Garden':app==='orbital-courier'?'Orbital Courier':app==='clockwork-quest'?'Clockwork Quest':app==='memory-garden'?'Memory Garden':app==='text'?'Text Editor':app==='document-editor'?'Document Editor':app==='pdf-viewer'?'PDF Viewer':app==='spreadsheet'?'Spreadsheet':app==='data-explorer'?'Data Explorer':app==='audio-editor'?'Audio Editor':app==='gcode-preview'?'G-code Preview':app==='mesh-tool'?'Mesh:Tool':app==='excalidraw'?'Excalidraw':app==='svg-editor'?'SVG-edit':app==='replicad'?'Replicad':app==='digital-logic'?'Digital Logic':app==='jsketcher'?'jSketcher':app==='analog-workbench'?'Analog Workbench':app==='circuitjs'?'Circuit Simulator':app==='electronics-design'?'Electronics Design':app==='arduino-simulator'?'Arduino Simulator':app==='pico-simulator'?'Pico Simulator':app==='stitch-converter'?'Stitch Converter':app==='embroidery-studio'?'Embroidery Studio':app==='diagrams-net'?'diagrams.net':app==='notebook'?'Python Notebook':'Image Editor';
    const w=this.launch(app,context.path.split('/').pop()+' — '+title);
    if (!w) throw Error('The app for this file is unavailable.');
    w.launchContext=launchContext;w.ownerSub=context.owner;this.render();return w;
  }
  refreshAudioTitle(w){
    if(!this.windows.includes(w)||w.app!=='audio-editor'||!workspaceOwner()||w.ownerSub!==workspaceOwner())return;
    this.saveLayout();
    const win=this.root.querySelector('[data-window="'+w.id+'"]');
    if(!win)return;
    const title=displayedWindowTitle(w);
    win.querySelector('.caption-text').textContent=title;
    win.setAttribute('aria-label',title);
  }
  updateFilesDirectory(w,directory){
    if(!this.windows.includes(w)||w.app!=='files'||!accountWindow(w)||typeof directory!=='string')return;
    // Keep the current folder out of saved layouts. Only use plain text for labels.
    const folder=directory.split('/').pop().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'�');
    if(folder)w.filesFolder=folder;else delete w.filesFolder;
    const win=this.root.querySelector('[data-window="'+w.id+'"]');
    if(!win)return;
    const title=displayedWindowTitle(w);
    win.querySelector('.caption-text').textContent=title;
    win.setAttribute('aria-label',title);
  }
  updateAccountFileBinding(w,resource){
    if(!this.windows.includes(w)||!Object.hasOwn(accountDocumentNames,w.app)||!workspaceOwner()||resource.owner!==workspaceOwner())throw Error('Current document window/account required.');
    const {path,sha256,catalogTitle}=resource;
    if(catalogTitle!==undefined&&(path!==null||typeof catalogTitle!=='string'||!catalogTitle||[...catalogTitle].length>120||
      catalogTitle!==catalogTitle.trim()||/[\x00-\x1f\x7f-\x9f]/.test(catalogTitle)))throw Error('Valid catalog project title required.');
    if(path===null){if(sha256!==null)throw Error('Untitled document cannot have a saved revision.');delete w.launchContext;}
    else{
      if(typeof path!=='string'||path.length>2048||path.startsWith('/')||path.endsWith('/')||path.split('/').some(p=>!p||p==='.'||p==='..'||/[\0\\]/.test(p))||!/^[0-9a-f]{64}$/.test(sha256))throw Error('Confirmed canonical document file binding required.');
      w.launchContext=Object.freeze({version:1,storage:'account',path,sha256,...accountRevision(resource),owner:resource.owner});
    }
    if(catalogTitle===undefined)delete w.catalogTitle;else w.catalogTitle=catalogTitle;
    w.ownerSub=resource.owner;w.title=(path===null?'Untitled':path.split('/').pop())+' — '+accountDocumentNames[w.app];
    const win=this.root.querySelector('[data-window="'+w.id+'"]');
    if(win){win.querySelector('.caption-text').textContent=displayedWindowTitle(w);win.setAttribute('aria-label',displayedWindowTitle(w));}
    if(!this.saveLayout())feedback('Your file is saved, but this browser could not remember its window.');
  }
  activateTextFile(resource){return this.activateAccountFile(resource,'text');}
  accountFileLocation(resource,app=null,exclude=null){
    if(!workspaceOwner()||resource.owner!==workspaceOwner()||typeof resource.path!=='string'||resource.path.length>2048||resource.path.startsWith('/')||resource.path.endsWith('/')||resource.path.split('/').some(p=>!p||p==='.'||p==='..'||/[\0\\]/.test(p)))throw Error('Current canonical account file required.');
    const pinnedWord=app==='wordcraft'&&!signedInSubject()&&resource.acceptedRevision!=null;
    for(const desktop of new Set([this,...surfaces.values()])){
      const w=desktop.windows.find(w=>w!==exclude&&Object.hasOwn(accountDocumentNames,w.app)&&(!app||w.app===app)&&w.ownerSub===resource.owner&&w.launchContext?.storage==='account'&&w.launchContext.owner===resource.owner&&w.launchContext.path===resource.path&&
        (!pinnedWord||(w.launchContext.sha256===resource.sha256&&w.launchContext.acceptedRevision===resource.acceptedRevision)));
      if(w)return {desktop,w};
    }
    return null;
  }
  activateAccountFile(resource,app=null){
    const location=this.accountFileLocation(resource,app);
    if(!location)return null;
    const {desktop,w}=location;
    w.rolled=false;w.focusWhenReady=true;desktop.activateWindow(w);
    const view=desktop.root.querySelector('[data-window="'+w.id+'"]')?.appView;
    if(view?.focus){w.focusWhenReady=false;view.focus();}
    return w;
  }
  registerTextReview(w,review,signal){
    if(w.app!=='text'||!this.windows.includes(w)||signal.aborted)return;
    const handlers=this.textReviews??=new WeakMap();
    handlers.set(w,review);
    signal.addEventListener('abort',()=>{if(handlers.get(w)===review)handlers.delete(w);},{once:true});
  }
  // Files passes an opaque signal straight from the command registry. Never
  // accept a window or a pairing target from serialized command arguments.
  async reviewTextFile(file,owner,launch){
    const signal=file.commandSignal,permit=assistantFileOpens.get(signal);
    const valid=()=>permit&&permit.desktop===this&&!permit.used&&!signal.aborted&&
      assistantFileOpens.get(signal)===permit&&permit.fileReady()&&permit.owner===owner&&
      workspaceOwner()===owner&&permit.path===file.path&&/\.txt$/i.test(file.path)&&enabledApp('text');
    if(!valid()||!await permit.verified()||!valid())throw new DOMException('Review expired.','AbortError');
    const resource={owner,path:file.path};
    const location=this.accountFileLocation(resource,'text');
    if(location){
      const {desktop,w}=location;
      const node=()=>desktop.root.querySelector('[data-window="'+w.id+'"]')?.appView;
      const view=node(),binding=w.launchContext;
      const ready=()=>valid()&&desktop.windows.includes(w)&&node()===view&&w.ownerSub===owner&&
        w.launchContext?.path===file.path&&!w.closePending;
      if(!view?.inspect||!ready())throw Error('Text is opening.');
      const state=await view.inspect();
      if(!state||state.disposed||state.loading||state.busy||state.path!==file.path||
          (!state.loaded&&!state.loadError)||!ready()||w.launchContext!==binding)throw Error('Text is busy.');
      if(!state.loaded&&!launch)return null;
      if(!await permit.verified()||!ready()||w.launchContext!==binding)throw new DOMException('Review expired.','AbortError');
      const review=desktop.textReviews?.get(w);
      let status;
      if(review)status=await review({path:file.path,sha256:file.sha256,...accountRevision(file)});
      else if(state.loaded&&state.revision===file.sha256&&
        (!file.acceptedRevision||binding.acceptedRevision===file.acceptedRevision))status='activated';
      if(!['activated','stale','opened'].includes(status)||!ready()||!await permit.verified()||!ready())throw Error('Text changed during review.');
      const latest=await view.inspect();
      if(!latest?.loaded||latest.loading||latest.loadError||latest.disposed||latest.path!==file.path||
          (status!=='stale'&&(latest.revision!==file.sha256||
          file.acceptedRevision&&w.launchContext.acceptedRevision!==file.acceptedRevision))||!ready())throw Error('Review the file in Text.');
      if(this.activateAccountFile(resource,'text')!==w)throw Error('Text window changed.');
      permit.used=status;
      return w;
    }
    if(launch!==true)return null;
    permit.used='opened';
    const {origin,files}=permit;
    const beside=this.active===origin.id||this.active===files.id&&!this.singleApp&&!this.mobile&&
      this.workWidth()>=1100&&this.viewport.clientHeight>=480?origin:undefined;
    const w=this.openAccountFile('text',{...resource,sha256:file.sha256,...accountRevision(file)},
      {matchAppOnly:true,beside,source:files});
    // A window can be visible before Text has read and verified the file.
    // Leave the user's window intact if the command expires while it loads.
    const view=()=>this.root.querySelector('[data-window="'+w.id+'"]')?.appView;
    const validWindow=()=>!signal.aborted&&assistantFileOpens.get(signal)===permit&&
      this.windows.includes(w)&&w.ownerSub===owner&&workspaceOwner()===owner&&
      w.workspace===this.current&&!w.minimized&&!w.rolled&&w.launchContext?.path===file.path&&
      w.launchContext.sha256===file.sha256&&(!file.acceptedRevision||w.launchContext.acceptedRevision===file.acceptedRevision);
    let timer,aborted;
    try{
      const loaded=new Promise((resolve,reject)=>{
        let mounted;
        aborted=()=>reject(new DOMException('Text review expired.','AbortError'));
        signal.addEventListener('abort',aborted,{once:true});
        const until=performance.now()+30000;
        const check=()=>{
          if(!validWindow()||performance.now()>=until||mounted&&view()!==mounted)return aborted();
          if(mounted||!(mounted=view()))return;
          Promise.resolve(mounted.ready).then(async()=>{
            if(!validWindow()||view()!==mounted)return aborted();
            const state=await mounted.inspect();
            if(!state?.loaded||state.disposed||state.loadError||state.path!==file.path||
                state.revision!==file.sha256||!validWindow()||view()!==mounted)return aborted();
            resolve();
          }).catch(reject);
        };
        timer=setInterval(check,50);
        check();
      });
      await loaded;
      if(!await permit.verified()||!validWindow())throw new DOMException('Review expired.','AbortError');
      return w;
    }finally{
      clearInterval(timer);
      signal.removeEventListener('abort',aborted);
    }
  }
  openAccountFile(app,resource,{matchAppOnly=false,beside,source}={}){
    if(!Object.hasOwn(accountDocumentNames,app)||!enabledApp(app)||!workspaceOwner()||resource.owner!==workspaceOwner()||typeof resource.path!=='string'||resource.path.startsWith('/')||resource.path.split('/').some(p=>!p||p==='.'||p==='..')||!/^[0-9a-f]{64}$/.test(resource.sha256))throw Error('An exact account file is required.');
    const revision=accountRevision(resource);
    const pinnedWord=app==='wordcraft'&&!signedInSubject()&&revision.acceptedRevision;
    if(pinnedWord){
      for(const desktop of new Set([this,...surfaces.values()]))desktop.markPreviousGuestFiles(app,resource);
    }
    const existing=this.activateAccountFile(resource,matchAppOnly||pinnedWord?app:null);if(existing)return existing;
    const w=this.launch(app,resource.path.split('/').pop()+' — '+accountDocumentNames[app],undefined,beside,source);
    if(!w && this.isCardboardDesktop && app==='vectorcraft' && document.getElementById('cardboard-vector-title'))throw Error('VectorCraft needs WebGL 2. Your file is unchanged.');
    if(!w)throw Error('Window changed before opening.');
    w.launchContext=Object.freeze({version:1,storage:'account',path:resource.path,sha256:resource.sha256,...revision,owner:resource.owner});w.ownerSub=resource.owner;this.saveLayout();return w;
  }
  openPdfPreview(owner,bytes,name){
    if(!owner||owner!==workspaceOwner()||!enabledApp('pdf-viewer')||!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>128*1024*1024)throw Error('Cannot open this PDF preview.');
    const w=this.launch('pdf-viewer',(name.split('/').pop()||'Document')+' — Print preview');
    w.ownerSub=owner;w.previewBytes=new Uint8Array(bytes);this.render();return w;
  }
  openManagedRecord(app,record) {
    if(!signedInSubject()||!['property-management','field-service','asset-register','inventory'].includes(app)
      ||!record||typeof record!=='object'||Array.isArray(record))throw Error('Choose an accessible managed record.');
    return this.launch(app,undefined,Object.freeze({...record}));
  }
  // Opt in only for a newly launched companion. Arrange before the first render
  // so asynchronous app mounting never receives a pending focus request.
  placeCompanion(origin,child){
    // qcodex can keep its prompt alongside the app at the standard
    // minimum width of 340 px per window on a non-compact desktop.
    const minimum=origin?.app==='qcodex'?680:1100;
    if(!origin||this.singleApp||this.mobile||this.workWidth()<minimum||this.viewport.clientHeight<480)return false;
    const right=origin.tileSide==='right'||(origin.x+origin.w/2>this.workWidth()/2&&origin.tileSide!=='left');
    const side=right?'right':'left';
    if(origin.restore||origin.tileSide!==side){
      const previous={...windowRect(origin)};
      for(const key of ['restore','tileSide','tileSlot'])if(key in origin)previous[key]=origin[key];
      (this.companions??=new WeakMap()).set(child,{origin,side,previous});
      delete origin.restore;
      delete origin.tileSlot;
      origin.tileSide=side;
    }else if(this.companions){
      // Files and its newly opened editor share a restoration record.
      const prior=this.windows.find(w=>this.companions.get(w)?.origin===origin&&
        this.companions.get(w).side===side);
      if(prior)this.companions.set(child,this.companions.get(prior));
    }
    delete child.restore;
    child.tileSide=right?'left':'right';
    child.focusWhenReady=false;
    return true;
  }
  restoreCompanion(child){
    const placement=this.companions?.get(child);
    if(!placement)return;
    this.companions.delete(child);
    if(this.windows.some(w=>this.companions.get(w)===placement))return;
    const {origin,side,previous}=placement;
    // A manual move or resize takes precedence over automatic restoration.
    if(!this.windows.includes(origin)||origin.workspace!==child.workspace||origin.tileSide!==side||
       origin.restore||origin.rolled||Number.isInteger(origin.tileSlot))return;
    delete origin.tileSide;
    Object.assign(origin,previous);
  }
  launch(app,title,recordContext,beside,source) {
    // A delayed tool request must not disturb a different foreground app.
    const fromFiles=app==='text'&&source?.app==='files'&&this.active===source.id&&
      this.windows.includes(source)&&source.workspace===this.current&&!source.minimized&&!source.rolled&&accountWindow(source);
    const companion=['wordcraft','gridcraft','deckcraft','pdfcraft','solidcraft','photocraft','vectorcraft','cadcraft','opencadstudio','guitarcraft'].includes(app)&&beside?.app==='qcodex'&&typeof claimEditorCompanion==='function'&&
      claimEditorCompanion(source,this,beside,app);
    const background=companion&&(beside.workspace!==this.current||beside.id!==this.active);
    if(beside&&(!companion&&((this.active!==beside.id&&!fromFiles)||beside.workspace!==this.current)||
       !this.windows.includes(beside)||beside.minimized||beside.rolled||!accountWindow(beside)))return null;
    if(!enabledApp(app)){feedback('This app is not enabled in this test release.');return null;}
    if(app==='motion-studio'&&!signedInSubject()){feedback('Sign in to use Motion Studio.');return null;}
    if(app==='cardboard-studio'&&!signedInSubject()){feedback('Sign in to open Cardboard Studio.');return null;}
    if(app==='turnover'&&!signedInSubject()){feedback('Sign in to view assigned turnovers.');return null;}
    if(app==='remote-desktop'&&!signedInSubject()){feedback('Sign in to use Remote Desktop.');return null;}
    if(['gpu-text','image-studio'].includes(app)&&!signedInSubject()){feedback('Sign in to use GPU apps.');return null;}
    if(app==='ledger'&&!signedInSubject()){feedback('Sign in to use Ledger.');return null;}
    if(app==='account-management'&&!signedInSubject()){feedback('Sign in to use Account Management.');return null;}
    if(app==='webos-chat'&&!signedInSubject()){feedback('Sign in to use Chat.');return null;}
    if(app==='moodle'&&!signedInSubject()){feedback('Sign in to open Classes.');return null;}
    if(app==='open-webui'&&!signedInSubject()){feedback('Sign in to use Open WebUI.');return null;}
    if(app==='assistant'&&(!enabledApp('assistant')||!signedInSubject())){feedback('Assistant requires a signed-in account and an enabled launcher.');return null;}
    if(app==='qcodex'&&!signedInSubject()){feedback('Sign in to use qcodex.');return null;}
    if(app==='ai-chat'&&!signedInSubject()){feedback('Sign in to use AI Chat.');return null;}
    if(app==='mailcraft'&&!signedInSubject()){feedback('Sign in to use MailCraft.');return null;}
    const personal=accountApp(app);
    if(isAccountApp(app)&&!personal){feedback('Sign in to open your apps.');return null;}
    if(this.isCardboardDesktop&&app==='vectorcraft'&&!canStartVectorCraft()){
      vectorCraftNotice(this);
      return null;
    }
    const names={moodle:'Classes','account-management':'Account Management','ledger':'Ledger','image-studio':'Image Studio','gpu-text':'GPU Text','mailcraft':'MailCraft','metriccraft':'MetricCraft',freedawm:'FreeDAWm',lovecraft:'LoveCraft','remote-desktop':'Remote Desktop','rustirc':'RustIRC','open-webui':'Open WebUI','ai-chat':'AI Chat','assistant':'Assistant','webos-chat':'WebOS Chat','gpu-monitor':'GPU Monitor','projectcraft':'ProjectCraft','riscv-rust':'RISC-V Machine Lab','esp32sim':'ESP32 Firmware Lab','softfpga':'Virtual FPGA Board','circuit-lab':'Circuit Lab','opencadstudio':'OpenCADStudio','picasso-suite':'Picasso Suite','align':'Align','earthcraft':'EarthCraft','textcraft':'TextCraft','suhina':'Suhina','retake':'Retake','pro-wave':'Pro Wave','oxiguitar':'OxiGuitar','guitarcraft':'GuitarCraft','mixstudio':'MixStudio','lemon-studio':'Lemon Studio','honeydew':'Honeydew','procraft':'ProCraft','pixelcraft':'PixelCraft','chromaforge':'LightCraft Classic','firecraft':'FireCraft','oxybrush':'OxyBrush','humanmotioncraft':'HumanMotionCraft','hdl-workbench':'HDL Workbench',tracedraw:'TraceDraw',scriobh:'Scríobh',mathcraft2:'MathCraft2',subcraft:'SubCraft',transit:'Transit',paintcraft:'PaintCraft','paint-rs':'Paint.RS',cuepool:'CuePool',matcraft:'MatCraft',...integratedEditorNames,clothcraft:'ClothCraft',notecraft:'NoteCraft','i-success':'I-SUCCESS',narrator:'Narrator',...drakonApps,...learningGames,mathcraft:'MathCraft',weather:'Weather','weather-maps':'Weather Maps',wordcraft:'WordCraft',pdfcraft:'PdfCraft',gridcraft:'GridCraft',deckcraft:'DeckCraft',photocraft:'PhotoCraft',vectorcraft:'VectorCraft',figcraft:'FigCraft',anicraft:'AniCraft',lightcraft:'LightCraft',designcraft:'DesignCraft',soundcraft:'SoundCraft',filmcraft:'FilmCraft',effectcraft:'EffectCraft',cadcraft:'CADCraft',texturecraft:'TextureCraft',materialcraft:'MaterialCraft',sketchcraft:'SketchCraft',solidcraft:'SolidCraft',pcbcraft:'PCBCraft',fieldcraft:'FieldCraft',microduck:'Microduck','falling-blocks':'Falling Blocks (preview)','owl-companion':'Owl Companion (preview)','physics-playground':'Physics Playground (preview)','snake-garden':'Snake Garden','clockwork-room':'Clockwork Room (preview)','chess-study':'Chess Study (preview)',solitaire:'Solitaire (preview)','sky-courier':'Sky Courier (preview)','marble-works':'Marble Works (preview)','stack-balance':'Stack & Balance (preview)','crystal-defense':'Crystal Defense (preview)','drone-circuit':'Drone Circuit (preview)','reactive-control-desk':'Reactive Control Desk (preview)','story-cards':'Story Cards (preview)','expression-puppet':'Expression Puppet (preview)','rhythm-garden':'Rhythm Garden','lantern-leap':'Lantern Leap (preview)','garden-defense':'Garden Defense','pocket-rally':'Pocket Rally','sling-targets':'Sling Targets (preview)','gravity-pinball':'Gravity Pinball (preview)','kinetic-relay':'Kinetic Relay','tabletop-bot-arena':'Tabletop Bot Arena (preview)','pocket-golf':'Pocket Golf','target-garden':'Target Garden (preview)','orbital-courier':'Orbital Courier (preview)','clockwork-quest':'Clockwork Quest (preview)','memory-garden':'Memory Garden (preview)',browser:'Browser',terminal:'Terminal — guest',files:'Home — Files',text:'Untitled — Text Editor','document-editor':'Untitled — Document Editor','pdf-viewer':'PDF Viewer',spreadsheet:'Untitled — Spreadsheet','data-explorer':'Data Explorer','audio-editor':'Audio Editor','gcode-preview':'G-code Preview','excalidraw':'Excalidraw','svg-editor':'SVG-edit','diagrams-net':'diagrams.net',notebook:'Python Notebook','arduino-simulator':'Arduino Simulator','pico-simulator':'Pico Simulator','analog-workbench':'Analog Workbench','circuitjs':'Circuit Simulator','jsketcher':'jSketcher','electronics-design':'Electronics Design','digital-logic':'Digital Logic','embroidery-studio':'Embroidery Studio','stitch-converter':'Stitch Converter',replicad:'Replicad','kiri-moto':'Kiri:Moto','mesh-tool':'Mesh:Tool','image-editor':'Image Editor',calculator:'Calculator',help:'Desktop help'};
    const offset=(this.nextId%5)*35;
    const width=this.workWidth(),height=this.viewport.clientHeight;
    const w={id:this.nextId++,app,title:title||personal?.name||names[app]||applicationName(app),workspace:companion?beside.workspace:this.current,
      w:Math.min(app==='qcodex'?1000:820,Math.round(width*.8)),h:Math.min(app==='qcodex'?680:540,Math.round(height*.8))};
    // Only a window opened by the current phone app has a return target.
    if(this.singleApp&&companion)w.returnTo=beside.id;
    else if(this.singleApp && this.active!==null){
      const origin=this.windows.find(item=>item.id===this.active && !item.minimized &&
        item.workspace===this.current && accountWindow(item));
      if(origin)w.returnTo=origin.id;
    }
    if(recordContext)w.recordContext=recordContext;
    if((app==='text'||app==='calculator'||app==='narrator') && !matchMedia('(pointer: coarse)').matches)w.focusWhenReady=true;
    w.x=Math.min(170+offset,Math.floor((width-w.w)/2));
    w.y=Math.min(80+offset,Math.floor((height-w.h)/2));
    this.toggleMaximize(w);
    if(personal)w.ownerSub=personal.ownerSub;
    // Bind the signed-in companion while the editor loads. Its native adapter
    // still has to register this owner before the editor can be linked.
    if(companion)w.ownerSub=beside.ownerSub;
    if(companion&&app==='photocraft'&&typeof source.photoSettings==='string')
      w.photocraftNewSettings=source.photoSettings;
    if(companion&&app==='cadcraft'&&typeof source.metric==='boolean')
      w.cadcraftNewSettings=JSON.stringify({metric:source.metric});
    if(companion&&app==='opencadstudio'&&source.metric===true)
      w.opencadstudioNewSettings=JSON.stringify({metric:true});
    if(['cardboard-studio','moodle','open-webui','ai-chat','assistant','qcodex','account-management','webos-chat','remote-desktop','turnover','town-clerk','motion-studio','mailcraft','ledger','gpu-text','image-studio'].includes(app))w.ownerSub=signedInSubject();
    const paired=beside&&(!background||beside.workspace!==this.current)&&this.placeCompanion(beside,w);
    this.windows.push(w);
    if(!background){
      if(!paired)this.active=w.id;
      else if(fromFiles)this.active=beside.id;
      this.closePopups();
    }
    this.render();return w;
  }
  cancelPendingAppFocus(){
    const active=this.windows.find(w=>w.id===this.active);
    if(active)active.focusWhenReady=false;
  }
  showTasks(app,windows,anchor) {
    this.cancelPendingAppFocus();
    const popup=make('div','task-popup window-switcher popup');
    const workspace=this.current;
    popup.stillApplies=()=>{
      if(this.current!==workspace)return false;
      const current=this.windows.filter(w=>w.app===app&&w.workspace===workspace&&accountWindow(w));
      return current.length===windows.length&&current.every((w,i)=>w===windows[i]);
    };
    popup.style.top=this.localTop(anchor)+'px';popup.style.left=this.localLeft(anchor)+'px';
    const name=accountApp(app)?.name||applicationDisplayNames[app]?.[1]||desktopMenu.find(entry=>({'Microduck':'microduck','Falling Blocks (preview)':'falling-blocks','Owl Companion (preview)':'owl-companion','Physics Playground (preview)':'physics-playground','Snake Garden (preview)':'snake-garden','Snake Garden':'snake-garden','Clockwork Room (preview)':'clockwork-room','Chess Study (preview)':'chess-study','Solitaire (preview)':'solitaire','Sky Courier (preview)':'sky-courier','Marble Works (preview)':'marble-works','Stack & Balance (preview)':'stack-balance','Crystal Defense (preview)':'crystal-defense','Drone Circuit (preview)':'drone-circuit','Reactive Control Desk (preview)':'reactive-control-desk','Story Cards (preview)':'story-cards','Expression Puppet (preview)':'expression-puppet','Rhythm Garden (preview)':'rhythm-garden','Rhythm Garden':'rhythm-garden','Lantern Leap (preview)':'lantern-leap','Garden Defense (preview)':'garden-defense','Garden Defense':'garden-defense','Pocket Rally (preview)':'pocket-rally','Pocket Rally':'pocket-rally','Sling Targets (preview)':'sling-targets','Gravity Pinball (preview)':'gravity-pinball','Kinetic Relay (preview)':'kinetic-relay','Kinetic Relay':'kinetic-relay','Tabletop Bot Arena (preview)':'tabletop-bot-arena','Pocket Golf (preview)':'pocket-golf','Pocket Golf':'pocket-golf','Target Garden (preview)':'target-garden','Orbital Courier (preview)':'orbital-courier','Clockwork Quest (preview)':'clockwork-quest','Memory Garden (preview)':'memory-garden','Browser (in development)':'browser','Terminal':'terminal','Files':'files','Text Editor':'text','Document Editor':'document-editor','Spreadsheet':'spreadsheet','Data Explorer (Perspective)':'data-explorer','Audio Editor':'audio-editor','G-code Preview':'gcode-preview','Excalidraw':'excalidraw','SVG-edit':'svg-editor','diagrams.net':'diagrams-net','Python Notebook — Browser':'notebook','Arduino Simulator':'arduino-simulator','Pico Simulator':'pico-simulator','Circuit Simulator':'circuitjs','jSketcher':'jsketcher','Electronics Design':'electronics-design','Digital Logic':'digital-logic','Embroidery Studio':'embroidery-studio','Stitch Converter':'stitch-converter','Replicad':'replicad','Kiri:Moto':'kiri-moto','Mesh:Tool':'mesh-tool','PDF Viewer':'pdf-viewer','Image Editor':'image-editor','Calculator':'calculator','Help':'help'}[entry.name])===app)?.name||app;
    popup.append(textButton('New '+name+' window',()=>this.launch(app),'new-window'));
    for(const [index,w] of windows.entries()) {
      const label=displayedWindowTitle(w)+' · '+(index+1)+' · Workspace '+(w.workspace+1)+(w.minimized?' · minimized':w.id===this.active?' · active':'');
      const b=button('Switch to '+label,event=>{
        this.activateWindow(w);
        if(!this.restoreWorkspaceInput(w)&&event.detail===0){
          const win=$('[data-window="'+w.id+'"]',this.root);
          if(win)$('.window-controls [aria-label="Minimize"]',win)?.focus({preventScroll:true});
        }
      });b.dataset.windowId=String(w.id);
      const preview=make('div','task-preview');preview.append(make('div'),document.createTextNode(label));b.append(preview,document.createTextNode(label));popup.append(b);
    }
    popup.append(textButton(this.pins.includes(app)?'Unpin from panel':'Pin to panel',()=>{
      const pinned=!this.pins.includes(app),workspace=this.current;
      this.closePopups();
      void panelPins?.setPinned(workspace,app,pinned).catch(error=>feedback('Could not update the app bar. '+error.message));
    },'pin'));this.root.append(popup);this.popupBackdrop();this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor));
    return popup;
  }
  positionPopup(popup,x,y){
    const width=this.workWidth(),height=this.viewport.clientHeight,gap=this.mobile?8:4;
    popup.style.maxWidth=Math.max(1,width-gap*2)+'px';
    if(this.mobile)popup.style.width=Math.max(1,width-gap*2)+'px';
    popup.style.maxHeight=Math.max(1,height-gap*2)+'px';
    if(popup.classList.contains('menu-pane')&&Number(popup.dataset.depth)===0){x=width-popup.offsetWidth-gap;y=height-popup.offsetHeight-gap;}
    else if(popup.classList.contains('menu-pane')&&!this.mobile){const prior=this.root.querySelector('.menu-pane[data-depth="'+(Number(popup.dataset.depth)-1)+'"]');if(prior)x=prior.offsetLeft-popup.offsetWidth+1;}
    else if(!popup.classList.contains('menu-pane'))x=width-popup.offsetWidth-gap;
    const left=Math.max(gap,Math.min(x,width-popup.offsetWidth-gap));
    const top=Math.max(gap,Math.min(y,height-popup.offsetHeight-gap));
    popup.style.left=left+'px';popup.style.top=top+'px';
  }
  localLeft(anchor) { if(!anchor)return 20;return Math.max(0,Math.min(resolution[0]-305,(anchor.getBoundingClientRect().left-this.root.getBoundingClientRect().left)/this.scaleFactor)); }
  localTop(anchor) {return anchor?(anchor.getBoundingClientRect().top-this.root.getBoundingClientRect().top)/this.scaleFactor:0;}
  appendNetworkInfo(popup){
    // This menu describes the guest computer. The Cardboard edition has
    // no guest runtime and should never ask for its network permissions.
    if(this.isCardboardDesktop)return;
    const session=currentSession;
    const status=make('p','','Guest networking: loopback only. Try ping -c 2 localhost.');
    popup.append(make('h4','','Network'),make('div','status-line','Browser: '+(navigator.onLine?'online':'offline')),status);
    guestNetworkAuthority(session)?.status().then(expires=>{
      if(expires&&currentSession===session&&status.isConnected)status.textContent='Guest networking is available for this account.';
    }).catch(()=>{});
  }
  showStatus(type,anchor) {
    const popup=make('div','status-popup popup');popup.dataset.statusType=type;popup.style.top=this.localTop(anchor)+'px';
    popup.style.left=this.localLeft(anchor)+'px';
    const title={workspaces:'Workspaces',volume:'Volume',clock:'Date & time',account:sessionName()};
    popup.append(make('h3','',title[type]));
    if(type==='workspaces') {
      const grid=make('div','workspace-switcher');grid.setAttribute('aria-label','Choose workspace');
      for(let i=0;i<this.config.workspaceCount;i++){
        const b=button('Workspace '+(i+1),()=>this.switchWorkspace(i),'workspace-choice'+(this.current===i?' selected':''));b.setAttribute('aria-pressed',String(this.current===i));
        this.windows.filter(w=>w.workspace===i&&!w.minimized&&accountWindow(w)).forEach(w=>{const m=make('span','mini-window');m.dataset.windowId=w.id;m.style.cssText='left:'+100*w.x/this.workWidth()+'%;top:'+100*w.y/resolution[1]+'%;width:'+100*w.w/this.workWidth()+'%;height:'+100*w.h/resolution[1]+'%;';b.append(m);});
        b.append(make('span','workspace-number',String(i+1)));grid.append(b);
      }
      popup.append(grid);
    }
    else if(type==='volume'){popup.append(make('p','','No desktop audio apps are running. Browser audio is managed by your device.'));}
    else if(type==='clock'){
      const now=new Date();
      popup.append(make('div','status-line clock-date',now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'})),make('div','status-line clock-time',now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})));
    }
    else {
      popup.append(make('div','status-line',currentSession?.public.kind==='registered'?'Signed in':'Guest session'));
      if(currentSession?.public.kind==='registered'){popup.append(textButton('Sign out',async()=>{if(accountTransition)return;try{await endSession();}catch(error){feedback(error.message);}}));if(identityConfig?.browserRelay)popup.append(textButton('Browser licenses & source',showBrowserSources));}
      else if(identityConfig?.identity.mode==='server'&&identityConfig.accounts?.actions?.includes('signin')){
        popup.append(make('p','',"This service is only for David's KSU friends and family. Anyone else using it is violating the terms of service. This restriction is not currently enforced."));
        const actions=make('div','account-actions');
        const unfinished=guestPromotion?.guest===currentSession;
        if(unfinished)popup.append(make('p','','Your guest files are still here. Sign in to the same account to finish the transfer.'));
        for(const [mode,label] of [['register','Register'],['signin','Sign in']]){
          const b=textButton(label,()=>this.showAccountForm(mode,anchor));
          b.dataset.accountAction=mode;b.disabled=accountTransition||(unfinished&&mode==='register');actions.append(b);
        }
        popup.append(actions);
      }else popup.append(make('p','','Accounts are unavailable in this preview.'));
      this.appendNetworkInfo(popup);popup.append(textButton('Device storage',()=>this.showDeviceStorage(anchor)));if(currentSession)popup.append(textButton('End session',()=>endSession()));
    }
    if(type!=='workspaces')popup.append(textButton('Close',()=>this.closePopups()));this.root.append(popup);this.popupBackdrop();this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor));
  }
  showAccountForm(mode,anchor,resume){
    this.closePopups();
    const popup=make('div','status-popup account-popup popup'),form=make('form','account-form');
    popup.dataset.statusType='account';popup.setAttribute('aria-label',mode==='register'?'Register account':'Sign in');
    popup.append(make('h3','',mode==='register'?'Register':'Sign in'),make('p','',mode==='register'?'Register to keep your temporary files in your new account.':guestPromotion?'Sign in to the same account to finish transferring your guest files. Matching copies will be checked and skipped.'
      :enabledApp('terminal-arm64')?'Signing in moves files from this temporary workspace to your account. You can review duplicate names before anything is copied.'
      :'Signing in opens your existing account and discards your temporary guest files.'));
    const field=(name,label,type,autocomplete)=>{const wrapper=make('label','',label),input=make('input');input.name=name;input.type=type;input.required=true;input.autocomplete=autocomplete;input.setAttribute('aria-label',label);input.maxLength=type==='password'?(mode==='register'?64:256):28;input.minLength=type==='password'?1:3;if(type!=='password'){input.pattern='[a-zA-Z][a-zA-Z0-9]{2,27}';input.autocapitalize='none';input.spellcheck=false;}wrapper.append(input);form.append(wrapper);return input;};
    const username=field('username','Username','text','username'),password=field('password','Password','password',mode==='register'?'new-password':'current-password');
    const confirmation=mode==='register'?field('confirmation','Confirm password','password','new-password'):null;
    const offer=identityConfig?.codiCoin?.signupTerms;
    if(mode==='register'&&offer){
      const cc=new Intl.NumberFormat(), hours=offer.periods*offer.periodHours;
      const term=hours%24===0?(hours===24?'1 day':hours/24+' days'):hours+' hours';
      const funds=offer.periods===1?'All '+cc.format(offer.serviceAvailable)+' CC is available for services.':
        cc.format(offer.protected)+' CC is reserved for renewals and '+cc.format(offer.serviceAvailable)+' CC is available for services.';
      const recovery=offer.recoveryDays===1?'24 hours':offer.recoveryDays+' days';
      form.append(make('p','account-hint','You receive '+cc.format(offer.welcome)+' trial CC and '+term+' of guaranteed access. '
        +'The first four hours are included. Each four-hour renewal costs '+cc.format(offer.renewalPrice)+' CC. '+funds
        +' If a renewal is unfunded, you have '+recovery+' to recharge or export your work.'));
    }
    form.append(make('p','account-hint',mode==='register'?'Username: 3–28 letters or numbers, starting with a letter. Password: 4–32 characters.':'Enter your username and password.'));
    const progress=make('p','account-hint'),error=make('p','account-error');
    progress.hidden=true;error.setAttribute('role','alert');error.tabIndex=-1;form.append(progress,error);
    if(resume){username.value=resume.name;error.textContent=resume.message;}
    const actions=make('div','account-actions'),submit=make('button','',mode==='register'?'Register':'Sign in');submit.type='submit';
    const keyboard=textButton('Keyboard',()=>{setScreenKeyboardEnabled(true);username.focus({preventScroll:true});});keyboard.type='button';
    const cancel=textButton('Cancel',()=>this.closePopups());cancel.type='button';actions.append(submit,keyboard,cancel);form.append(actions);
    for(const action of actions.children)action.style.minWidth='max-content';
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(accountTransition)return;error.textContent='';
      const length=Array.from(password.value).length,maximum=mode==='register'?32:128;if(length<4||length>maximum||/[\u0000-\u001f\u007f-\u009f\p{Cs}]/u.test(password.value)){error.textContent='Password must be 4–'+maximum+' characters without control characters.';return;}
      if(confirmation&&password.value!==confirmation.value){error.textContent='Passwords do not match.';return;}
      const name=username.value,secret=password.value;password.value='';if(confirmation)confirmation.value='';
      submit.disabled=true;cancel.disabled=true;submit.textContent=mode==='register'?'Registering…':'Signing in…';
      let lastAnnouncement=0;
      try{
        await changeAccount(mode,name,secret,()=>form.isConnected,text=>{
          if(!form.isConnected || progress.textContent===text)return;
          const first=progress.hidden;
          progress.hidden=false;progress.textContent=text;
          if(first)this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor));
          // The live region is outside the inert desktop. Avoid announcing every tiny file.
          const now=Date.now();
          if(first || now-lastAnnouncement>=1000){feedback(text);lastAnnouncement=now;}
        });
        // Registration can succeed even if a later layout or edit check stops sign-in.
        if(mode==='register' && form.isConnected && guestPromotion?.guest===currentSession)
          this.showAccountForm('signin',anchor,{name,message:'Your account was created. Keep this tab open and sign in to finish the transfer.'});
      }catch(failure){
        if(!form.isConnected)return;
        if(!progress.hidden)feedback('');
        if(mode==='register' && guestPromotion?.guest===currentSession){
          this.showAccountForm('signin',anchor,{name,message:failure.message});
        }else{
          progress.hidden=true;error.textContent=failure.message;
          this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor));
          error.focus();
        }
      }finally{
        progress.hidden=true;progress.textContent='';
        submit.disabled=false;cancel.disabled=false;submit.textContent=mode==='register'?'Register':'Sign in';
      }
    });
    if(this.isCardboardDesktop){
      const heading=popup.querySelector('h3');
      if(heading)heading.textContent=mode==='register'?'Create a WebOS account':'Sign in to Cardboard Studio';
      if(mode==='signin'){
        const hint=form.querySelector('.account-hint');
        if(hint)hint.textContent='Use the same username and password as ksu.codes.';
      }
      const alternate=mode==='signin'?'register':'signin';
      if(identityConfig?.accounts?.actions?.includes(alternate)){
        const swap=textButton(alternate==='register'?'Register':'Sign in',()=>{
          if(!submit.disabled)this.showAccountForm(alternate,anchor);
        });
        swap.type='button';actions.append(swap);actions.style.flexWrap='wrap';
      }
    }
    popup.append(form);this.root.append(popup);applyScreenKeyboardPolicy(form);this.popupBackdrop();this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor));
    if(resume)error.focus();
  }
  async showDeviceStorage(anchor){
    this.closePopups();const popup=make('div','status-popup popup'),status=make('p','','Checking browser storage…');popup.setAttribute('aria-label','Device storage');
    const details = viewerProfile.offlineCache
      ? 'Keep downloaded app code, Linux boot files and voice models on this device. This does not save your running Linux session, unsaved documents, passwords or private server files.'
      : 'Open WebOS while connected. If the connection drops, you can keep working in supported apps that are already open. Clearing site data can remove work saved only on this device.';
    status.setAttribute('role','status');
    popup.append(make('h3','','Device storage'),make('p','',details),status);
    if(viewerProfile.offlineCache){
      const keep=textButton('Keep loaded app files on this device',async()=>{
        keep.disabled=true;status.textContent='Requesting storage and caching files already loaded by this tab…';
        try{const module=await deviceCacheModule,result=await module.keepLoadedAppFiles();if(popup.isConnected)status.textContent=result.items+' app files cached ('+Math.round(result.bytes/1048576)+' MiB). '+(result.persistent?'The browser granted persistent storage.':'The browser did not grant persistent storage; cached files may be evicted.')+' Clearing site data removes them. Server files are unaffected.';}
        catch(error){if(popup.isConnected)status.textContent='Could not finish caching: '+error.message+'. The server remains available as the normal source.';}finally{keep.disabled=false;}
      });
      popup.append(keep);
    }
    popup.append(textButton('Close',()=>this.closePopups()));this.root.append(popup);this.popupBackdrop();this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor));
    try{const info=await (await deviceCacheModule).deviceStorageInfo();if(popup.isConnected)status.textContent='This domain uses approximately '+Math.round((info.usage||0)/1048576)+' MiB of the browser’s estimated '+Math.round((info.quota||0)/1048576)+' MiB allowance. '+(info.persistent?'Storage is persistent.':'Storage is currently best effort.')+(info.updateWaiting?' An app update will activate after existing tabs close.':'');}catch(error){if(popup.isConnected)status.textContent=error.message;}
  }
  async requestWindowClose(w) {
    const appView=this.root.querySelector(`[data-window="${w.id}"]`)?.appView;
    if(typeof appView?.requestClose==='function'){if(w.closePending)return;w.closePending=true;try{if(await appView.requestClose({scope:'window'})!==true)return;if(appView.lifecycle?.commitClose)await appView.lifecycle.commitClose();}catch(error){feedback(error.message);return;}finally{w.closePending=false;}}
    // The mounted operation owns local commit/acknowledgement, not the app's
    // dirty flag or peer-derived busy state. Forced disposal remains separate.
    const pendingLocalWrite=()=>{
      const operations=this.root.querySelector(`[data-window="${w.id}"]`)?.appView?.documentOperations;
      const operation=operations?.state;
      if(operation?.phase==='local-write'&&operation.kind!==null&&!operation.disposed){feedback('Wait for the file to finish saving on this device before closing.');return true;}
      return false;
    };
    if(pendingLocalWrite())return;
    const dirty=()=>windowHasChanges(w);
    const close=()=>{
      if(!this.windows.includes(w)||pendingLocalWrite())return;
      if(w.app==='terminal')closeTerminal(w.id);
      if(w.previewBytes)w.previewBytes.fill(0);
      this.restoreCompanion(w);
      this.windows=this.windows.filter(n=>n.id!==w.id);
      if(this.active===w.id){
        const origin=this.singleApp && w.returnTo!==undefined && this.windows.find(item=>
          item.id===w.returnTo && !item.minimized && item.workspace===this.current && accountWindow(item));
        this.active=origin ? origin.id : null;
      }
      this.render();
      if(this.singleApp && this.active===null)this.root.querySelector('.app-menu-button')?.focus({preventScroll:true});
    };
    if(!dirty()){close();return;}
    if(w.closeDialog?.isConnected)return;
    const dialog=document.createElement('dialog');dialog.className='codi-confirm-dialog';dialog.setAttribute('aria-labelledby','codi-close-title-'+w.id);dialog.setAttribute('aria-describedby','codi-close-message-'+w.id);
    const title=make('h2','','Unsaved changes');title.id='codi-close-title-'+w.id;
    const message=make('p','',w.microduck?.dirty?'Close '+w.title+'? The live simulation state is not fully saved and will end.':'Close '+w.title+' and discard its unsaved changes?');message.id='codi-close-message-'+w.id;
    const controls=make('div','codi-confirm-actions');
    const finish=discard=>{if(!dialog.isConnected)return;dialog.close();dialog.remove();delete w.closeDialog;if(discard)close();else this.root.querySelector(`[data-window="${w.id}"] [aria-label="Close"]`)?.focus();};
    controls.append(textButton('Keep editing',()=>finish(false)),textButton('Discard changes',()=>finish(true),'codi-confirm-danger'));dialog.append(title,message,controls);document.body.append(dialog);w.closeDialog=dialog;
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});dialog.showModal();controls.firstElementChild.focus();
  }
  bindDocumentTitle(w) {
    if(!['pdf-viewer','spreadsheet','document-editor','image-editor','replicad','data-explorer','digital-logic','circuitjs','arduino-simulator','falling-blocks','lantern-leap','garden-defense','gravity-pinball','kinetic-relay','sky-courier','pocket-rally','sling-targets','stack-balance','physics-playground','tabletop-bot-arena'].includes(w.app))return;
    if(Object.getOwnPropertyDescriptor(w,'title')?.set)return;
    let title=w.title;
    // These apps set w.title after an asynchronous open or save. A full
    // render here would replace the Desktop controls and disturb focus.
    Object.defineProperty(w,'title',{
      enumerable:true,configurable:true,get:()=>title,
      set:value=>{
        if(typeof value!=='string'||(value===title&&!w.previousGuestRevision))return;
        title=value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'�');
        if(!this.windows.includes(w)||!accountWindow(w))return;
        const win=this.root.querySelector('[data-window="'+w.id+'"]');
        if(!win)return;
        const label=displayedWindowTitle(w);
        win.querySelector('.caption-text').textContent=label;
        win.setAttribute('aria-label',label);
      }
    });
  }
  showWindowLayout(w,anchor){
    const wasOpen=anchor.getAttribute('aria-expanded')==='true';
    this.closePopups();
    if(wasOpen||anchor.hidden)return;
    this.cancelPendingAppFocus();
    w.focusWhenReady=false;
    const popup=make('div','task-popup window-layout-popup popup');
    popup.setAttribute('role','group');
    popup.setAttribute('aria-label','Window layout');
    popup.dataset.windowId=String(w.id);
    popup.layoutAnchor=anchor;
    popup.addEventListener('focusout',event=>{
      const next=event.relatedTarget;
      if(next&&popup.isConnected&&!popup.contains(next)&&next!==anchor)this.closePopups();
    });
    const arrange=side=>{
      delete w.restore;
      delete w.desktopRect;
      delete w.desktopRestore;
      delete w.tileSlot;
      w.tileSide=side;
      w.rolled=false;
      this.activateWindow(w);
      if(!this.restoreWorkspaceInput(w))anchor.focus({preventScroll:true});
    };
    const options=this.workWidth()>=600?[['Left half','left'],['Right half','right']]:[];
    options.push(['Top half','top'],['Bottom half','bottom']);
    for(const [label,side] of options)popup.append(textButton(label,()=>arrange(side)));
    this.root.append(popup);
    this.popupBackdrop();
    this.positionPopup(popup,this.localLeft(anchor),this.localTop(anchor)+anchor.offsetHeight);
    anchor.setAttribute('aria-expanded','true');
    popup.firstElementChild.focus({preventScroll:true});
  }
  focusWindowInPlace(w,win){
    if(this.active===w.id)return;
    const prior=this.active;
    this.active=w.id;
    // This fast path does not call render(). Retire the prior terminal
    // visibility even if focus comes straight back in the same tick.
    if(typeof recordReviewVisibility==='function'){
      for(const target of this.windows)
        if(target.app==='qcodex'&&(target.id===prior||target===w))recordReviewVisibility(this,target);
    }
    this.root.querySelectorAll('.window.focused').forEach(n=>this.setWindowFocus(n,false));
    this.setWindowFocus(win,true);
    this.root.querySelectorAll('.task').forEach(n=>{
      const active=n.dataset.app===w.app;
      n.classList.toggle('active',active);
      n.setAttribute('aria-pressed',String(active));
    });
  }
  // Pointer events inside an iframe never bubble to the parent window. A
  // trusted boundary event (also generated for taps) or keyboard traversal
  // must match the browser's actual focus transition into this chat frame.
  trackChatFrameFocus(w,bar,valid,signal){
    if(!['ai-chat','open-webui'].includes(w?.app))return;
    const opts={signal,capture:true};
    let pointer,tab;
    const reset=()=>{pointer=tab=null;};
    window.addEventListener('pointerdown',reset,opts);
    window.addEventListener('mouseover',event=>{
      if(!event.isTrusted)return;
      reset();
      const frame=event.target;
      if(frame instanceof HTMLIFrameElement&&frame.parentElement===bar.parentElement){
        pointer={frame,x:event.clientX,y:event.clientY};
      }
    },opts);
    window.addEventListener('keydown',event=>{
      if(!event.isTrusted)return;
      reset();
      if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey)tab={event,at:performance.now()};
    },opts);
    window.addEventListener('keyup',reset,opts);
    window.addEventListener('blur',event=>{
      const frame=document.activeElement,hit=pointer,key=tab;
      reset();
      if(!event.isTrusted||this.active===w.id||document.hidden||document.querySelector('dialog[open]')||
         !(frame instanceof HTMLIFrameElement)||!bar.isConnected||frame.parentElement!==bar.parentElement||
         !this.windows.includes(w)||this.current!==w.workspace||w.minimized||w.rolled||!valid())return;
      const win=bar.closest('.window[data-window]');
      if(!win||win.dataset.window!==String(w.id)||!this.root.contains(win)||win.hidden||win.inert||
         !frame.getClientRects().length)return;
      const keyboard=key&&!key.event.defaultPrevented&&performance.now()-key.at<1000;
      if(!keyboard&&(!navigator.userActivation?.isActive||hit?.frame!==frame||
          document.elementFromPoint(hit.x,hit.y)!==frame))return;
      // Do not move focus, re-render the iframe, issue a command or change access.
      this.focusWindowInPlace(w,win);
    },{signal});
  }
  renderWindow(w) {
    this.bindDocumentTitle(w);
    this.fitWindow(w);
    const win=make('section','window'+(this.active===w.id?' focused':'')+(w.rolled?' rolled':''));
    win.dataset.window=w.id;win.dataset.appId=w.app;win.setAttribute('aria-label',displayedWindowTitle(w));win.style.left=w.x+'px';win.style.top=w.y+'px';
    win.style.width=w.w+'px';win.style.height=(w.rolled?this.config.titleHeight+reference.frameBorderBottom:w.h)+'px';
    this.trackWorkspaceInput(w,win);
    win.addEventListener('pointerdown',()=>this.focusWindowInPlace(w,win));
    const caption=make('div','window-caption');caption.append(appIcon(w.app),make('span','caption-text',displayedWindowTitle(w)));
    const controls=make('div','window-controls');
    const actions=[
      [w.rolled?'Unroll':'Roll up',w.rolled?'M5 9 L12 16 L19 9':'M5 16 L12 9 L19 16',()=>{w.rolled=!w.rolled;}],
      ['Minimize','M4 19 H20',()=>{w.minimized=true;this.active=null;}],
      [w.restore?'Restore':'Maximize','M5 5 H19 V19 H5 Z',()=>this.toggleMaximize(w),'window-maximize'],
      ['Window layout','M3 5 H21 V19 H3 Z M12 5 V19',()=>{
        this.showWindowLayout(w,$('.window-layout',controls));
        return false;
      },'window-layout'],
      ['Close','M5 5 L19 19 M19 5 L5 19',()=>{this.requestWindowClose(w);return false;}]
    ];
    actions.forEach(([name,path,action,controlClass])=>{
      const b=button(name,event=>{
        if(action()===false)return;
        this.closePopups();this.render();
        if(w.minimized){
          const target=this.singleApp?'.app-menu-button':'.tasks button[data-app="'+CSS.escape(w.app)+'"]';
          $(target,this.root)?.focus();
        }else if(event.detail)this.restoreWorkspaceInput(w,b);
      },controlClass);b.title=name;
      if(controlClass==='window-layout')b.setAttribute('aria-expanded','false');
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');
      const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',path);svg.append(p);b.append(svg);controls.append(b);
    });
    caption.append(controls);caption.addEventListener('dblclick',e=>{if(!this.singleApp&&!e.target.closest('button')){actions[2][2]();this.render();}});
    this.drag(caption,w,win,false);win.append(caption,this.windowContent(w));applyScreenKeyboardPolicy(win);
    const resize=make('div','resize-handle');
    resize.setAttribute('role','group');
    resize.setAttribute('aria-label','Resize window');
    resize.setAttribute('aria-description','Use the arrow keys to adjust the width and height.');
    resize.addEventListener('keydown',event=>{
      if(this.singleApp||w.rolled||event.altKey||event.ctrlKey||event.metaKey)return;
      const step=event.shiftKey?64:24;
      const deltas={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
      if(!Object.hasOwn(deltas,event.key))return;
      event.preventDefault();
      event.stopPropagation();
      const [dx,dy]=deltas[event.key],{w:width,h:height}=w;
      this.resizeWindow(w,width+dx,height+dy);
      if(w.w===width&&w.h===height)return;
      this.clearWindowArrangement(w);
      this.scale();
      this.saveLayout();
    });
    this.drag(resize,w,win,true);win.append(resize);this.root.append(win);
  }
  clearWindowArrangement(w){
    delete w.desktopRect;
    delete w.desktopRestore;
    delete w.tileSide;
    delete w.tileSlot;
    delete w.restore;
  }
  resizeWindow(w,width,height){
    const areaWidth=this.workWidth();
    w.w=Math.min(areaWidth-w.x,Math.max(Math.min(340,areaWidth),width));
    w.h=Math.min(resolution[1]-w.y,Math.max(this.config.titleHeight+90,height));
  }
  drag(handle,w,win,resize) {
    handle.addEventListener('pointerdown',e=>{
      if(this.singleApp||e.target.closest('button')||e.button!==0)return;
      // A title drag cancels native focus. Only hand back an existing
      // shell if no other field or popup owned the keyboard at drag start.
      const resumeShell=!resize&&win.shellInput&&win.workspaceInput===win.shellInput&&
        (document.activeElement===document.body||document.activeElement?.matches('textarea.terminal-input'))&&
        !this.root.querySelector('.popup');
      if(e.pointerType==='mouse')e.preventDefault();
      this.closePopups();
      const start={x:e.clientX,y:e.clientY,wx:w.x,wy:w.y,ww:w.w,wh:w.h};handle.setPointerCapture(e.pointerId);
      const move=event=>{
        const dx=(event.clientX-start.x)/this.scaleFactor,dy=(event.clientY-start.y)/this.scaleFactor;
        if(Math.abs(dx)>1||Math.abs(dy)>1)this.clearWindowArrangement(w);
        if(resize){
          this.resizeWindow(w,start.ww+dx,start.wh+dy);
          win.style.width=w.w+'px';win.style.height=w.h+'px';
        }
        else{w.x=Math.max(0,Math.min(Math.max(0,this.workWidth()-w.w),start.wx+dx));w.y=Math.max(0,Math.min(resolution[1]-this.config.titleHeight,start.wy+dy));win.style.left=w.x+'px';win.style.top=w.y+'px';}
      };
      const up=event=>{
        handle.removeEventListener('pointermove',move);
        handle.removeEventListener('pointerup',up);
        handle.removeEventListener('pointercancel',up);
        handle.removeEventListener('lostpointercapture',up);
        this.scale();this.saveLayout();
        if(resumeShell&&event.isTrusted&&event.type==='pointerup'&&event.pointerId===e.pointerId&&
           !this.root.querySelector('.popup'))this.restoreWorkspaceInput(w);
      };
      handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);handle.addEventListener('lostpointercapture',up);
    });
  }
  windowContent(w) {
    const body=make('div','window-content');
    if(isAccountApp(w.app))return publicAppContent('personal-template',this,w);
    return publicAppContent(['kiri-moto','mesh-tool'].includes(w.app)?'grid-tools':w.app,this,w);
  }
}
function updateScaleNote() {}
function renderPreviews(){
  if(surfaces.size)return;
  const desktop=new Desktop(document.querySelector('#previews'),settings,'Desktop');
  surfaces.set('Desktop',desktop);
}
renderPreviews();
if(viewerProfile.speech)initializeVoiceControl();
// Mounted views report actual unsaved/pending work synchronously. Draft
// checkpoints run while editing; an unload handler is only a warning gate.
window.addEventListener('beforeunload',event=>{
  // beforeunload is synchronous. A changed guest workspace may still hold
  // tab-only files, even after an editor reported a successful local save.
  const guest=temporaryWorkspaces.get(currentSession);
  if(guest && (guestPromotion||guest.revision)){event.preventDefault();event.returnValue='';return;}
  for(const desktop of surfaces.values())for(const win of desktop.root.querySelectorAll('.window')){
    const life=win.appView?.lifecycle;if(!life)continue;
    try{const state=life.snapshot();if(!state.dirty&&!state.pending)continue;}catch{}
    event.preventDefault();event.returnValue='';return;
  }
});
window.addEventListener('pagehide',()=>{closeBrowserSourcePages();for(const surface of surfaces.values())surface.saveLayout();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const surface of surfaces.values())surface.saveLayout();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const desktop of surfaces.values())desktop.closePopups();});
function initializeVoiceControl(){
  const dock=make('div','voice-control');dock.id='voice-control';
  const note=make('span','voice-note','Select a text field, then tap the microphone.');note.setAttribute('role','status');note.setAttribute('aria-live','polite');
  const microphone='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>';
  const stopIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>';
  const mic=button('Start voice input',null,'voice-button');mic.title='Tap to start voice input';mic.innerHTML=microphone;
  dock.hidden=true;
  const dismiss=button('Hide voice input',()=>hideVoice(),'voice-dismiss');dismiss.textContent='×';dismiss.title='Hide voice input';
  dock.append(note,mic,dismiss);document.body.append(dock);
  let lastInput=null,activeJob=null,phase='',speech,busy=false,noticeTimer;
  const editable=el=>el?.nodeType===1&&!el.disabled&&!el.readOnly&&
    (el.matches('textarea,input:not([type]),input[type=text i],input[type=search i],input[type=url i],input[type=email i],input[type=tel i]')||el.isContentEditable);
  const ranges=new WeakMap(), observedDocuments=new WeakSet();
  function remember(el,win){
    if(!win)return;
    if(lastInput?.el!==el||lastInput?.win!==win)lastInput={el,win};
    if(editable(el)&&el.ownerDocument===document)applyScreenKeyboardPolicy(el);
  }
  function observeInputs(doc,ownerWindow){
    if(!doc||observedDocuments.has(doc))return;
    observedDocuments.add(doc);
    const owner=el=>ownerWindow||el?.closest?.('.window,dialog,[role=dialog]')||
      (el?.matches?.('input,textarea,[contenteditable]')?el.closest('#previews'):null);
    function track(event){
      const path=event.composedPath(), el=path[0];
      if(path.includes(dock))return;
      const win=owner(el)||path.find(node=>node?.matches?.('.window'));
      if(!win)return;
      const target=path.find(node=>node?.matches?.('[data-serial-view],[data-webos-voice-target],input,textarea,[contenteditable]'));
      if(target&&!target.matches('[data-serial-view],[data-webos-voice-target]')&&!editable(target)){remember(null,win);return;}
      if(target)remember(target,win);
      else if(lastInput?.win!==win||el?.matches?.('input,textarea,select,[contenteditable=false]'))remember(null,win);
    }
    doc.addEventListener('focusin',track,true);
    doc.addEventListener('pointerdown',track,true);
    doc.addEventListener('selectionchange',()=>{
      const sel=doc.getSelection(),el=lastInput?.el;
      if(el?.isContentEditable&&sel?.rangeCount&&el.contains(sel.anchorNode)&&el.contains(sel.focusNode))ranges.set(el,sel.getRangeAt(0).cloneRange());
    });
    function observeFrame(frame){
      const win=owner(frame);
      if(!win)return;
      if(frame.matches('[data-webos-voice-target]')){
        for(const event of ['pointerdown','focusin'])frame.contentDocument?.addEventListener(event,()=>remember(frame,win),true);
      }else if(frame.contentDocument)observeInputs(frame.contentDocument,win);
    }
    doc.addEventListener('load',e=>{if(e.target?.localName==='iframe')observeFrame(e.target);},true);
    doc.querySelectorAll('iframe').forEach(observeFrame);
  }
  observeInputs(document,null);
  const inputObserver=new MutationObserver(records=>{
    // A modal makes controls outside it inert. Keep the microphone usable
    // while an app asks the user to type a filename or another value.
    if(!dock.isConnected||records.some(record=>record.attributeName==='open'||[...record.addedNodes].some(node=>node.matches?.('dialog[open]')))){
      const container=document.querySelector('#previews dialog:modal')||document.body;
      if(dock.parentNode!==container){container.append(dock);position();}
    }
    if(lastInput&&(!lastInput.win.isConnected||!lastInput.el?.isConnected))lastInput=null;
    for(const record of records)for(const node of record.addedNodes)if(node instanceof HTMLElement)applyScreenKeyboardPolicy(node);
  });
  inputObserver.observe(document.querySelector('#previews'),{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
  setScreenKeyboardEnabled(true);
  const message=text=>{clearTimeout(noticeTimer);note.textContent=text;note.hidden=!text;position();if(text&&!busy)noticeTimer=setTimeout(()=>{note.hidden=true;},4000);};
  const status=text=>{
    phase=text;busy=/Loading|Opening|Listening|Transcribing/.test(text);
    dock.dataset.state=/Listening/.test(text)?'listening':busy?'busy':'ready';
    mic.setAttribute('aria-pressed',String(/Listening/.test(text)));
    const listening=/Listening/.test(text);mic.innerHTML=listening?stopIcon:microphone;
    mic.setAttribute('aria-label',listening?'Stop recording':busy?'Cancel voice input':'Start voice input');
    mic.title=listening?'Tap to stop recording':busy?'Tap to cancel':'Tap to start voice input';
    message(text||'Tap microphone to talk');
  };
  async function loadSpeech(){
    speech ??= await import(new URL('assets/speech/client.mjs',document.baseURI));
    return speech;
  }
  function insertWithFocus(input,edit){
    let previous=document.activeElement;
    while(previous?.localName==='iframe'&&previous.contentDocument?.activeElement)previous=previous.contentDocument.activeElement;
    const selection=previous?.isContentEditable?previous.ownerDocument.getSelection():null;
    const previousRange=selection?.rangeCount&&previous.contains(selection.anchorNode)&&previous.contains(selection.focusNode)
      ?selection.getRangeAt(0).cloneRange():null;
    try{
      input.focus({preventScroll:true});
      edit();
    }finally{
      if(previous!==input&&previous?.isConnected){
        previous.focus({preventScroll:true});
        if(previousRange&&previous.contains(previousRange.commonAncestorContainer)){
          selection.removeAllRanges();selection.addRange(previousRange);
        }
      }
    }
  }
  function destination(selected){
    if(!selected)return null;
    const {el:input,win}=selected;
    if(!input?.isConnected||!win.isConnected||win.hidden||!input.getClientRects().length||input.closest('[inert],[hidden]'))return null;
    if(typeof input.codiVoiceCapture==='function')return input.codiVoiceCapture();
    if(input.matches('.terminal-input,[data-serial-view]')){
      const vm=v86Instance;if(guestState!=='ready'||!vm)return null;
      const id=Number(win.dataset.window),session=terminalSessions.get(id);
      return {element:input,valid:()=>v86Instance===vm&&guestState==='ready'&&terminalSessions.get(id)===session&&!session?.exited,insert:text=>{win.querySelector('[data-serial-view]')?.followOutput?.();insertTerminalText(id,text);}};
    }
    if(!editable(input))return null;
    if(input.isContentEditable){
      const doc=input.ownerDocument,selection=doc.getSelection();
      const range=selection?.rangeCount&&input.contains(selection.anchorNode)&&input.contains(selection.focusNode)?selection.getRangeAt(0).cloneRange():ranges.get(input)?.cloneRange();
      if(!range)return null;
      const before=input.textContent;
      return {element:input,valid:()=>input.textContent===before&&input.contains(range.commonAncestorContainer),insert:text=>{
        insertWithFocus(input,()=>{
          selection.removeAllRanges();selection.addRange(range);
          if(!doc.execCommand('insertText',false,text))throw Error('The selected editor could not insert the transcript.');
        });
      }};
    }
    const before=input.value,start=input.selectionStart,end=input.selectionEnd;
    return {element:input,valid:()=>editable(input)&&input.value===before&&input.selectionStart===start&&input.selectionEnd===end,insert:text=>{
      if(start===null){
        insertWithFocus(input,()=>{
          if(!input.ownerDocument.execCommand('insertText',false,text))throw Error('The selected field could not insert the transcript.');
        });
      }else{
        input.setRangeText(text,start,end,'end');
        input.dispatchEvent(new InputEvent('input',{bubbles:true,composed:true,inputType:'insertText',data:text}));
      }
    }};
  }
  async function begin(){
    if(activeJob)return;
    const selected=lastInput,target=destination(selected);if(!target){message('Click a text field or terminal, then tap the microphone.');return;}
    // Focus tracking chooses the next recording. This one retains its own target.
    const token={window:selected.win,session:currentSession};activeJob=token;delete mic.dataset.error;
    try{
      const module=await loadSpeech();if(activeJob!==token||currentSession!==token.session)return;
      const valid=()=>activeJob===token&&currentSession===token.session&&token.window.isConnected&&target.element.isConnected&&target.valid();
      let delivery,deliveryError;
      await module.toggleVoice({terminal:target.element,status,sessionValid:valid,insert:text=>{
        if(valid())delivery=Promise.resolve(target.insert(text)).catch(error=>{deliveryError=error;});
      }});
      await delivery;
      if(deliveryError)throw deliveryError;
      if(activeJob===token&&!delivery&&!valid())message('The selected input changed. Voice text was discarded.');

    }catch(error){mic.dataset.error=error.message;status(error.name==='NotAllowedError'?'Allow microphone access, then tap the microphone again.':error.message||'Voice input failed.');}
    finally{if(activeJob===token)activeJob=null;}
  }
  let placement={x:1,y:1},drag=null,ignoreMicClick=false;
  function bounds(){const view=visualViewport,rail=surfaces.get('Desktop')?.panelWidth()||0;return {left:(view?.offsetLeft||0)+8,top:(view?.offsetTop||0)+8,width:Math.max(0,(view?.width||innerWidth)-dock.offsetWidth-rail-16),height:Math.max(0,(view?.height||innerHeight)-dock.offsetHeight-16)};}
  function position(){const box=bounds(),left=box.left+box.width*placement.x,top=box.top+box.height*placement.y;dock.style.left=left+'px';dock.style.top=top+'px';note.style.left=Math.max(box.left-left,Math.min(dock.offsetWidth-note.offsetWidth,box.left+box.width+dock.offsetWidth-left-note.offsetWidth))+'px';note.style.right='auto';const below=top-box.top<note.offsetHeight+8;note.style.top=below?'calc(100% + 8px)':'auto';note.style.bottom=below?'auto':'calc(100% + 8px)';}
  mic.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();ignoreMicClick=false;const rect=dock.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top};mic.setPointerCapture(e.pointerId);});
  mic.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!ignoreMicClick&&Math.hypot(dx,dy)<6)return;ignoreMicClick=true;const box=bounds();placement={x:box.width?Math.max(0,Math.min(1,(drag.left+dx-box.left)/box.width)):0,y:box.height?Math.max(0,Math.min(1,(drag.top+dy-box.top)/box.height)):0};position();});
  mic.addEventListener('pointerup',()=>{drag=null;});
  mic.addEventListener('pointercancel',()=>{drag=null;ignoreMicClick=true;});
  mic.addEventListener('lostpointercapture',()=>{drag=null;});
  function activateMicrophone(){
    if(/Listening/.test(phase))speech?.stopVoice();
    else if(activeJob||busy){speech?.cancelVoice();activeJob=null;status('Voice cancelled.');}
    else void begin();
  }
  function hideVoice(){dock.hidden=true;speech?.cancelVoice();activeJob=null;status('');}
  mic.addEventListener('click',()=>{if(ignoreMicClick){ignoreMicClick=false;return;}activateMicrophone();});
  dismiss.addEventListener('pointerdown',event=>event.preventDefault());
  mic.addEventListener('contextmenu',e=>e.preventDefault());
  document.addEventListener('visibilitychange',()=>{if(document.hidden){speech?.cancelVoice();activeJob=null;}});
  document.addEventListener('codi-desktop-blocked',()=>{lastInput=null;speech?.cancelVoice();activeJob=null;});
  voiceControl={activate(){dock.hidden=false;position();activateMicrophone();}};
  visualViewport?.addEventListener('resize',position);visualViewport?.addEventListener('scroll',position);window.addEventListener('resize',position);position();
}
function refreshTerminals(){for(const desktop of surfaces.values())desktop.render();updateScaleNote();}
function appendSerial(text){serialPending+=text;if(!serialFrame)serialFrame=requestAnimationFrame(flushSerial);}
function flushSerial(){
  serialFrame=0;if(!serialPending)return;serialScreen.feed(serialPending);serialPending='';
  const full=serialScreen.text();serialOutput.splice(0,serialOutput.length,full);
  if(!bootFailed&&full.includes('Kernel panic - not syncing')){failGuest('Linux stopped. See the terminal output above.');return;}

}
function serialKey(e){
  if(guestState!=='ready'||e.isComposing)return;
  if(e.metaKey||e.ctrlKey&&(['v','V'].includes(e.key)||e.shiftKey))return;
  if(e.ctrlKey&&e.key.toLowerCase()==='c'&&window.getSelection()?.toString())return;
  const keys={Enter:'\r',Backspace:'\x7f',Tab:'\t',Escape:'\x1b',ArrowUp:'\x1b[A',ArrowDown:'\x1b[B',ArrowRight:'\x1b[C',ArrowLeft:'\x1b[D',Home:'\x1b[H',End:'\x1b[F',Delete:'\x1b[3~',PageUp:'\x1b[5~',PageDown:'\x1b[6~'};
  let text=keys[e.key];
  if(e.ctrlKey&&/^[a-z]$/i.test(e.key))text=String.fromCharCode(e.key.toUpperCase().charCodeAt(0)-64);
  else if(!text&&e.key.length===1&&!e.ctrlKey)text=(e.altKey?'\x1b':'')+e.key;
  if(text){e.preventDefault();e.stopPropagation();const output=e.currentTarget?.closest('.terminal-content')?.querySelector('[data-serial-view]');output?.followOutput?.();sendTerminal(Number(output?.dataset.terminalId),text);}
}
async function recoverDesktopSession(){
  const session=currentSession;
  if(!session||accountTransition||sessionEnding||renewingIdentity)throw Error('Waiting for the current account operation.');
  renewingIdentity=true;
  try{
    const {refreshRecoveryPolicy}=await import('./assets/desktop/recovery-policy.mjs');
    await refreshRecoveryPolicy(identityConfig);
    if(currentSession!==session||accountTransition||sessionEnding)throw Error('Waiting for the current account operation.');
    // A local guest has no server account to renew. Keep its in-tab files and drafts.
    if(session.public.kind==='anonymous'&&!sessionAccounts.has(session))return;
    try{await renewAccountSession(session);}
    catch(error){
      if(error.status!==401||currentSession!==session)throw error;
      await endSession();
    }
  }finally{renewingIdentity=false;}
}
function loadAccountPanelPins(){
  panelPins.reset(signedInSubject()&&serverFilesAvailable()?serverFileContext:null);
  void panelPins.refresh().catch(error=>feedback('Could not load the app bar. '+error.message));
}
async function initializeSession(){
  const response=await fetch('config.json',{cache:'no-store'});
  if(!response.ok)throw Error('Identity configuration could not be loaded.');
  identityConfig=await response.json();
  const [services,panel]=await Promise.all([import('./assets/desktop/account-services.mjs'),import('./assets/desktop/panel-pins.mjs')]);
  accountServices=services;
  defaultPanelPins=panel.defaultPanelPins;
  panelPins=panel.createPanelPins(()=>{for(const surface of surfaces.values())surface.render();});
  desktopAgentOperations=null;
  if(identityConfig.agentOperations?.version==='webos-agent-operations/1'){
    const {createDesktopAgentOperations}=await import('./assets/desktop/agent-operations.mjs');
    desktopAgentOperations=createDesktopAgentOperations({
      owner(){
        const session=currentSession, client=sessionAccounts.get(session);
        if(!client||sessionEnding||accountTransition||signedInSubject()!==session.public.sub)throw Error('Account operation authority unavailable.');
        const authority=client.createOperationAuthority();
        return {...authority,check(){authority.check();if(currentSession!==session||sessionEnding||accountTransition||
          signedInSubject()!==authority.accountId)throw Error('Account changed.');}};
      },
      confirm:confirmDesktop,thumbprint:accountServices.thumbprint
    });
  }
  const session=await restoreOrStartGuestSession();
  sessionViews(session);
  currentSession=session;
  locationSession(currentSession);
  await refreshPreviewApps();
  loadAccountPanelPins();
  // This release uses the shared server-authoritative account file service.
  document.documentElement.classList.remove('login-required');
  if(identityConfig.identity.mode==='server')identityTimer=setInterval(maintainIdentity,30000);
  for(const surface of surfaces.values()){surface.restoreLayout();surface.render();}
  if(pendingWebUI)setTimeout(launchLinkedWebUI,0);
  if(cardboardDesktop)setTimeout(()=>launchCardboardDesktop(session),0);
  if (session.public.kind === 'anonymous') {
    if(!desktopLifecycle)void startSessionLifecycle(session,identityConfig);
    return;
  }
  if(globalThis.CODI_VIEWER_PROFILE?.edition==='cardboard'){
    if(identityConfig.desktopLifecycle)void startSessionLifecycle(session,identityConfig);
    return;
  }
  void accountServices.restoreTextRecovery({desktops:[...surfaces.values()],accountId:session.public.sub,valid:()=>currentSession===session&&signedInSubject()===session.public.sub});
  void accountServices.restoreWordcraftRecovery({desktops:[...surfaces.values()],accountId:session.public.sub,valid:()=>currentSession===session&&signedInSubject()===session.public.sub});
  void accountServices.restorePdfcraftRecovery({desktops:[...surfaces.values()],accountId:session.public.sub,valid:()=>currentSession===session&&signedInSubject()===session.public.sub});
  // Incremental viewer releases can include an app without its optional desktop recovery export.
  for(const app of ['gridcraft','deckcraft',...layerAccountApps]){
    if(!enabledApp(app))continue;
    const restore=accountServices['restore'+app[0].toUpperCase()+app.slice(1)+'Recovery'];
    if(typeof restore==='function')void restore({desktops:[...surfaces.values()],accountId:session.public.sub,valid:()=>currentSession===session&&signedInSubject()===session.public.sub});
  }
  refreshTerminals();
  if(identityConfig.desktopLifecycle)void startSessionLifecycle(session,identityConfig);
}
async function startSessionLifecycle(session,config){
  // A temporary asset failure after successful sign-in must not discard the
  // authenticated session or make the user enter their password again.
  for(let attempt=0;currentSession===session;attempt++){
    try{
      const suffix=attempt?'?retry='+attempt:'';
      const {startLifecycle}=await import('./assets/desktop/lifecycle.mjs'+suffix);
      if(currentSession!==session)return;
      bootRecovery?.stop();bootRecovery=null;
      desktopLifecycle=startLifecycle({config,roots:()=>[document.querySelector('#previews'),document.querySelector('#voice-control')],recoverSession:recoverDesktopSession});
      return;
    }catch(error){
      if(currentSession!==session)return;
      console.warn('Desktop connection monitoring is retrying:',error.message);
      await new Promise(resolve=>setTimeout(resolve,Math.min(30000,1000*2**Math.min(attempt,5))));
    }
  }
}
function sessionViews(session){
  // The guest never receives the signing key or issuer session token.
  return Object.defineProperties(session,{
    id:{get(){return this.public.sid;}},
    kind:{get(){return this.trust.level==='local'?'local':this.public.kind;}},
    displayName:{get(){return this.public.name;}},
    localKeyFingerprint:{get(){return this.fingerprint;}}
  });
}
async function accountSession(mode,username,password,client=accountServices.createAccountsClient({persistSession:true})){
  if(currentSession?.public.kind==='registered')throw Error('End the current account session before signing in again.');
  if(!['register','signin'].includes(mode))throw Error('Choose sign in or register.');
  const state=await client.authenticate({mode,username,password,...(mode==='register'&&identityConfig?.codiCoin?.signupTerms
    ? {signupOffer:identityConfig.codiCoin.signupTerms.id}: {})});
  return accountSessionProjection(client,state);
}
async function accountSessionProjection(client,state){
  const authority=client.createFileAuthority();
  const session={public:{sid:state.sessionId,sub:state.accountId,name:state.displayName,kind:'registered',key:authority.publicKey},
    trust:{level:state.trust},fingerprint:await accountServices.thumbprint(authority.publicKey)};
  Object.defineProperty(session.trust,'claims',{get(){const current=client.inspect();return {sub:current.accountId,exp:current.expiresAt};}});
  sessionAccounts.set(session,client);return session;
}
async function restoreOrStartGuestSession(){
  const client=accountServices.createAccountsClient({persistSession:true});
  const restored=await client.restore();
  if(restored)return accountSessionProjection(client,restored);
  const retention=client.inspect().retention;
  if(retention==='expired'||retention==='invalid')feedback('Your remembered sign-in expired. Use the Anon menu to sign in again.');
  const id=crypto.randomUUID();
  return {public:{sid:id,sub:'anon:'+id,name:'Anon',kind:'anonymous'},trust:{level:'local'}};
}
let guestPromotion = null;
async function changeAccount(mode,username='',password='',stillWanted=()=>true,onTransfer=()=>{}){
  let transfer;
  if(accountTransition||sessionEnding)throw Error('An account change is already in progress.');
  accountTransition=true;let approved, pausedGuest, thawGuest, transferringWorkspace;
  const resumeFileWriters=[];
  try{
    const prior=currentSession;
    if(mode==='register'&&prior&&guestPromotion?.guest===prior)
      throw Error('Choose Sign in to finish transferring your temporary files to the same account.');
    approved=prior?await confirmSessionEnd():{initial:[],tracker:trackSessionEdits()};
    if(!approved||currentSession!==prior)return;
    if(prior?.public.kind==='anonymous' && mode==='register' && v86Instance && guestState!=='ready')
      throw Error('Wait for Terminal to finish starting before transferring guest files.');
    const next=await accountSession(mode,username,password);
    if (prior?.public.kind === 'anonymous' &&
        (mode === 'register' || guestPromotion?.guest===prior || enabledApp('terminal-arm64') && temporaryWorkspaces.has(prior))) {
      if (guestPromotion?.guest === prior && guestPromotion.subject !== next.public.sub) {
        await logoutAccountSession(next).catch(()=>{});
        throw Error('Sign in to the account selected for your unfinished Files transfer.');
      }
      if(guestPromotion?.guest!==prior)guestPromotion={guest:prior,subject:next.public.sub,copies:new Map()};
    }
    if(!stillWanted()||currentSession!==prior||(approved.tracker.changed()||!sameDirtyWindows(approved.initial,sessionDirtyWindows()))){await logoutAccountSession(next).catch(()=>{});if(stillWanted())feedback('Work changed while signing in. Review it and try again.');return;}
    try{await approved.tracker.quiesce();}catch(error){await logoutAccountSession(next).catch(()=>{});feedback(error.message||'Could not pause Text.');return;}
    if(!stillWanted()||currentSession!==prior||approved.tracker.changed()){await logoutAccountSession(next).catch(()=>{});feedback('Work changed while preparing to sign in.');return;}
    const previous=currentSession;
    for(const surface of surfaces.values())if(!surface.saveLayout()){await logoutAccountSession(next).catch(()=>{});feedback('Could not save your window layout. Your current session is still open.');return;}
    for(const surface of surfaces.values())surface.root.inert=true;
    if(guestPromotion?.guest===previous && guestPromotion.subject===next.public.sub && temporaryWorkspaces.has(previous)){
      try{
        if (v86Instance) {
          pausedGuest=v86Instance;
          await pausedGuest.request('pauseGuest');
          await guestAccountDevice?.flush();
        }
        const guest = temporaryWorkspaces.get(previous);
        transferringWorkspace=guest;
        guest.transferring=true;
        for (const pause of guest.writers) resumeFileWriters.push(await pause());
        thawGuest = guest.freeze();
        const promotion=guestPromotion,client=sessionAccounts.get(next);
        const authority=client.createFileAuthority();
        const files=new accountServices.UserFiles(authority);
        const check=()=>{
          const state=client.inspect();
          if(!stillWanted()||currentSession!==previous||guestPromotion!==promotion||
             temporaryWorkspaces.get(previous)!==guest||!guest.transferring||
             approved.tracker.changed()||sessionAccounts.get(next)!==client||
             authority.actorKind!=='human'||authority.owner!==promotion.subject||authority.sessionId!==next.public.sid||
             state.accountId!==promotion.subject||state.sessionId!==next.public.sid||
             state.phase!=='authenticated'||!Number.isFinite(state.expiresAt)||state.expiresAt*1000<=Date.now())
            throw new GuestTransferIssue('The session or workspace changed during transfer.');
          guest.files.check();files.check();
        };
        await promoteGuestHome(guest.files,files,{check,copies:promotion.copies,
          review:(rows,links,uncertain)=>reviewGuestCopies(rows,check,links,uncertain),
          progress:state=>{transfer=state;onTransfer(guestTransferProgress(state));}
        });
        check();
      }catch(error){
        await logoutAccountSession(next).catch(()=>{});
        const reason=error instanceof GuestTransferIssue?error.message:'Transfer stopped.';
        throw Error(reason+(mode==='register'?' Your account was created.':'')+
          guestTransferRecovery(transfer)+' Guest files remain in this tab. Keep it open and sign in to the same account to continue.');
      }
    }
    if(previous){try{await logoutAccountSession(previous);}catch(error){await logoutAccountSession(next).catch(()=>{});feedback('Could not confirm sign-out. The server may have ended your session; recover your work or try again.');return;}}
    if((approved.tracker.changed()||!sameDirtyWindows(approved.initial,sessionDirtyWindows()))){await logoutAccountSession(next).catch(()=>{});feedback('Work changed during sign-out. Your previous server session may have ended; recover your work.');return;}
    try{for(const surface of surfaces.values())for(const win of surface.root.querySelectorAll('.window'))disposeSessionView(win,'Account changing');}
    catch(error){console.warn('Account-change cleanup failed:',error);await logoutAccountSession(next).catch(()=>{});feedback('The previous server session ended, but window cleanup was incomplete. Some windows may have closed; copy remaining work before reloading. The next session may still be active.');return;}
    if(previous&&(previous.public?.sub!==next.public?.sub||guestNetworkAdapter)){
      stopGuest();
      guestPromotion=null;
      for(const id of terminalSessions.keys())closeTerminal(id);
    }
    // Let abort handlers terminate their workers before installing the next session.
    closeAccountMirror({suspend:true});await Promise.resolve();closeBrowserSourcePages();currentSession=sessionViews(next);
    locationSession(currentSession);
    await refreshPreviewApps();
    startMirror();
    loadAccountPanelPins();
    // This release uses the shared server-authoritative account file service.
    for(const surface of surfaces.values()){surface.closePopups();surface.restoreLayout();surface.render();}
    if(pendingWebUI)setTimeout(launchLinkedWebUI,0);
    if(globalThis.CODI_VIEWER_PROFILE?.edition==='cardboard'&&next.public.kind==='registered')setTimeout(()=>launchCardboardDesktop(next),0);
    if(v86Instance&&guestFiles.ready)v86Instance.create_file('/session.json',new TextEncoder().encode(JSON.stringify({sessionId:next.id,kind:next.kind,displayName:next.displayName}))).catch(()=>{});
    const verified=transfer?.verified?' Verified '+transfer.verified+' guest file'+(transfer.verified===1?'':'s')+'.':'';
    if(mode==='register'&&identityConfig?.codiCoin?.signupAmount){
      const amount=new Intl.NumberFormat().format(BigInt(identityConfig.codiCoin.signupAmount));
      feedback('Your starting balance is '+amount+' CC.'+verified);
    }else feedback(mode==='anonymous'?'Signed out. Continuing as Anon.':'Signed in as '+next.displayName+'.'+verified,mode==='signin' && !verified);
  }finally{
    thawGuest?.();
    if(transferringWorkspace)transferringWorkspace.transferring=false;
    for(const resume of resumeFileWriters.reverse()){
      try{await resume();}catch(error){feedback(error.message);}
    }
    if(pausedGuest && pausedGuest===v86Instance)await pausedGuest.request('resumeGuest').catch(error=>feedback(error.message));approved?.tracker.dispose();for(const surface of surfaces.values())surface.root.inert=false;accountTransition=false;}
}
async function maintainIdentity(){
  if(!currentSession||renewingIdentity||accountTransition)return;
  void refreshPreviewApps();
  const session=currentSession;
  const expiry=session.trust.claims?.exp;
  if(!expiry||expiry-Date.now()/1000>180)return;
  renewingIdentity=true;
  try{
    await renewAccountSession(session);
  }catch(error){
    if(currentSession===session){
      const expired=expiry<=Date.now()/1000;
      feedback('Identity renewal failed: '+error.message);
      if(expired)guestNetworkAdapter?.destroy();
    }
  }finally{renewingIdentity=false;for(const surface of surfaces.values())if(surface.appIdentity!==signedInSubject())surface.render();}
}
let bootEpoch=0;
let bootFailed=false;
let guestBootRequest=null;
let guestBootTimer=null;
function useAccountGuestHome(){
  return viewerProfile.accountGuestHome===true&&(currentSession?.public.kind==='anonymous'||serverFilesAvailable()&&!!signedInSubject());
}
function guestNetworkAuthority(session){
  if(!identityConfig?.guestNetwork||currentSession!==session||!signedInSubject())return null;
  try{return sessionAccounts.get(session)?.createGuestNetworkAuthority()??null;}
  catch{return null;}
}
async function prepareGuestNetwork(signal){
  const session=currentSession,authority=guestNetworkAuthority(session);
  if(!authority)return null;
  try{
    if(!await authority.status({signal})||currentSession!==session)return null;
    const {connectGuestNetwork}=await import('./assets/desktop/guest-network.mjs');
    signal?.throwIfAborted();
    if(currentSession!==session)return null;
    return (emulator,onStatus)=>connectGuestNetwork(emulator,authority,{signal,onStatus});
  }catch(error){
    if(signal?.aborted)throw error;
    if(currentSession===session)feedback('Guest networking is unavailable. You can still use Linux locally.');
    return null;
  }
}
function stopGuest(){
  ++bootEpoch;
  guestBootRequest?.abort();
  guestBootRequest=null;
  clearTimeout(guestBootTimer);
  guestBootTimer=null;
  cancelAnimationFrame(serialFrame);
  serialFrame=0;
  serialPending='';
  serialOutput.length=0;
  terminalMuxReady=false;
  terminalMuxLine='';
  terminalBootText='';
  guestFiles.ready=false;
  guestFiles.emulator=null;
  guestFiles.trashOrigins.clear();
  clearTimeout(guestAccountSyncTimer);
  guestAccountSyncTimer=null;
  guestAccountDevice?.close();
  guestAccountDevice=null;
  const worker=v86Instance, network=guestNetworkAdapter;
  v86Instance=null;
  guestNetworkAdapter=null;
  if(viewerProfile.guest){guestState='idle';guestMessage='Open Terminal to start Linux.';}
  try{network?.destroy();}catch(error){console.warn('Linux network cleanup failed:',error);}
  try{worker?.close();}catch(error){console.warn('Linux worker cleanup failed:',error);}
}
function failGuest(message){
  stopGuest();
  bootFailed=true;
  guestState='error';
  guestMessage=String(message);
  for(const session of terminalSessions.values())session.screen.feed('\r\nGuest error: '+guestMessage+'\r\n');
  feedback(guestMessage);
  refreshTerminals();
}
function reportGuestWorkerFailure(error,epoch){
  if(epoch===bootEpoch)failGuest(error?.message||String(error));
}
async function startGuest(){
  if(!currentSession||!viewerProfile.guest||!['idle','error'].includes(guestState))return;
  const epoch=++bootEpoch;
  bootFailed=false;
  const request=new AbortController();
  guestBootRequest=request;
  try{
    guestState='starting';guestMessage='Loading local Linux kernel and initramfs…';refreshTerminals();
    const attachNetwork=await prepareGuestNetwork(request.signal);
    const imageResponse=await fetch('assets/terminal/v2/image.json',{cache:'no-store',signal:request.signal});
    if(!imageResponse.ok)throw Error('The terminal guest image manifest is unavailable.');
    const image=await imageResponse.json();
    if(image.version!=='codi-terminal-image/2'||!Number.isSafeInteger(image.bytes)||image.bytes<1||image.bytes>67108864||!/^[0-9a-f]{64}$/.test(image.sha256)||image.path!=='assets/terminal/v2/'+image.sha256+'.cpio.gz')throw Error('Invalid terminal guest image metadata.');
    const runtime='assets/terminal/v86/';
    await Promise.all([runtime+'v86.wasm',runtime+'seabios.bin',runtime+'vgabios.bin',runtime+'vmlinuz',image.path].map(async name=>{
      const response=await fetch(name,{method:'HEAD',signal:request.signal});
      if(!response.ok)throw Error('Missing guest asset '+name+' (HTTP '+response.status+').');
    }));
    if(epoch!==bootEpoch)return;
    const pageBase=new URL('.',location.href).pathname.replace(/\/$/,'');
    if(useAccountGuestHome()){
      const [context,{createAccountHome},{createAccountHome9p}]=await Promise.all([
        workspaceFileContext(),import('./storage/browser/account-home.mjs'),import('./assets/desktop/account-home-9p.mjs')
      ]);
      if(epoch!==bootEpoch||!context.valid())return;
      const home=createAccountHome({
        files:context.files,valid:()=>epoch===bootEpoch&&context.valid(),
        onChange(){
          if(guestAccountSyncTimer!==null)return;
          guestAccountSyncTimer=setTimeout(()=>{
            guestAccountSyncTimer=null;
            if(epoch===bootEpoch&&context.valid()&&mirrorSession===currentSession)void mirrorInstance?.sync().catch(()=>{});
          },500);
        }
      });
      guestAccountDevice=createAccountHome9p(home);
    }
    const {GuestWorkerClient}=await import(new URL('assets/desktop/guest-worker-client.mjs',document.baseURI));if(epoch!==bootEpoch)return;
    // v86 selects the browser scheduler when available; its normal nested
    // Worker scheduler remains the fallback. A fragment keeps the cache URL.
    const emulator=new GuestWorkerClient(new URL(pageBase+'/assets/desktop/guest-worker-runtime.js#use-scheduling-api',location.origin),{onFatal:error=>reportGuestWorkerFailure(error,epoch)});
    const options={wasm_path:new URL(runtime+'v86.wasm',document.baseURI).href,memory_size:256*1024*1024,
      bios:{url:new URL(runtime+'seabios.bin',document.baseURI).href},vga_bios:{url:new URL(runtime+'vgabios.bin',document.baseURI).href},
      bzimage:{url:new URL(runtime+'vmlinuz',document.baseURI).href},initrd:{url:new URL(image.path,document.baseURI).href},
      ...(attachNetwork?{net_device:{type:'virtio'}}:{}),
      filesystem:{},cmdline:'console=ttyS0,115200n8 rdinit=/init panic=-1 quiet loglevel=0'+(attachNetwork?' guest_net=1':''),autostart:true,disable_keyboard:true,disable_mouse:true,disable_speaker:true};
    v86Instance=emulator;
    if(attachNetwork)guestNetworkAdapter=attachNetwork(emulator,({mode})=>{
      if(mode==='disconnected')feedback('Linux networking is unavailable. Retrying while Linux stays open.');
    });
    emulator.add_listener('download-error',event=>{if(epoch===bootEpoch)failGuest('Could not load '+event.file_name+'. Check that the static server is running.');});
    guestBootTimer=setTimeout(()=>{if(epoch===bootEpoch&&!bootFailed&&guestState!=='ready')feedback('Linux is still starting. Keep this tab active; slower devices may need more time.');},60000);
    emulator.add_listener('serial0-output-byte',byte=>{if(epoch!==bootEpoch)return;receiveGuestSerial(String.fromCharCode(byte));});
    emulator.add_listener('emulator-ready',()=>{
      if(epoch!==bootEpoch)return;
      guestState='booting';
      guestMessage=guestAccountDevice?'Mounting My files as Linux home…':'Starting Linux and temporary home…';
      if(!guestAccountDevice)guestFiles.connect(emulator,{networkRelay:!!attachNetwork}).then(async()=>{
        if(epoch===bootEpoch)await emulator.create_file('/session.json',new TextEncoder().encode(JSON.stringify({
          sessionId:currentSession.id,kind:currentSession.kind,displayName:currentSession.displayName
        })));
      }).catch(error=>{if(epoch===bootEpoch)failGuest('Shared files: '+error.message);});
      refreshTerminals();
    });
    emulator.start(options,guestAccountDevice?{handleAccountRequest:guestAccountDevice.request}:undefined);
  }catch(error){if(epoch===bootEpoch)failGuest(error.message||String(error));}
  finally{if(guestBootRequest===request)guestBootRequest=null;}
}
function disposeSessionView(win,reason){
  const frame=win.querySelector('.notebook-app iframe');
  if(frame){const app=frame.contentWindow?.jupyterapp;if(app?.shell?.widgets)for(const widget of [...app.shell.widgets('main')])widget.dispose();}
  const errors=disposePublicAppView(win,reason);win.remove();if(errors.length)throw new AggregateError(errors,'An app did not finish cleanup.');
}
let sessionEnding=false;
function sessionDirtyWindows(owner=workspaceOwner()){
  const result=[];
  for(const desktop of surfaces.values())for(const w of desktop.windows){
    if(w.ownerSub&&w.ownerSub!==owner)continue;
    let embeddedDirty=false,viewState=null;
    try{viewState=desktop.root.querySelector('[data-window="'+w.id+'"]')?.appView?.lifecycle?.snapshot();}catch{embeddedDirty=true;}
    if(w.app==='notebook')try{embeddedDirty=!!desktop.root.querySelector('[data-window="'+w.id+'"] .notebook-app iframe')?.contentWindow?.jupyterapp?.status?.isDirty;}catch{embeddedDirty=true;}
    if(windowHasChanges(w)||embeddedDirty||viewState?.dirty||viewState?.pending){const revisions=Object.entries(w).flatMap(([name,value])=>value&&typeof value==='object'?['revision','edits','sequence'].filter(key=>Number.isSafeInteger(value[key])).map(key=>name+'.'+key+':'+value[key]):[]).concat(viewState?'view:'+viewState.revision:[]).join(',');result.push({desktop,w,revisions});}
  }
  return result;
}
function sameDirtyWindows(a,b){return a.length===b.length&&a.every((item,index)=>item.desktop===b[index].desktop&&item.w===b[index].w&&item.revisions===b[index].revisions);}
function sessionLifecycleSnapshot(life){const x=life.snapshot();if(!x||!Number.isSafeInteger(x.revision)||x.revision<0||typeof x.dirty!=='boolean'||typeof x.pending!=='boolean')throw Error('Invalid app lifecycle state.');return x;}
function trackSessionEdits(){
  let changed=false,invalid=false;const cleanup=[],observers=[],leases=[],tracked=[],textTracked=new WeakSet(),documentTracked=new WeakSet(),imageTracked=new WeakSet(),audioTracked=new WeakSet(),spreadsheetTracked=new WeakSet(),dataExplorerTracked=new WeakSet(),notebookTracked=new WeakSet(),mark=()=>{changed=true;};
  // Successful sign-out invalidates Accounts before view teardown. Keep the
  // captured owner's membership stable while checking for actual edits.
  const owner=workspaceOwner();
  const membership=()=>[...surfaces.values()].flatMap(desktop=>desktop.windows.filter(w=>!w.ownerSub||w.ownerSub===owner).map(w=>({desktop,w})));
  const initialMembers=membership();
  const read=sessionLifecycleSnapshot;
  const release=()=>{for(const lease of leases.splice(0).reverse())try{lease.release();}catch(error){console.error('Could not release app pause:',error);}};
  const disposeTracker=()=>{release();for(const observer of observers)observer.disconnect();for(const fn of cleanup)try{fn();}catch(error){console.error('Could not remove app listener:',error);}};
  try{for(const desktop of surfaces.values()){
    for(const event of ['input','change']){desktop.root.addEventListener(event,mark,true);cleanup.push(()=>desktop.root.removeEventListener(event,mark,true));}
    for(const win of desktop.root.querySelectorAll('.window')){
      const w=desktop.windows.find(item=>item.id===Number(win.dataset.window)),text=win.querySelector('.codi-text-editor .cm-content');
      const life=['cardboard-studio','motion-studio',...Object.keys(drakonApps),'narrator','mathcraft','text','wordcraft','pdfcraft','gridcraft','deckcraft',...layerAccountApps,'guitarcraft','document-editor','image-editor','audio-editor','spreadsheet','data-explorer'].includes(w?.app)?win.appView?.lifecycle:undefined;
      if(w&&life!==undefined){try{if(!life||typeof life.snapshot!=='function'||typeof life.subscribe!=='function'||typeof life.quiesce!=='function')throw Error('Invalid app lifecycle.');const off=life.subscribe(mark);if(typeof off!=='function')throw Error('Invalid app lifecycle subscription.');cleanup.push(off);const initial=read(life);tracked.push({desktop,w,win,life,initial});if(w.app==='text')textTracked.add(w);else if(w.app==='document-editor')documentTracked.add(w);else if(w.app==='image-editor')imageTracked.add(w);else if(w.app==='audio-editor')audioTracked.add(w);else if(w.app==='spreadsheet')spreadsheetTracked.add(w);else if(w.app==='data-explorer')dataExplorerTracked.add(w);}catch(error){console.error('App lifecycle unavailable:',error);invalid=true;}}
      else if(w&&text){const observer=new MutationObserver(mark);observer.observe(text,{childList:true,characterData:true,subtree:true});observers.push(observer);textTracked.add(w);}
      else if(w?.app==='text'){invalid=true;}
      const frame=win.querySelector('.notebook-app iframe');if(frame)try{const app=frame.contentWindow?.jupyterapp;if(app?.shell?.widgets){for(const signal of [app.shell.currentChanged,app.shell.layoutModified])if(signal?.connect){signal.connect(mark);cleanup.push(()=>signal.disconnect(mark));}for(const widget of app.shell.widgets('main')){const signal=widget.context?.model?.contentChanged;if(signal?.connect){signal.connect(mark);cleanup.push(()=>signal.disconnect(mark));if(w)notebookTracked.add(w);}}}}catch(error){throw Error('Could not inspect notebook frame.',{cause:error});}
    }
  }
  }catch(error){disposeTracker();throw error;}
  const differs=()=>{if(changed||invalid||observers.some(observer=>observer.takeRecords().length))return true;const members=membership();if(members.length!==initialMembers.length||members.some((x,i)=>x.desktop!==initialMembers[i].desktop||x.w!==initialMembers[i].w))return true;try{return tracked.some(x=>{if(x.win.appView?.lifecycle!==x.life)return true;const state=read(x.life);return state.revision!==x.initial.revision||state.dirty!==x.initial.dirty||state.pending!==x.initial.pending;});}catch{return true;}};
  return {textTracked,documentTracked,imageTracked,audioTracked,spreadsheetTracked,dataExplorerTracked,notebookTracked,changed:differs,async quiesce(){if(invalid)throw Error('An app lifecycle is unavailable.');try{for(const item of tracked){if(differs())throw Error('Work changed while preparing to sign out.');const lease=await item.life.quiesce();if(!lease||typeof lease.release!=='function')throw Error('An app pause was unavailable.');leases.push(lease);}if(differs())throw Error('Work changed while preparing to sign out.');}catch(error){release();throw error;}},dispose:disposeTracker};
}

function sessionHasUntrackedWork(w,tracker){
  for(const value of Object.values(w)){
    if(!value||typeof value!=='object')continue;
    let dirty=!!(value.dirty||value.saving);try{if(typeof value.hasChanges==='function')dirty=dirty||!!value.hasChanges();}catch{return true;}
    if(!dirty)continue;
    if(value===w.notebook&&w.app==='notebook'&&tracker.notebookTracked.has(w))continue;
    if(value===w.editor&&w.app==='text'&&tracker.textTracked.has(w))continue;
    if(value===w.documentEditor&&w.app==='document-editor'&&tracker.documentTracked.has(w))continue;
    if(value===w.imageEditor&&w.app==='image-editor'&&tracker.imageTracked.has(w))continue;
    if(value===w.audioEditor&&w.app==='audio-editor'&&tracker.audioTracked.has(w))continue;
    if(value===w.spreadsheet&&w.app==='spreadsheet'&&tracker.spreadsheetTracked.has(w))continue;
    if(value===w.dataExplorer&&w.app==='data-explorer'&&tracker.dataExplorerTracked.has(w))continue;
    // These two editors expose a monotonic edit counter; other applications
    // need an explicit lifecycle/revision contract before this can be trusted.
    if(!value.saving&&((value===w.imageEditor&&w.app==='image-editor')||(value===w.documentEditor&&w.app==='document-editor'))&&Number.isSafeInteger(value.edits))continue;
    return true;
  }
  return w.app==='notebook'&&!tracker.notebookTracked.has(w);
}
async function confirmSessionEnd(approvedViews=new Map()){
  let tracker,initial,closeChanged=false;try{tracker=trackSessionEdits();initial=sessionDirtyWindows();for(const [view,before] of approvedViews){if(!before)continue;const now=sessionLifecycleSnapshot(view.lifecycle);if(now.revision!==before.revision||now.dirty!==before.dirty||now.pending!==before.pending)closeChanged=true;}}catch(error){tracker?.dispose();console.error('Could not inspect app state:',error);feedback('Could not inspect an app safely. Your session is still open; close the app and try again.');return null;}
  if(closeChanged){tracker.dispose();feedback('Work changed after close confirmation. Review it and try ending the session again.');return null;}
  const untracked=initial.find(({w})=>sessionHasUntrackedWork(w,tracker));
  if(untracked){const message=untracked.w.app==='calculator'&&untracked.w.calculator?.saving?'Finish the pending Calculator file operation before ending or changing your session.':'Close '+untracked.w.title+' using its own close button before ending or changing your session. This protects its unsaved work.';await confirmDesktop(message,{title:'Finish in this app first',confirmLabel:'OK',cancelLabel:'Keep working'});tracker.dispose();return null;}
  // Public document views already asked Save/Discard/Cancel. Keep tracking
  // their real dirty revisions, but do not ask the legacy question twice.
  const unconfirmed=initial.filter(({desktop,w})=>!approvedViews.get(desktop.root.querySelector('[data-window="'+w.id+'"]')?.appView));
  if(unconfirmed.length){const names=unconfirmed.slice(0,4).map(({w})=>w.title).join(', '),more=unconfirmed.length>4?' and '+(unconfirmed.length-4)+' more':'';const ok=await confirmDesktop('End this session and discard unsaved work in '+names+more+'? Notebook output and temporary Linux files may also be lost.',{title:'Unsaved changes',confirmLabel:'End session',cancelLabel:'Keep working',danger:true});if(!ok){tracker.dispose();return null;}}
  if(tracker.changed()||!sameDirtyWindows(initial,sessionDirtyWindows())){tracker.dispose();feedback('Work changed while confirming. Review it and try ending the session again.');return null;}
  return {initial,tracker};
}
// Account changes handle guest transfers separately. Only ask for this
// confirmation when the user chooses to end their session.
async function countGuestFiles(workspace) {
  let count=0;
  const folders=[''];
  while(folders.length) {
    const folder=folders.pop();
    for(const entry of (await workspace.files.list(folder)).entries) {
      if(entry.directory)folders.push(folder?folder+'/'+entry.name:entry.name);
      else count++;
    }
  }
  return count;
}
function guestExitDialog(count,unfinished) {
  const dialog=make('dialog','codi-confirm-dialog');
  const title=make('h2','','End guest session?');
  const amount=count===1?'1 file':count.toLocaleString()+' files';
  const advice=unfinished?'A transfer is unfinished. Sign in to the same account to finish it.':
    identityConfig?.accounts?.actions?.includes('register')?'Register to keep your files in a new account.':'';
  const message=make('p','',('Ending this session will discard '+amount+' stored in this tab. '+
    (enabledApp('files')?'Open Files to download a copy. ':'')+advice).trim());
  title.id='guest-exit-title';
  message.id='guest-exit-message';
  dialog.setAttribute('aria-labelledby',title.id);
  dialog.setAttribute('aria-describedby',message.id);
  const actions=make('div','codi-confirm-actions');
  return new Promise(resolve=>{
    function finish(choice) {
      if(dialog.open)dialog.close();
      dialog.remove();
      resolve(choice);
    }
    const keep=textButton('Keep working',()=>finish('keep'));
    actions.append(keep);
    if(enabledApp('files'))actions.append(textButton('Open Files',()=>finish('files')));
    actions.append(textButton('Discard and end',()=>finish('discard'),'codi-confirm-danger'));
    dialog.append(title,message,actions);
    document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish('keep');});
    try{dialog.showModal();keep.focus();}catch{finish('keep');}
  });
}
function reviewGuestFiles() {
  const desktop=surfaces.get('Desktop');
  if(!desktop||!enabledApp('files'))return;
  let view=desktop.windows.find(w=>w.app==='files'&&w.workspace===desktop.current&&accountWindow(w));
  if(view){view.rolled=false;desktop.activateWindow(view);}
  else view=desktop.launch('files');
  const win=view&&desktop.root.querySelector('[data-window="'+view.id+'"]');
  if(win){win.tabIndex=-1;win.focus({preventScroll:true});}
}
async function endSession(){
  if(sessionEnding||accountTransition)return;
  sessionEnding=true;let approved,review,returnFocus;
  const session=currentSession,trigger=document.activeElement;
  try{
  for(const desktop of surfaces.values())desktop.root.inert=true;
  const approvedViews=new Map();
  for(const desktop of surfaces.values())for(const win of desktop.root.querySelectorAll('.window')){const view=win.appView;if(typeof view?.requestClose==='function'){if(await view.requestClose({scope:'session'})!==true)return;try{const state=view.lifecycle?sessionLifecycleSnapshot(view.lifecycle):null;approvedViews.set(view,state?Object.freeze({revision:state.revision,dirty:state.dirty,pending:state.pending}):null);}catch{feedback('Could not inspect an app safely. Your session is still open.');return;}}}
  approved=await confirmSessionEnd(approvedViews);
  if(!approved||currentSession!==session)return;
  const guest=session?.public.kind==='anonymous'?temporaryWorkspaces.get(session):null;
  const revision=guest?.revision;
  const changedFiles=()=>session?.public.kind==='anonymous'&&
    (currentSession!==session||temporaryWorkspaces.get(session)!==guest||guest?.revision!==revision);
  if(revision){
    let count;
    try{count=await countGuestFiles(guest);}
    catch{feedback('Could not check your guest files. Your session is still open.');return;}
    if(changedFiles()){feedback('Guest files changed. Review them before ending the session.');return;}
    if(count){
      const result=await guestExitDialog(count,guestPromotion?.guest===session);
      if(result!=='discard'){
        review=result==='files';
        returnFocus=!review;
        return;
      }
    }
  }
  if((approved.tracker.changed()||!sameDirtyWindows(approved.initial,sessionDirtyWindows()))){feedback('Work changed while confirming. Review it and try ending the session again.');return;}
  try{await approved.tracker.quiesce();}catch(error){feedback(error.message||'Could not pause Text.');return;}
  if(currentSession!==session||approved.tracker.changed()){feedback('Work changed while preparing to sign out.');return;}
  for(const desktop of surfaces.values())if(!desktop.saveLayout()){feedback('Could not save your window layout. Your session is still open; try again.');return;}
  // Prevent new input while the server request is in flight. On an uncertain
  // outcome the desktop remains intact so the user can retry or recover work.
  for(const desktop of surfaces.values())desktop.root.inert=true;
  try{if(session&&sessionAccounts.has(session))await logoutAccountSession(session);}
  catch(error){for(const desktop of surfaces.values())desktop.root.inert=false;feedback('Could not confirm sign-out. The server may have ended this session; recover your work or try again.');return;}
  if((approved.tracker.changed()||!sameDirtyWindows(approved.initial,sessionDirtyWindows(session.public.sub)))){for(const desktop of surfaces.values())desktop.root.inert=false;feedback('Work changed during sign-out. The server session ended; recover your work before reloading.');return;}
  if(changedFiles()){feedback('Guest files changed. Review them before ending the session.');return;}
  closeBrowserSourcePages();
  try{for(const desktop of surfaces.values())for(const win of desktop.root.querySelectorAll('.window'))await win.appView?.lifecycle?.commitClose?.();for(const desktop of surfaces.values())for(const win of desktop.root.querySelectorAll('.window'))disposeSessionView(win,'Session ending');}
  catch(error){for(const desktop of surfaces.values())desktop.root.inert=false;console.warn('Session cleanup failed:',error);feedback('The server signed out, but window cleanup was incomplete. Some windows may have closed; copy remaining work before reloading.');return;}
  // Let abort handlers terminate their workers before requesting navigation.
  closeAccountMirror({suspend:true});await Promise.resolve();desktopLifecycle?.stop();desktopLifecycle=null;
  clearInterval(identityTimer);
  stopGuest();
  locationSession(null);currentSession=null;feedback('Signing out…');location.reload();
  }finally{
    for(const desktop of surfaces.values())desktop.root.inert=false;
    approved?.tracker.dispose();
    sessionEnding=false;
    if(session===currentSession){
      if(review)reviewGuestFiles();
      if(returnFocus){
        const previous=trigger?.isConnected&&trigger!==document.body?trigger:surfaces.get('Desktop')?.root.querySelector('.panel .account');
        previous?.focus({preventScroll:true});
      }
    }
  }
}
let bootRecovery=null,bootRetry=0;
async function initializeWithRecovery(){
  try{
    await initializeSession();bootRecovery?.stop();bootRecovery=null;
  }catch(error){
    clearInterval(identityTimer);identityTimer=null;
    // A local startup retry does not end the remembered account session shared by other tabs.
    locationSession(null);currentSession=null;
    feedback('Waiting for server: '+error.message);
    if(!bootRecovery){
      try{const {startLifecycle}=await import('./assets/desktop/lifecycle.mjs'),base=new URL('.',document.baseURI).pathname.replace(/\/$/,'');bootRecovery=startLifecycle({config:{identity:{apiBase:base+'/api/v1'},desktopLifecycle:{version:'codi-desktop-lifecycle/1',statusPath:base+'/api/v1/desktop-status'}},roots:()=>[document.querySelector('#previews'),document.querySelector('#voice-control')],getGuestLink:()=>false,hasRunningGuest:()=>false,initiallyDisconnected:true});}
      catch(moduleError){failGuest('Cannot reconnect yet: '+moduleError.message);}
    }
    clearTimeout(bootRetry);bootRetry=setTimeout(initializeWithRecovery,3000);
  }
}
initializeWithRecovery();
// Keep each open tab on its current code until its user is ready. Only the
// public release marker goes over the network when checking for updates.
let reviewDesktopUpdate;
function watchDesktopRelease(initial,readRelease){
  const key=version=>version&&version.id+(version.release||'');
  let baseline=key(initial),offered=null,checking=null,dialog=null,lastCheck=0;
  const check=async()=>{
    if(document.hidden||!navigator.onLine)return null;
    if(checking)return checking;
    lastCheck=performance.now();
    checking=readRelease().then(version=>{
      const found=key(version);
      if(!found)return null;
      // An unavailable manifest on startup is not evidence of an update.
      baseline??=found;
      const next=found===baseline?null:found;
      if(next!==offered){
        offered=next;
        dialog?.abort();
        document.documentElement.classList.toggle('webos-update-ready',!!next);
        if(next&&!$('#feedback').textContent)feedback('WebOS update ready. Save your work first.');
      }
      return found;
    }).finally(()=>{checking=null;});
    return checking;
  };
  reviewDesktopUpdate=async event=>{
    if(!event.isTrusted||!offered||dialog)return;
    const session=currentSession,version=offered;
    const available=()=>{
      if(document.hidden||!navigator.onLine||desktopLifecycle?.state?.disconnected)return 'Reconnect before reloading.';
      if(!session||currentSession!==session||sessionEnding||accountTransition||desktopLifecycle?.state?.blocked||
          document.querySelector('.account-popup form'))return 'Finish signing in or reconnecting first.';
      if(guestPromotion||temporaryWorkspaces.get(session)?.revision)return 'Keep this tab open. Transfer your guest files before reloading.';
      if(sessionDirtyWindows().length)return 'Save your changes and wait for saving to finish before reloading.';
      return '';
    };
    const current=dialog=new AbortController();
    try{
      const warning=available();
      if(warning){feedback(warning);return;}
      // Refresh the public marker before presenting confirmation. No network
      // wait after the click can race new typing or a switch to another tab.
      const latest=await check();
      if(current.signal.aborted||offered!==version)return;
      if(latest!==version){feedback('Could not check the update. Try again when connected.');return;}
      const pending=available();
      if(pending){feedback(pending);return;}
      const accepted=await confirmDesktop('Save your work first. Reloading closes all apps in this tab, clears unfinished forms and stops commands running in this browser.',{
        title:'Reload WebOS?',confirmLabel:'Reload now',cancelLabel:'Later',
        requireTrustedClick:true,signal:current.signal
      });
      if(!accepted||current.signal.aborted||offered!==version)return;
      const changed=available();
      if(changed){feedback(changed);return;}
      location.reload();
    }catch{feedback('Could not check the update. Keep this tab open and try again later.');}
    finally{dialog=null;}
  };
  const foreground=()=>{if(performance.now()-lastCheck>=30000)void check();};
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',foreground);
  window.addEventListener('online',check);
  window.addEventListener('pageshow',event=>{if(event.persisted)void check();});
  setInterval(check,5*60*1000);
  void check();
}
window.desktopLab={get lifecycle(){return desktopLifecycle?.state??null;},get settings(){return {...settings};},get surfaces(){return surfaces;},get reference(){return reference;},get session(){return currentSession?{id:currentSession.id,kind:currentSession.kind,displayName:currentSession.displayName,localKeyFingerprint:currentSession.localKeyFingerprint}:null;},get guestState(){return guestState;}};
Object.defineProperty(window.desktopLab,'agentOperations',{get(){return desktopAgentOperations?.bridge;}});
function syncVisibleViewport(){
  const view=window.visualViewport,host=document.querySelector('#previews');
  if(!host)return;
  // Android Chrome can collapse its browser toolbar only when the document
  // itself can scroll. The desktop remains fixed to the visible viewport;
  // app scrolling and keyboard resizing are still handled independently.
  const androidChrome=/Android/i.test(navigator.userAgent)&&/(?:Chrome|Chromium)\//i.test(navigator.userAgent);
  document.documentElement.classList.toggle('android-chrome-scroll',androidChrome&&matchMedia('(pointer:coarse)').matches&&compactDesktop(innerWidth)&&!!view&&view.scale===1);
  if(view&&view.scale===1&&compactDesktop(innerWidth)){host.style.height=Math.min(innerHeight,view.height)+'px';host.style.position=document.documentElement.classList.contains('android-chrome-scroll')?'sticky':'fixed';host.style.top=view.offsetTop+'px';}
  else{host.style.height='';host.style.position='';host.style.top='';}
}
window.visualViewport?.addEventListener('resize',syncVisibleViewport);
window.visualViewport?.addEventListener('scroll',syncVisibleViewport);
window.addEventListener('resize',syncVisibleViewport);syncVisibleViewport();
