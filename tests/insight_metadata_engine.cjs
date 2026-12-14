'use strict';
// M2: JSON templates/recommendation rules reproduce the pre-M2 hardcoded results (tests/fixtures/insight_preset_golden.json).
const assert=require('assert'),fs=require('fs'),path=require('path');
const engine=require('../apps/insight/metadata-engine.js');
const pkg=JSON.parse(fs.readFileSync(path.join(__dirname,'../metadata/insight.json'),'utf8')),defs=pkg.definitions;
const golden=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/insight_preset_golden.json'),'utf8'));
const numeric=v=>typeof v==='number'?v:(v===''||v==null||isNaN(Number(v))?null:Number(v));
const CHARTS=['bar','horizontal','line','area','donut','scatter','heatmap','treemap','histogram','boxplot','waterfall','funnel','table'];
let checked=0;
for(const [name,g] of Object.entries(golden)){
 if(!g.data)continue;
 const profile=g.profile.map((c,index)=>({...c,index}));
 for(const id of ['basic1','basic2','basic3']){
  assert.deepStrictEqual(engine.buildTemplate(defs,id,engine.context(profile,g.data.rows,g.data.rows,numeric)),g.presets[id],name+'/'+id);checked++;
 }
 const recs=engine.recommend(defs,engine.context(profile,g.data.rows,g.data.rows,numeric));
 assert.deepStrictEqual(recs.map(r=>({title:r.title+' →',reason:r.reason,type:r.type,dimension:r.dimension,measure:r.measure,aggregate:r.aggregate})),g.recommendations.map(({label,...r})=>r),name+'/recommendations');checked++;
}
assert.deepStrictEqual(engine.validate(defs,CHARTS),[]);
assert.throws(()=>engine.buildTemplate(defs,'nope',engine.context([{name:'a',index:0,type:'number',unique:1}],[[1]],[[1]],numeric)),/알 수 없는/);
assert.throws(()=>engine.buildTemplate(defs,'basic1',engine.context([],[],[],numeric)),/분석할 데이터 열/);
const bad={...defs,templates:[{...defs.templates[0],board:[{type:'bar',when:{eval:'x'},then:{},else:{}}]}]};
assert.ok(engine.validate(bad,CHARTS).some(e=>/허용되지 않은 조건/.test(e)));
const badType={...defs,templates:[{...defs.templates[0],explorer:{type:'pie3d'}}]};
assert.ok(engine.validate(badType,CHARTS).some(e=>/차트 유형 오류/.test(e)));
console.log('PASS M2 JSON templates and recommendation rules match the pre-M2 results ('+checked+' comparisons) and reject unknown operators/chart types');
