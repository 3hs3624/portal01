'use strict';
/* Business metrics (metadata engine M3, semantic layer).
   A metric = name + calculation (measure column, aggregate, card filters) for one dataset (source+sheet).
   Chart cards keep the materialized measure/aggregate/cardFilters plus metricId; editing a metric
   rewrites every card that references it, so dashboards using the same metric stay consistent. */
const METRIC_STORAGE='insight-bi-metrics-v1',METRIC_ID=/^[A-Za-z0-9_-]{1,80}$/;
const METRIC_AGGREGATES={sum:'합계',avg:'평균',count:'건수',min:'최솟값',max:'최댓값'};
const metricState={editing:''};
function safeMetric(m){
 if(!m||!METRIC_ID.test(m.id||'')||typeof m.name!=='string'||!m.name.trim()||m.name.trim().length>60||typeof m.sourceId!=='string'||typeof m.sheet!=='string'||typeof m.measure!=='string'||!m.measure||!Object.hasOwn(METRIC_AGGREGATES,m.aggregate))throw Error('지표 정의를 확인해 주세요.');
 return {id:m.id,name:m.name.trim(),description:typeof m.description==='string'?m.description.trim().slice(0,240):'',sourceId:m.sourceId,sheet:m.sheet,measure:m.measure,...(typeof m.fieldId==='string'&&m.fieldId?{fieldId:m.fieldId}:{}),aggregate:m.aggregate,cardFilters:safeCardFilters(m.cardFilters),updatedAt:typeof m.updatedAt==='string'?m.updatedAt:new Date().toISOString()};
}
function readMetrics(){try{const list=JSON.parse(localStorage.getItem(METRIC_STORAGE)||'[]');return Array.isArray(list)?list.flatMap(m=>{try{return [safeMetric(m)]}catch{return []}}):[]}catch{return []}}
function writeMetrics(list){const safe=list.map(safeMetric);if(new Set(safe.map(m=>m.id)).size!==safe.length)throw Error('지표 ID가 중복되었습니다.');localStorage.setItem(METRIC_STORAGE,JSON.stringify(safe));if(typeof storageChanged==='function')storageChanged();return safe}
const currentMetricSource=()=>({sourceId:state.connectionId||'',sheet:state.sheet||''});
function metricsForCurrent(){const {sourceId,sheet}=currentMetricSource();return readMetrics().filter(m=>m.sourceId===sourceId&&m.sheet===sheet)}
const metricMatches=(m,c)=>m&&c&&c.measure===m.measure&&c.aggregate===m.aggregate;
// The explorer keeps a metric link only while its measure/aggregate still equal the metric definition.
function activeMetricId(){const m=readMetrics().find(x=>x.id===state.metricId);return metricMatches(m,state)?m.id:''}
function metricUsage(id){
 const uses=[],label=(c,i)=>c.title||`${i+1}번 카드`;
 for(const d of readDashboards())d.board.forEach((c,i)=>{if(c.metricId===id)uses.push({dashboardId:d.id,dashboard:d.name,card:label(c,i),saved:true})});
 if(!dashboardState.id)state.board.forEach((c,i)=>{if(c.metricId===id)uses.push({dashboardId:'',dashboard:'현재 보드(저장 전)',card:label(c,i),saved:false})});
 return uses;
}
function applyMetricToCard(c,m){return {...c,measure:m.measure,aggregate:m.aggregate,cardFilters:safeCardFilters(m.cardFilters),metricId:m.id}}
// Same type rule as profile(), applied to the metric's own source table.
function metricColumnType(m,name){
 const t=typeof findDataRecord==='function'?findDataRecord(m.sourceId)?.sheets?.[m.sheet]:null,i=t?.columns?.indexOf(name);if(!(i>=0))return 'category';
 const values=t.rows.map(r=>r[i]).filter(v=>v!==null&&v!==undefined&&v!=='');const nums=values.filter(v=>numeric(v)!==null).length;
 return values.length&&values.every(isDate)?'date':values.length&&nums/values.length>=.95?'number':'category';
}
// Dashboards whose cards now use more columns must list them in schema, so compatibility checks require them.
function withMetricSchema(d,m){
 const names=new Set(d.schema.map(s=>s.name)),add=[m.measure,...safeCardFilters(m.cardFilters).map(f=>f.column)].filter((c,i,a)=>c&&!names.has(c)&&a.indexOf(c)===i);
 return add.length?{...d,schema:[...d.schema,...add.map(name=>({name,type:metricColumnType(m,name)}))]}:d;
}
function propagateMetric(m){
 let count=0;const dashboards=readDashboards().map(d=>{let hit=false;const board=d.board.map(c=>c.metricId===m.id?(count++,hit=true,applyMetricToCard(c,m)):c);return hit?withMetricSchema({...d,board},m):d});
 if(count)writeDashboards(dashboards);
 state.board=state.board.map(c=>c.metricId===m.id?applyMetricToCard(c,m):c);
 if(state.metricId===m.id)Object.assign(state,{measure:m.measure,aggregate:m.aggregate,cardFilters:safeCardFilters(m.cardFilters)});
 return count;
}
function saveMetricDefinition(input){
 const list=readMetrics(),now=new Date().toISOString(),existing=list.find(m=>m.id===input.id);
 const rec=typeof findDataRecord==='function'?findDataRecord(input.sourceId):null,table=rec?.sheets?.[input.sheet],fieldId=table&&typeof fieldIdOf==='function'?fieldIdOf(table,input.measure):'';
 const m=safeMetric({...existing,...input,...(fieldId?{fieldId}:{}),id:input.id||crypto.randomUUID(),updatedAt:now});
 if(list.some(x=>x.id!==m.id&&x.sourceId===m.sourceId&&x.sheet===m.sheet&&x.name===m.name))throw Error('같은 데이터에 같은 이름의 지표가 있습니다.');
 writeMetrics(existing?list.map(x=>x.id===m.id?m:x):[...list,m]);const updated=existing?propagateMetric(m):0;return {metric:m,updated};
}
function deleteMetricDefinition(id){
 const list=readMetrics();if(!list.some(m=>m.id===id))return 0;let count=0;
 const strip=c=>{if(c.metricId!==id)return c;count++;const {metricId,...rest}=c;return rest};
 writeDashboards(readDashboards().map(d=>({...d,board:d.board.map(strip)})));state.board=state.board.map(strip);if(state.metricId===id)state.metricId='';
 writeMetrics(list.filter(m=>m.id!==id));return count;
}
function metricFormula(m){return `${METRIC_AGGREGATES[m.aggregate]}(${m.measure})${m.cardFilters.length?' · 필터 '+m.cardFilters.length+'개':''}`}
function renderMetricPicker(){
 const select=$('#metricSelect');if(!select)return;const list=metricsForCurrent(),active=activeMetricId();
 select.replaceChildren(new Option('직접 지정',''),...list.map(m=>new Option(m.name+' · '+metricFormula(m),m.id)));select.value=active;
 $('#saveMetric').disabled=!state.measure||Boolean(state.readOnly);
}
function renderMetricList(){
 const body=$('#metricRows');if(!body)return;const list=readMetrics(),names=new Map(connectedData.map(r=>[r.originId||r.id,r.name]));$('#metricCount').textContent=list.length+'개 지표';
 if(!list.length){const row=el('tr'),cell=el('td','muted','정의된 지표가 없습니다. 차트 스튜디오에서 기준·지표·집계를 고른 뒤 ‘지표로 저장’을 누르세요.');cell.colSpan=5;row.append(cell);return body.replaceChildren(row)}
 body.replaceChildren(...list.map(m=>{const row=el('tr'),uses=metricUsage(m.id).filter(u=>u.saved);row.dataset.metricId=m.id;
  row.append(el('td','',m.name),el('td','',(names.get(m.sourceId)||'연결 해제된 데이터')+' / '+m.sheet),el('td','',metricFormula(m)),el('td','',uses.length?uses.length+'개 카드':'사용 안 함'));
  const actions=el('td','catalog-row-actions'),edit=el('button','','수정'),remove=el('button','','삭제');edit.type=remove.type='button';edit.setAttribute('aria-label',m.name+' 지표 수정');remove.setAttribute('aria-label',m.name+' 지표 삭제');
  edit.onclick=()=>openMetricDialog(m.id);remove.onclick=()=>{const n=metricUsage(m.id).length;if(!window.confirm(`‘${m.name}’ 지표를 삭제할까요?${n?` 이 지표를 쓰는 카드 ${n}개는 현재 값으로 남고 지표 연결만 해제됩니다.`:''}`))return;const count=deleteMetricDefinition(m.id);renderMetricList();renderMetricPicker();renderAll();notify(`지표를 삭제했습니다.${count?` 카드 ${count}개의 지표 연결을 해제했습니다.`:''}`)};
  actions.append(edit,remove);row.append(actions);return row}));
}
function openMetricDialog(id=''){
 const dialog=$('#metricDialog'),m=readMetrics().find(x=>x.id===id),cols=m?(findDataRecord(m.sourceId)?.sheets?.[m.sheet]?.columns||[m.measure]):dataset().columns;
 metricState.editing=m?m.id:'';$('#metricDialogTitle').textContent=m?'지표 수정':'지표로 저장';
 $('#metricName').value=m?.name||'';$('#metricDescription').value=m?.description||'';
 $('#metricMeasure').replaceChildren(...cols.map(c=>new Option(c,c)));$('#metricMeasure').value=m?.measure||state.measure;
 $('#metricAggregate').value=m?.aggregate||state.aggregate;$('#metricError').textContent='';
 const uses=m?metricUsage(m.id):[];$('#metricImpact').replaceChildren(...(m?[el('b','',uses.length?`변경하면 이 지표를 쓰는 카드 ${uses.length}개가 함께 바뀝니다.`:'이 지표를 쓰는 카드가 없습니다.'),...uses.slice(0,20).map(u=>el('span','',u.dashboard+' · '+u.card))]:[el('span','','현재 차트의 필터 '+safeCardFilters(state.cardFilters).length+'개가 지표 계산식에 포함됩니다.')]));
 if(!dialog.open)dialog.showModal();$('#metricName').focus();
}
function submitMetricDialog(e){
 e.preventDefault();try{
  const id=metricState.editing,old=readMetrics().find(x=>x.id===id),src=old||currentMetricSource();
  if(!src.sourceId||!src.sheet)throw Error('연결된 데이터를 먼저 선택해 주세요.');
  const {metric,updated}=saveMetricDefinition({...(old||{}),id,name:$('#metricName').value,description:$('#metricDescription').value,sourceId:src.sourceId,sheet:src.sheet,measure:$('#metricMeasure').value,aggregate:$('#metricAggregate').value,cardFilters:old?old.cardFilters:state.cardFilters});
  if(!old){state.metricId=metric.id;state.measure=metric.measure;state.aggregate=metric.aggregate}
  $('#metricDialog').close();refreshControls();renderAll();renderMetricList();notify(old?`지표를 수정했습니다.${updated?` 저장된 카드 ${updated}개에 반영했습니다.`:''}`:`‘${metric.name}’ 지표를 저장했습니다. 이 차트는 지표와 연결됩니다.`);
 }catch(error){$('#metricError').textContent=error.message}
}
function selectMetric(id){
 const m=readMetrics().find(x=>x.id===id);if(!m){state.metricId='';return renderAll()}
 if(!dataset().columns.includes(m.measure))return notify('지표의 열이 현재 데이터에 없습니다: '+m.measure);
 Object.assign(state,{metricId:m.id,measure:m.measure,aggregate:m.aggregate,cardFilters:safeCardFilters(m.cardFilters)});if(typeof renderCardFilterEditor==='function')renderCardFilterEditor('chart');refreshControls();renderAll();
}
function initMetrics(){
 $('#metricSelect').onchange=e=>selectMetric(e.target.value);$('#saveMetric').onclick=()=>openMetricDialog('');
 $('#metricForm').onsubmit=submitMetricDialog;$('#cancelMetric').onclick=()=>$('#metricDialog').close();
 renderMetricPicker();renderMetricList();
}
InsightExtensions.around('refreshControls',{id:'metrics',order:40},next=>function(...args){const result=next(...args);renderMetricPicker();return result});
InsightExtensions.around('renderDataCatalog',{id:'metrics',order:40},next=>function(...args){const result=next(...args);renderMetricList();return result});
// Column renames in the data detail window also rename the measure of metrics on that sheet.
// Metrics already moved by an inner wrapper (e.g. field ids) are left alone, so swapped names are not reverted.
InsightExtensions.around('applyDetailTable',{id:'metrics',order:40},next=>function(request,payload,...args){
 const before=new Map(readMetrics().map(m=>[m.id,m.measure])),result=next(request,payload,...args),record=connectedData.find(r=>r.id===request.id),mapping=payload?.mapping||{};
 if(record){const sourceId=record.originId||record.id;let changed=false;
  const list=readMetrics().map(m=>{if(m.sourceId!==sourceId||m.sheet!==request.sheet||m.measure!==before.get(m.id))return m;const target=mapping[m.measure];if(typeof target==='string'&&target!==m.measure){changed=true;return {...m,measure:target,cardFilters:m.cardFilters.map(f=>({...f,column:mapping[f.column]||f.column}))}}return m});
  if(changed){writeMetrics(list);renderMetricList();renderMetricPicker()}}
 return result;
});
InsightExtensions.around('captureWorkspace',{id:'metrics',order:40},next=>function(...args){return {...next(...args),metrics:readMetrics()}});
InsightExtensions.around('validateWorkspaceBundle',{id:'metrics',order:40},next=>function(w,...args){const result=next(w,...args);if(w.metrics!==undefined){if(!Array.isArray(w.metrics)||w.metrics.length>500)throw Error('지표 정의 형식 오류');w.metrics.forEach(safeMetric)}return result});
// Older bundles without metrics keep the local metric list instead of erasing it.
InsightExtensions.around('restoreWorkspaceBundle',{id:'metrics',order:40},next=>async function(w,...args){const result=await next(w,...args);if(Array.isArray(w?.metrics)){localStorage.setItem(METRIC_STORAGE,JSON.stringify(w.metrics.map(safeMetric)));renderMetricPicker();renderMetricList()}return result});
window.addEventListener('DOMContentLoaded',initMetrics);
