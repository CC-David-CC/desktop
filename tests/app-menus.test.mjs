import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const path = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(path(name));
const source = read('active-system/app.js').toString('utf8');
const start = source.indexOf('const gameMenuArtwork =');
const end = source.indexOf('class Desktop {', start);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const applicationMenuItems = new WeakSet();
const context = {
  applicationMenuItems, innerWidth:390, clearTimeout,
  make:(tag, cls) => ({
    tag, cls, style:{}, setAttribute(k,v){ this[k]=v; },
    replaceWith(item){ this.replacement=item; }
  })
};
const {apps, games, decorate} = runInNewContext(source.slice(start,end) +
  '\n({apps:applicationMenuArtwork, games:gameMenuArtwork, decorate:addApplicationMenuArtwork})',context);

test('each of the 151 application paintings has a prompt, a unique thumbnail and a unique preview',()=>{
  const ids = [...apps.ids].sort();
  assert.equal(ids.length,151);
  assert.deepEqual(readdirSync(path('app-menu-prompts')).sort(),ids.map(x=>x+'.txt').sort());
  const inventory = {}, images = new Set(), prompts = new Set();
  for (const id of ids) {
    assert.match(id,/^[a-z0-9-]+$/);
    assert.ok(!games.games.has(id));
    const prompt = read('app-menu-prompts/'+id+'.txt');
    assert.ok(prompt.length>200);
    prompts.add(sha(prompt));
  }
  assert.equal(prompts.size,151);
  for (const [size,width] of [['thumbs',192],['covers',960]]) {
    const prefix='active-system'+apps.folder+size+'/';
    assert.deepEqual(readdirSync(path(prefix)).sort(),ids.map(x=>x+'.webp').sort());
    for (const id of ids) {
      const key=size+'/'+id+'.webp', bytes=read(prefix+id+'.webp');
      assert.equal(bytes.toString('ascii',0,4),'RIFF',key);
      assert.equal(bytes.toString('ascii',8,16),'WEBPVP8 ',key);
      assert.equal(bytes.readUInt32LE(4)+8,bytes.length,key);
      assert.equal(bytes.readUInt16LE(26),width,key);
      const height=bytes.readUInt16LE(28);
      assert.ok(width/height>1.38 && width/height<1.62,key);
      if (size==='thumbs') assert.ok(bytes.length<15*1024,key);
      inventory[key]={bytes:bytes.length,sha256:sha(bytes)};
      images.add(inventory[key].sha256);
    }
  }
  assert.equal(images.size,302);
  assert.equal(apps.folder,'/assets/desktop/app-menus/'+sha(JSON.stringify(inventory))+'/');
});

function rowFor(id,{registered=true, disabled=false, mobile=true, entry={}}={}) {
  const arrow={},label={style:{}};
  const row={dataset:{},style:{},disabled,querySelector:s=>s==='.arrow'?arrow:label};
  const glyph={replaceWith(item){this.image=item;}};
  if (registered) applicationMenuItems.add(entry);
  decorate(row, glyph, id, entry, mobile);
  return {row, glyph, image:glyph.image};
}

test('all catalog entries use decorative images without an extra button, gesture or mobile preview',()=>{
  for (const [width,expected] of [[320,57],[390,69],[820,69]]) {
    context.innerWidth=width;
    for (const id of apps.ids) {
      const {row, image}=rowFor(id);
      assert.equal(row.dataset.appArt,id);
      assert.equal(image.src,apps.folder+'thumbs/'+id+'.webp');
      assert.equal(image.tag,'img');
      assert.equal(image.cls,'app-menu-art');
      assert.equal(image.alt,'');
      assert.equal(image['aria-hidden'],'true');
      assert.equal(image.draggable,false);
      assert.equal(image.style.pointerEvents,'none');
      assert.equal(image.width,expected);
      assert.equal(image.width/image.height,1.5);
    }
  }
});

test('desktop can restore each original glyph if the WebP is missing',()=>{
  for (const id of apps.ids) {
    const {row,glyph,image}=rowFor(id,{mobile:false});
    assert.equal(image.width,60);
    image.onerror();
    assert.equal(image.replacement,glyph);
    assert.equal(row.disabled,false);
  }
});

test('the menu index binds static leaves, protecting personal apps and unrelated items',()=>{
  assert.ok(source.includes('const applicationMenuItems=new WeakSet();'));
  const index=source.slice(source.indexOf('function indexApplicationMenu('),source.indexOf('function appIcon('));
  assert.ok(index.includes('applicationMenuItems.add(entry);'));
  assert.equal(source.split('addApplicationMenuArtwork(row,glyph,app,entry,this.mobile);').length,2);
  assert.equal(source.split('indexApplicationMenu(desktopMenu);').length,2);
  for (const id of ['files','support','ledger','crm','wordcraft','calculator']) {
    assert.ok(apps.ids.has(id));
    for (const opt of [{registered:false,entry:{name:'Files'}},{disabled:true},{entry:{action(){}}},{entry:{children:[]}}]) {
      const {row,image}=rowFor(id,opt);
      assert.equal(row.disabled,!!opt.disabled);
      assert.equal(image,undefined);
      assert.equal(row.dataset.appArt,undefined);
    }
  }
  for (const id of [undefined,'browser','microduck','kinetic-relay','voice-input','../../unknown']) {
    assert.equal(rowFor(id).image,undefined);
  }
});
