import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../active-system/app.js',import.meta.url),'utf8');
const start = source.indexOf('function feedback(');
const end = source.indexOf('\n}', start);
const handler = source.indexOf('const open=this.menu;');
const stop = source.indexOf('this.closePopups();',handler);
assert.ok(start>0 && end>start && handler>0 && stop>handler);

test('the Apps menu clears only the transient sign-in notice',()=>{
  const status={
    toggleAttribute(key,on){this[key]=on;},
    hasAttribute(key){return Boolean(this[key]);}
  };
  const context={$:()=>status,feedbackTimer:null,clearTimeout(){},setTimeout(){}};
  const desk=vm.runInNewContext(source.slice(start,end+2)+'\n({feedback,open(){'+source.slice(handler,stop)+'}})',context);
  desk.feedback('Signed in',true);
  desk.open();
  assert.equal(status.textContent,'');
  desk.feedback('Signed in',true);
  desk.feedback('Transfer needs review');
  desk.open();
  assert.equal(status.textContent,'Transfer needs review');
});
