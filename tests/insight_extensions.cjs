'use strict';
// Insight BI extension points: the final chain follows declared order, not registration (script load) order.
const assert=require('assert');const {create}=require('../apps/insight/extensions.js');
function run(order){
 const scope={calls:[],showPage(p){scope.calls.push('base:'+p);return 'ok'}};const ext=create(scope);
 const reg={a:()=>ext.around('showPage',{id:'edit-session',order:10},n=>p=>{scope.calls.push('edit');return n(p)}),
  b:()=>ext.around('showPage',{id:'workspace-storage',order:20},n=>p=>{scope.calls.push('storage');return n(p)}),
  c:()=>ext.around('showPage',{id:'navigation-state',order:30},n=>p=>{scope.calls.push('nav');return n(p)})};
 for(const k of order)reg[k]();
 assert.strictEqual(scope.showPage('x'),'ok');return {calls:scope.calls,chain:ext.describe()[0].chain};
}
const expected=run(['a','b','c']);
assert.deepStrictEqual(expected.calls,['nav','storage','edit','base:x']);
for(const order of [['c','b','a'],['b','a','c'],['c','a','b']])assert.deepStrictEqual(run(order),expected);
const scope={f(){}};const ext=create(scope);ext.around('f',{id:'x',order:1},n=>n);
assert.throws(()=>ext.around('f',{id:'x',order:2},n=>n),/Duplicate/);
assert.throws(()=>ext.around('f',{id:'y',order:1},n=>n),/Duplicate/);
assert.throws(()=>ext.around('missing',{id:'y',order:1},n=>n),/Missing/);
assert.throws(()=>ext.around('f',{id:'z',order:3},()=>null),/did not return/);
console.log('PASS Insight extension chain is independent of registration order and rejects duplicate, missing and invalid wrappers');
assert.deepStrictEqual(ext.describe()[0].chain,['x@1']);
