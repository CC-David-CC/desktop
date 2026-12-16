import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/app.js',import.meta.url),'utf8');
const ids=['ai-chat','open-webui','assistant','image-studio','gpu-text','ledger'];
function fixture(signedIn,protectedIds=[]){
  const enabled=[...ids,'motion-studio','account-management','mailcraft','remote-desktop','webos-chat','turnover'];
  const previewEnabled=id=>!protectedIds.includes(id);
  const enabledApp=id=>enabled.includes(id)&&previewEnabled(id);
  const make=(tag,cls,text)=>({tag,cls,text,style:{},dataset:{},nodes:[],attrs:{},handlers:{},
    append(...nodes){this.nodes.push(...nodes);},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.handlers[k]=v;}});
  const ctx=vm.createContext({reference:{icons:{}},viewerProfile:{speech:false},enabledApp,previewEnabled,
    make,button:label=>make('button','',label),resolution:[1024,768],icon:()=>make('img'),$:()=>null,
    signedInSubject:()=>signedIn?'member':null,accountTransition:false,identityConfig:{identity:{mode:'server'},accounts:{actions:['signin']}}});
  const names=source.slice(source.indexOf('const layerAccountApps='),source.indexOf('async function renewAccountSession('));
  const menu=source.slice(source.indexOf('const desktopMenu=['),source.indexOf('function applicationName('));
  const render=source.slice(source.indexOf('  showMenu(items,'),source.indexOf('  launchEntry(entry)'));
  const {desktopMenu,applicationIds,visibleMenuEntries,showMenu}=vm.runInContext(names+'\n'+menu+';({desktopMenu,applicationIds,visibleMenuEntries,'+render+'})',ctx);
  const leaves=items=>items.flatMap(e=>e.children?leaves(e.children):enabled.includes(applicationIds[e.name])?[e]:[]);
  const entries=leaves(visibleMenuEntries(desktopMenu,signedIn));
  const forms=[], launches=[],anchor=make('button');
  const desktop={root:{querySelectorAll:()=>[],append(){},querySelector:sel=>sel==='button.account'?anchor:null},
    popupBackdrop(){},positionPopup(){},closePopups(){},showAccountForm(...args){forms.push(args);},
    launchEntry(e){launches.push(applicationIds[e.name]);}};
  const pane=showMenu.call(desktop,entries,0,0,0);
  return {forms,launches,anchor,rows:Object.fromEntries(entries.map((e,i)=>[applicationIds[e.name],pane.nodes[i]]))};
}
test('guest hints are visible and accessible, and closing sign-in queues no launch',()=>{
  const {forms,launches,anchor,rows}=fixture(false);
  assert.deepEqual(Object.keys(rows).sort(),[...ids].sort());
  for(const id of ids){
    const row=rows[id];
    assert.equal(row.nodes.at(-1).text,'Sign in');
    assert.equal(row.attrs['aria-description'],'Sign in to use this app');
    assert.equal(row.attrs['aria-haspopup'],'dialog');
    row.handlers.click();
    assert.deepEqual(forms.pop(),['signin',anchor]);
    assert.equal(launches.length,0);
  }
  assert.equal(fixture(false,['ledger']).rows.ledger,undefined);
});
test('signed-in choices open directly without hints',()=>{
  const {forms,launches,rows}=fixture(true);
  for(const id of ids){
    assert.equal(rows[id].attrs['aria-description'],undefined);
    rows[id].handlers.click();
    assert.equal(launches.pop(),id);
  }
  assert.deepEqual(forms,[]);
});
