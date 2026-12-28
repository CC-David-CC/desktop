/* Retire the prior Codi desktop worker before loading a different release. */
(async()=>{
  // Take the first reading before the profile or scripts. A second reading
  // after startup catches a release switch while those files were loading.
  async function readRelease(){
    try{
      const response=await fetch('assets/desktop/cache-manifest.json',{
        cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        mode:'same-origin',redirect:'error',signal:AbortSignal.timeout(3500)
      });
      if(!response.ok)return null;
      const data=await response.json();
      if(typeof data?.id!=='string'||!/^[0-9a-f]{64}$/.test(data.id))return null;
      if(data.release!==undefined&&(typeof data.release!=='string'||!/^[0-9a-f]{40}$/.test(data.release)))return null;
      return {id:data.id,release:data.release};
    }catch{return null;}
  }
  const initial=await readRelease();
  const response=await fetch('viewer-profile.json',{cache:'no-store',credentials:'same-origin',redirect:'error'});
  if(!response.ok)throw Error('Viewer assembly profile unavailable');
  const profile=await response.json();
  if(profile.version!=='webos-existing-viewer/1'||!Array.isArray(profile.apps)||profile.apps.some(id=>typeof id!=='string'))throw Error('Invalid viewer assembly profile');
  // Only the dedicated document selects this desktop. A URL parameter on
  // the main site must never replace the user's regular app menu or layout.
  if(document.documentElement?.dataset?.edition==='cardboard'){
    const apps=['cardboard-studio','files','vectorcraft','account-management'];
    if(!apps.every(id=>profile.apps.includes(id)))throw Error('Incomplete Cardboard edition');
    Object.assign(profile,{edition:'cardboard',apps,guest:false,speech:false,offlineCache:false,
      backgroundTools:[],accountCanaries:[],qcodexEditors:[]});
  }
  Object.freeze(profile.apps);Object.defineProperty(window,'CODI_VIEWER_PROFILE',{value:Object.freeze(profile)});
  const controller=navigator.serviceWorker?.controller;
  if(controller&&new URL(controller.scriptURL).pathname.endsWith('/assets/desktop/offline-worker.js')){
    const current=await new Promise(resolve=>{const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(null);},1000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data);};controller.postMessage({type:'codi-cache-version'},[channel.port2]);});
    const release=initial?.id;
    if(!profile.offlineCache||current?.protocol!=='codi-simplified-cache/1'||(release&&current.release!==release)){
      const base=new URL('.',document.baseURI),registration=await navigator.serviceWorker.getRegistration(base.pathname);
      if(registration?.scope===base.href)await registration.unregister();
      for(const name of await caches.keys())if(name.startsWith('codi-public-v1|'+base.pathname+'|'))await caches.delete(name);
      location.reload();return;
    }
  }
  for(const src of ['reference.js','terminal.js','desktop-apps.js','app.js'])await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src+'?simplified=1';s.onload=resolve;s.onerror=()=>reject(Error('Could not load '+src));document.body.append(s);});
  if(typeof watchDesktopRelease==='function')watchDesktopRelease(initial,readRelease);
})().catch(error=>{document.querySelector('#previews').textContent='Desktop could not start: '+error.message;});
