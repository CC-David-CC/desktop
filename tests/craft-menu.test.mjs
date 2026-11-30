import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../active-system/app.js',import.meta.url),'utf8');
const start=source.indexOf('const desktopMenu=['),policy=source.indexOf('function menuDisabledTitle(',start),end=source.indexOf('\nconst ',policy);
const selected={WordCraft:'wordcraft',PdfCraft:'pdfcraft',GridCraft:'gridcraft',DeckCraft:'deckcraft',PhotoCraft:'photocraft',VectorCraft:'vectorcraft',DesignCraft:'designcraft',FigCraft:'figcraft',AniCraft:'anicraft',LightCraft:'lightcraft',FilmCraft:'filmcraft',EffectCraft:'effectcraft',SoundCraft:'soundcraft',CADCraft:'cadcraft',SolidCraft:'solidcraft',PCBCraft:'pcbcraft',FieldCraft:'fieldcraft',SketchCraft:'sketchcraft',TextureCraft:'texturecraft',MaterialCraft:'materialcraft'};
function fixture(ids) {
  const context=vm.createContext({reference:{icons:{}},viewerProfile:{speech:false},enabledApp:id=>ids.includes(id)});
  const names=source.slice(source.indexOf('const layerAccountApps='),source.indexOf('async function renewAccountSession('));
  return vm.runInContext(names+'\n'+source.slice(start,end)+';({desktopMenu,applicationIds,menuDisabledTitle})',context);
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

test('Records launches from Office with its own package', () => {
  const app = fixture(['records']);
  const inOffice = f => f.desktopMenu.find(e => e.name === 'Office').children.find(e => e.name === 'Records');
  assert.equal(inOffice(fixture([])),undefined);
  assert.equal(app.applicationIds[inOffice(app).name],'records');
  assert.equal(app.menuDisabledTitle(inOffice(app)),null);
});

test('Surveys has its own Office launcher', () => {
  const desktop = fixture(['surveys']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Surveys');
  assert.equal(desktop.applicationIds[item.name],'surveys');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Workspace Wiki has its own Office launcher', () => {
  const desktop = fixture(['workspace-wiki']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Workspace Wiki');
  assert.equal(desktop.applicationIds[item.name],'workspace-wiki');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Hiring has its own Office launcher', () => {
  const desktop = fixture(['hiring']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Hiring');
  assert.equal(desktop.applicationIds[item.name],'hiring');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Shifts has its own Office launcher', () => {
  const desktop = fixture(['shifts']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Shifts');
  assert.equal(desktop.applicationIds[item.name],'shifts');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Fleet has its own Office launcher', () => {
  const desktop = fixture(['fleet']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Fleet');
  assert.equal(desktop.applicationIds[item.name],'fleet');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Asset Register has its own Office launcher', () => {
  const desktop = fixture(['asset-register']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Asset Register');
  assert.equal(desktop.applicationIds[item.name],'asset-register');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Property Management has its own Office launcher', () => {
  const desktop = fixture(['property-management']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Property Management');
  assert.equal(desktop.applicationIds[item.name],'property-management');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Childcare has its own Office launcher', () => {
  const desktop = fixture(['childcare']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Childcare');
  assert.equal(desktop.applicationIds[item.name],'childcare');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Legal Case Management has its own Office launcher', () => {
  const desktop = fixture(['legal-case-management']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Legal Case Management');
  assert.equal(desktop.applicationIds[item.name],'legal-case-management');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Field Service has its own Office launcher', () => {
  const desktop = fixture(['field-service']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Field Service');
  assert.equal(desktop.applicationIds[item.name],'field-service');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Cap Table has its own Office launcher', () => {
  const desktop = fixture(['cap-table']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Cap Table');
  assert.equal(desktop.applicationIds[item.name],'cap-table');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Point of Sale has its own Office launcher', () => {
  const desktop = fixture(['point-of-sale']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Point of Sale');
  assert.equal(desktop.applicationIds[item.name],'point-of-sale');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Time Tracking has its own Office launcher', () => {
  const desktop = fixture(['time-tracking']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Time Tracking');
  assert.equal(desktop.applicationIds[item.name],'time-tracking');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Inventory has its own Office launcher', () => {
  const desktop = fixture(['inventory']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Inventory');
  assert.equal(desktop.applicationIds[item.name],'inventory');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('CRM has its own Office launcher', () => {
  const desktop = fixture(['crm']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='CRM');
  assert.equal(desktop.applicationIds[item.name],'crm');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Help Desk has its own Office launcher', () => {
  const desktop = fixture(['help-desk']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Help Desk');
  assert.equal(desktop.applicationIds[item.name],'help-desk');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Contracts has its own Office launcher', () => {
  const desktop = fixture(['contracts']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Contracts');
  assert.equal(desktop.applicationIds[item.name],'contracts');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Invoicing has its own Office launcher', () => {
  const desktop = fixture(['invoicing']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Invoicing');
  assert.equal(desktop.applicationIds[item.name],'invoicing');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Expenses has its own Office launcher', () => {
  const desktop = fixture(['expenses']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Expenses');
  assert.equal(desktop.applicationIds[item.name],'expenses');
  assert.equal(desktop.menuDisabledTitle(item),null);
});

test('Accounting has its own Office launcher', () => {
  const desktop = fixture(['accounting']);
  const item = desktop.desktopMenu.find(g=>g.name==='Office').children.find(e=>e.name==='Accounting');
  assert.equal(desktop.applicationIds[item.name],'accounting');
  assert.equal(desktop.menuDisabledTitle(item),null);
});
