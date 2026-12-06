import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/app.js',import.meta.url),'utf8');
const start=source.indexOf('const desktopMenu=['),end=source.indexOf('function applicationName(',start);
const selected={WordCraft:'wordcraft',PdfCraft:'pdfcraft',GridCraft:'gridcraft',DeckCraft:'deckcraft',PhotoCraft:'photocraft',VectorCraft:'vectorcraft',DesignCraft:'designcraft',FigCraft:'figcraft',AniCraft:'anicraft',LightCraft:'lightcraft',FilmCraft:'filmcraft',EffectCraft:'effectcraft',SoundCraft:'soundcraft',CADCraft:'cadcraft',SolidCraft:'solidcraft',PCBCraft:'pcbcraft',FieldCraft:'fieldcraft',SketchCraft:'sketchcraft',TextureCraft:'texturecraft',MaterialCraft:'materialcraft'};
function fixture(ids,{previews=[],grants=[]}={}) {
  const previewEnabled=id=>!previews.includes(id)||grants.includes(id);
  const enabledApp=(id,includePreviews=false)=>ids.includes(id)&&(includePreviews||previewEnabled(id));
  const context=vm.createContext({reference:{icons:{}},viewerProfile:{speech:false},enabledApp,previewEnabled});
  const names=source.slice(source.indexOf('const layerAccountApps='),source.indexOf('async function renewAccountSession('));
  return vm.runInContext(names+'\n'+source.slice(start,end)+';({desktopMenu,applicationIds,menuDisabledTitle,visibleMenuEntries,applicationMenuNames})',context);
}
function leaves(entries){return entries.flatMap(entry=>entry.children?leaves(entry.children):entry.separator?[]:[entry]);}

test('all twenty selected Craft apps appear once and unqualified entries retain the disabled menu policy',()=>{
  const {desktopMenu,applicationIds,menuDisabledTitle}=fixture(['wordcraft','pdfcraft']);
  const entries=leaves(desktopMenu);
  for(const [name,id] of Object.entries(selected)) {
    const matches=entries.filter(entry=>entry.name===name);assert.equal(matches.length,1,name);
    assert.equal(applicationIds[name],id);assert.equal(!!menuDisabledTitle(matches[0]),!['wordcraft','pdfcraft'].includes(id),name);
  }
});

test('qualifying the next two apps enables only them while retaining unsupported legacy entries',()=>{
  const {desktopMenu,menuDisabledTitle}=fixture(['wordcraft','pdfcraft','gridcraft','deckcraft']);
  const entries=leaves(desktopMenu);
  for(const name of ['WordCraft','PdfCraft','GridCraft','DeckCraft'])assert.equal(menuDisabledTitle(entries.find(entry=>entry.name===name)),null);
  for(const name of ['PhotoCraft','SolidCraft','SketchCraft','Document Editor','Spreadsheet','PDF Viewer','Image Editor','Audio Editor','SVG-edit']) {
    const entry=entries.find(entry=>entry.name===name);assert.ok(entry,name);assert.ok(menuDisabledTitle(entry),name);
  }
});

test('Office offers NoteCraft when its qualified package is present',()=>{
  const off=fixture([]),on=fixture(['notecraft']);
  assert.equal(off.desktopMenu.find(e=>e.name==='Office').children.some(e=>e.name==='NoteCraft'),false);
  const entry=on.desktopMenu.find(e=>e.name==='Office').children.find(e=>e.name==='NoteCraft');
  assert.ok(entry);assert.equal(on.applicationIds[entry.name],'notecraft');assert.equal(on.menuDisabledTitle(entry),null);
});

test('WebOS Building Modeler has its own qualified CAD launcher', () => {
  const name = 'WebOS Building Modeler';
  const cad = desktop => desktop.desktopMenu.find(entry => entry.name === 'CAD').children;
  assert.equal(cad(fixture([])).some(entry => entry.name === name), false);
  const desktop = fixture(['bimcraft']);
  const matches = cad(desktop).filter(entry => entry.name === name);
  assert.equal(matches.length, 1);
  assert.equal(desktop.applicationIds[name], 'bimcraft');
  assert.equal(desktop.menuDisabledTitle(matches[0]), null);
});

const managementPaths={
  '':{'Turnover':'turnover','Field Service':'field-service','Property Management':'property-management'},
  'Assets & Inventory':{'Asset Register':'asset-register','Fleet':'fleet','Inventory':'inventory'},
  'Client Services':{'Childcare':'childcare','Contracts':'contracts','CRM':'crm','Help Desk':'help-desk','Legal Case Management':'legal-case-management'},
  'Finance & Sales':{'Accounting':'accounting','Cap Table':'cap-table','Expenses':'expenses','Invoicing':'invoicing','Point of Sale':'point-of-sale'},
  'People & Projects':{'Hiring':'hiring','ProjectCraft':'projectcraft','Shifts':'shifts','Time Tracking':'time-tracking'},
  'Records & Reporting':{'Data Explorer (Perspective)':'data-explorer','MetricCraft':'metriccraft','Records':'records','Surveys':'surveys','Town Clerk':'town-clerk','Workspace Wiki':'workspace-wiki'},
};

for (const [section,apps] of Object.entries(managementPaths)) {
  for (const [name,id] of Object.entries(apps)) {
    test(name+' has one qualified launcher in Management'+(section?' / '+section:''),()=>{
      const f=fixture([id]);
      const menu=f.visibleMenuEntries(f.desktopMenu,true);
      const top=menu.find(e=>e.name==='Management').children;
      const group=section?top.find(e=>e.name===section).children:top;
      const item=group.find(e=>e.name===name);
      assert.ok(item);
      assert.equal(f.applicationIds[item.name],id);
      assert.equal(f.menuDisabledTitle(item),null);
      assert.equal(leaves(menu).filter(e=>f.applicationIds[e.name]===id).length,1);
      assert.equal(leaves(fixture([]).desktopMenu).some(e=>e.name===name),false);
    });
  }
}

test('account and preview visibility prune empty submenus at every level',()=>{
  const ids=['turnover','field-service','accounting','hiring','records','metriccraft'];
  const f=fixture(ids,{previews:['field-service','accounting','hiring','records'],grants:['accounting']});
  const top=signed=>f.visibleMenuEntries(f.desktopMenu,signed).find(e=>e.name==='Management').children;
  assert.deepEqual(Array.from(top(false),e=>e.name),['Finance & Sales','Records & Reporting']);
  assert.deepEqual(Array.from(leaves(top(false)),e=>e.name),['Accounting','MetricCraft']);
  assert.deepEqual(Array.from(leaves(top(true)),e=>e.name),['Turnover','Accounting','MetricCraft']);
  const partial=fixture(['turnover','field-service'],{previews:['field-service']});
  assert.equal(partial.visibleMenuEntries(partial.desktopMenu,false).some(e=>e.name==='Management'),false);
  assert.equal(leaves(partial.visibleMenuEntries(partial.desktopMenu,true)).some(e=>e.name==='Field Service'),false);
});

test('nested launchers retain their public labels and field tools stay one tap under Management',()=>{
  const ids=Object.values(managementPaths).flatMap(group=>Object.values(group));
  const f=fixture(ids),top=f.visibleMenuEntries(f.desktopMenu,true).find(e=>e.name==='Management').children;
  assert.deepEqual(Array.from(top.filter(e=>!e.children),e=>e.name),['Turnover','Field Service','Property Management']);
  const explorer=leaves(top).find(e=>f.applicationIds[e.name]==='data-explorer');
  assert.equal(f.applicationMenuNames.get(explorer),'Data Explorer (Perspective + DuckDB)');
});
