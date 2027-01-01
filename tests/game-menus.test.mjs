import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const path=name=>new URL('../'+name,import.meta.url);
const read=name=>readFileSync(path(name));
const source=read('active-system/app.js').toString('utf8');
const begin=source.indexOf('const gameMenuArtwork =');
const end=source.indexOf('class Desktop {',begin);
const context={innerWidth:390,make:()=>({style:{},setAttribute(){}})};
const {art,insert}=runInNewContext(source.slice(begin,end)+'\n({art:gameMenuArtwork,insert:addGameMenuArtwork})',context);
const ids=[...art.categories.values(),...art.games];

test('all 41 menu items have an illustration and small WebP',()=>{
  assert.equal(art.categories.size,5);
  assert.equal(art.games.size,36);
  assert.equal(new Set(ids).size,41);
  const files={};
  for(const size of ['thumbs','covers']){
    const prefix='active-system'+art.folder+size+'/';
    assert.equal(readdirSync(path(prefix)).length,ids.length);
    for(const id of ids.slice().sort()){
      const asset=read(prefix+id+'.webp');
      assert.equal(asset.subarray(8,12).toString(),'WEBP');
      assert.ok(read('game-menu-prompts/'+id+'.txt').length>80);
      files[size+'/'+id+'.webp']={bytes:asset.length,sha256:createHash('sha256').update(asset).digest('hex')};
    }
  }
  const fingerprint=createHash('sha256').update(JSON.stringify(files)).digest('hex');
  assert.equal(art.folder,'/assets/desktop/game-menus/'+fingerprint+'/');
});
test('only the Games submenus use the illustrated launcher',()=>{
  const cases=[
    [null,'Games',{name:'Arcade games',children:[]},'arcade'],
    ['math-path','Learning & Strategy',{name:'Math Path'},'math-path'],
    ['microduck','Physics games (XR planned)',{name:'Microduck'},'microduck'],
    ['kinetic-relay','YOUR APP HERE',{name:'Kinetic Relay',action(){}},null],
    ['clockwork-room','Other',{name:'Clockwork Room'},null],
    ['files','Interactive games',{name:'Files'},null]
  ];
  for(const [app,menu,entry,expected] of cases){
    const row={style:{},dataset:{},disabled:app==='microduck'};
    let replacement;
    insert(row,{replaceWith(n){replacement=n}},app,menu,entry,true);
    assert.equal(row.dataset.gameArt??null,expected);
    assert.equal(row.disabled,app==='microduck');
    if(expected){
      assert.equal(replacement.alt,'');
      assert.equal(replacement.src,art.folder+'thumbs/'+expected+'.webp');
    }
  }
  assert.equal(source.split('addGameMenuArtwork(row,glyph,app,parentLabel,entry,this.mobile);').length,2);
});

test('released games use their short names and keep their preview launch aliases',()=>{
  for(const title of ['Garden Defense','Pocket Rally','Kinetic Relay','Rhythm Garden','Snake Garden','Pocket Golf']){
    const id=title.toLowerCase().replaceAll(' ','-');
    assert.ok(art.games.has(id),title);
    assert.ok(source.includes("name:'"+title+"',icon:'"+id+"'"),title);
    assert.ok(!source.includes("name:'"+title+" (preview)'"),title);
    for(const alias of [title,title+' (preview)']){
      assert.ok(source.includes("'"+alias+"':'"+id+"'"),alias);
    }
  }
});
