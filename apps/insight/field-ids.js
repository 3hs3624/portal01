'use strict';
/* Dataset field identifiers (metadata engine M1).
   Every sheet keeps fieldIds parallel to its columns. Column renames in the data detail window keep the id,
   saved dashboards record the fieldId of each schema column, and a dashboard whose column was renamed is
   reconnected by fieldId. Relinking to another source can map missing columns explicitly. */
const FIELD_ID=/^f_[A-Za-z0-9-]{6,64}$/;
const newFieldId=()=>'f_'+crypto.randomUUID();
function ensureFieldIds(sheet){
 if(!sheet||!Array.isArray(sheet.columns))return sheet;
 const ids=Array.isArray(sheet.fieldIds)&&sheet.fieldIds.length===sheet.columns.length&&sheet.fieldIds.every(x=>FIELD_ID.test(x))&&new Set(sheet.fieldIds).size===sheet.fieldIds.length?sheet.fieldIds:sheet.columns.map(()=>newFieldId());
 sheet.fieldIds=ids;return sheet;
}
function ensureRecordFieldIds(record){for(const sheet of Object.values(record?.sheets||{}))ensureFieldIds(sheet);return record}
function ensureAllFieldIds(){[...connectedData,...detachedData].forEach(ensureRecordFieldIds)}
function fieldIdOf(sheet,name){const i=sheet?.columns?.indexOf(name);return i>=0?ensureFieldIds(sheet).fieldIds[i]:''}
function columnOfField(sheet,fieldId){const i=fieldId?ensureFieldIds(sheet).fieldIds.indexOf(fieldId):-1;return i>=0?sheet.columns[i]:''}
// Rename every column reference of a saved dashboard record (explorer, cards, slicers, filters, schema).
function remapDashboardColumns(d,mapping,schemaFor){
 const map=c=>mapping[c]||c;
 return {...d,explorer:remapTableConfig(d.explorer,mapping),board:d.board.map(c=>remapTableConfig(c,mapping)),slicers:safeSlicers(d.slicers).map(s=>({...s,column:map(s.column)})),filters:{...d.filters,filterColumn:map(d.filters.filterColumn)},schema:d.schema.map(c=>({...c,name:map(c.name),...(schemaFor?schemaFor(map(c.name)):{})}))};
}
function remapMetricsForSheet(sourceId,sheet,mapping,table){
 if(typeof readMetrics!=='function')return;let changed=false;
 const next=readMetrics().map(m=>{if(m.sourceId!==sourceId||m.sheet!==sheet)return m;const name=m.fieldId?columnOfField(table,m.fieldId):'',target=name||mapping[m.measure],renamed=typeof target==='string'&&target?target:m.measure;
  // Filter columns follow the same rename, so a metric filtering its own measure stays valid.
  const cardFilters=m.cardFilters.map(f=>{const to=mapping[f.column];return typeof to==='string'&&to!==f.column?{...f,column:to}:f}),filtersChanged=cardFilters.some((f,i)=>f!==m.cardFilters[i]);
  if(renamed!==m.measure||filtersChanged){changed=true;return {...m,measure:renamed,cardFilters}}return m});
 if(changed)writeMetrics(next);
}
// Registration: every sheet gets ids before the source record is stored.
InsightExtensions.around('registerConnectedData',{id:'field-ids',order:5},next=>function(name,sheets,...args){
 const before=new Map(connectedData.map(r=>[r.id,r.sheets]));for(const sheet of Object.values(sheets||{}))ensureFieldIds(sheet);
 const id=next(name,sheets,...args),record=connectedData.find(r=>r.id===id),old=before.get(id);
 // Replacing the same source keeps the id of every column whose name is unchanged.
 if(record&&old&&old!==record.sheets)for(const [sheet,table]of Object.entries(record.sheets)){const prev=old[sheet];if(prev)table.fieldIds=table.columns.map((c,i)=>fieldIdOf(prev,c)||table.fieldIds[i])}
 return id;
});
// Data detail saves validate the table (dropping extra keys); carry ids across renames and moves.
InsightExtensions.around('applyDetailTable',{id:'field-ids',order:10},next=>function(request,payload,...args){
 const record=connectedData.find(r=>r.id===request.id),old=record?.sheets?.[request.sheet];const oldTable=old?{columns:[...old.columns],fieldIds:[...ensureFieldIds(old).fieldIds]}:null;
 const result=next(request,payload,...args),table=record?.sheets?.[request.sheet];
 if(table&&oldTable){const mapping=payload.mapping||{},byNew=new Map();oldTable.columns.forEach((c,i)=>{const target=Object.hasOwn(mapping,c)?mapping[c]:c;if(target!==null&&table.columns.includes(target)&&!byNew.has(target))byNew.set(target,oldTable.fieldIds[i])});
  table.fieldIds=table.columns.map(c=>byNew.get(c)||newFieldId());
  const sourceId=record.originId||record.id;writeDashboards(readDashboards().map(d=>sourceMatches(d,record,request.sheet)?{...d,schema:d.schema.map(s=>({...s,fieldId:fieldIdOf(table,s.name)||s.fieldId}))}:d));
  remapMetricsForSheet(sourceId,request.sheet,mapping,table);if(typeof renderMetricList==='function')renderMetricList();
 }
 return result;
});
// New dashboard records remember the fieldId of each schema column.
InsightExtensions.around('createDashboardRecord',{id:'field-ids',order:10},next=>function(...args){
 const record=next(...args),sheet=dataset();return {...record,schema:record.schema.map(c=>({...c,fieldId:fieldIdOf(sheet,c.name)||undefined}))};
});
// Opening a dashboard: a schema column missing by name but present by fieldId is renamed in the record first.
InsightExtensions.around('dashboardCompatibility',{id:'field-ids',order:10},next=>function(record,...args){
 const sheet=dataset(),mapping={};
 // A field id found in the sheet wins over the stored name (the old name may now belong to another column).
 for(const c of record?.schema||[])if(c.fieldId){const name=columnOfField(sheet,c.fieldId);if(name&&name!==c.name)mapping[c.name]=name}
 if(Object.keys(mapping).length){Object.assign(record,remapDashboardColumns(record,mapping));const saved=readDashboards();if(saved.some(d=>d.id===record.id))writeDashboards(saved.map(d=>d.id===record.id?{...record}:d))}
 return next(record,...args);
});
InsightExtensions.around('restoreWorkspaceBundle',{id:'field-ids',order:30},next=>async function(...args){const result=await next(...args);ensureAllFieldIds();return result});
// Legacy dashboards saved without dataSource.id: link them once to the single matching active source.
function migrateLegacyDashboardLinks(){
 let changed=0;const saved=readDashboards().map(d=>{
  if(!d.dataSource||d.dataSource.id)return d;const candidates=connectedData.filter(r=>!r.readOnly&&r.name===d.dataSource.name&&r.sheets[d.dataSource.sheet]);
  if(candidates.length!==1)return d;changed++;return {...d,dataSource:{...d.dataSource,id:candidates[0].originId||candidates[0].id}};
 });
 if(changed)writeDashboards(saved);return changed;
}
InsightExtensions.around('initWorkspaceStorage',{id:'field-ids',order:20},next=>async function(...args){try{return await next(...args)}finally{ensureAllFieldIds();migrateLegacyDashboardLinks()}});
// Relink: list the dashboard's schema columns missing (by name and type) in the chosen sheet and let the user map them.
function relinkTarget(){try{const [id,sheet]=JSON.parse($('#relinkDashboardSource').value);const source=connectedData.find(r=>r.id===id);return source?.sheets[sheet]?{source,sheet,table:source.sheets[sheet]}:null}catch{return null}}
function sheetProfile(table){const prev={sheets:state.sheets,sheet:state.sheet};state.sheets={x:table};state.sheet='x';try{return profile()}finally{Object.assign(state,prev)}}
function renderRelinkMapping(){
 const box=$('#relinkMapping'),dashboard=readDashboards().find(d=>d.id===relinkDashboardId),target=relinkTarget();if(!box)return;box.replaceChildren();if(!dashboard||!target)return;
 const prof=sheetProfile(target.table),byName=new Map(prof.map(c=>[c.name,c])),missing=dashboard.schema.filter(c=>byName.get(c.name)?.type!==c.type);
 box.dataset.matched=JSON.stringify(dashboard.schema.filter(c=>!missing.includes(c)).map(c=>c.name));
 if(!missing.length){box.append(el('p','muted','필요한 열이 모두 있습니다.'));return}
 box.append(el('p','',`이 시트에 없는 열 ${missing.length}개를 같은 유형의 열로 연결하세요.`));
 for(const c of missing){const label=el('label','relink-map-row'),select=el('select');select.dataset.column=c.name;select.append(new Option('선택하세요',''),...prof.filter(p=>p.type===c.type).map(p=>new Option(p.name,p.name)));
  const guess=prof.find(p=>p.type===c.type&&p.name.trim().toLocaleLowerCase()===c.name.trim().toLocaleLowerCase());if(guess)select.value=guess.name;
  label.append(el('span','',`${c.name} (${{number:'숫자',category:'범주',date:'날짜'}[c.type]})`),select);box.append(label)}
}
function relinkMappingValues(){const mapping={};for(const s of document.querySelectorAll('#relinkMapping select')){if(!s.value)throw Error('연결할 열을 모두 선택해 주세요: '+s.dataset.column);mapping[s.dataset.column]=s.value}const targets=Object.values(mapping);let matched=[];try{matched=JSON.parse($('#relinkMapping').dataset.matched||'[]')}catch{}
 // A target may not be chosen twice, nor be a column the dashboard already uses by its own name.
 if(new Set(targets).size!==targets.length)throw Error('한 열을 두 번 연결할 수 없습니다.');const taken=targets.find(t=>matched.includes(t));if(taken)throw Error(`‘${taken}’ 열은 이미 같은 이름으로 연결되어 있습니다. 다른 열을 고르세요.`);return mapping}
function applyRelinkMapping(dashboard,mapping,target){
 const prof=sheetProfile(target.table),byName=new Map(prof.map(c=>[c.name,c]));
 return remapDashboardColumns(dashboard,mapping,name=>({type:byName.get(name)?.type,fieldId:fieldIdOf(target.table,name)||undefined}));
}
window.addEventListener('DOMContentLoaded',()=>{const select=$('#relinkDashboardSource');if(select)select.addEventListener('change',renderRelinkMapping)});
InsightExtensions.around('openRelinkDashboard',{id:'field-ids',order:10},next=>function(...args){const result=next(...args);renderRelinkMapping();return result});
