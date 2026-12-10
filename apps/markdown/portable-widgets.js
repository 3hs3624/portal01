/* Portable, data-backed charts. External embed IDs are references, never data. */
(() => {
 'use strict';
 const REF=/^\[embed:\s*(node\/[A-Za-z0-9_-]{1,128})\]$/;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const n=node('button',text);n.type='button';n.onclick=fn;return n;};
 const svg=(tag,attrs={},text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;};
 const empty=ref=>({version:1,title:ref?'외부 위젯':'새 차트 위젯',type:'line',sourceRef:ref||'',rows:[],xKey:'',series:[],width:100});
 function token(t){const plain=t.tokens?t.tokens.map(x=>['text','escape'].includes(x.type)?x.text:'\0').join(''):t.text;const m=t.type==='paragraph'&&REF.exec(plain?.trim()||'');return m?{type:'studioWidget',attrs:{kind:'portable-chart',data:JSON.stringify(empty(m[1]))}}:null;}
 function paste(view,event){
  if(!view.editable||event.target.closest?.('td,th'))return false;
  const text=event.clipboardData?.getData('text/plain')||'',tokens=marked.lexer(text,{gfm:true});
  if(!tokens.some(t=>token(t)))return false;
  const fragment=document.createDocumentFragment();
  for(const t of tokens){const promoted=token(t);if(promoted){const section=node('section');section.dataset.studioWidget='portable-chart';section.dataset.studioData=encodeURIComponent(promoted.attrs.data);fragment.append(section);}else{const list=[t];list.links=tokens.links;fragment.append(richSanitize(marked.parser(list,{gfm:true})).content);}}
  const slice=BlockEngine.DOMParser.fromSchema(view.state.schema).parseSlice(fragment);
  event.preventDefault();view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());return true;
 }
 function csv(text){
  const delimiter=text.includes('\t')?'\t':',',rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!cell||quoted)quoted=!quoted;else cell+=c;}else if(c===delimiter&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=c;}
  if(quoted)throw Error('CSV의 따옴표를 닫아 주세요.');row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
  const headers=rows.shift()?.map(x=>x.trim());if(!headers?.length||headers.some(x=>!x)||new Set(headers).size!==headers.length)throw Error('비어 있지 않은 고유한 열 이름이 필요합니다.');
  return rows.map(r=>{if(r.length!==headers.length)throw Error('행마다 열 개수가 같아야 합니다.');return Object.fromEntries(headers.map((h,i)=>[h,r[i]]));});
 }
 const number=v=>v===null||v===undefined||typeof v==='string'&&!v.trim()?null:Number(String(v).replace(/,/g,'').replace(/%$/,''));
 function validate(d){
  if(!d||typeof d!=='object'||Array.isArray(d))throw Error('위젯 객체가 필요합니다.');
  const rows=d.rows;if(!Array.isArray(rows)||rows.length>2000)throw Error('데이터는 최대 2,000행입니다.');
  if(!['line','bar','timeline'].includes(d.type))throw Error('꺾은선, 막대 또는 일정 타임라인을 선택하세요.');
  const keys=rows.length?Object.keys(rows[0]):[];if(keys.length>30||keys.some(k=>k.length>100))throw Error('열은 최대30개, 이름은100자까지입니다.');
  if(rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)||!['string','number','boolean'].includes(typeof r[k])&&r[k]!==null||String(r[k]??'').length>500)))throw Error('동일한 열 구조와500자 이내의 단순 값이 필요합니다.');
  if(rows.length&&!keys.includes(d.xKey))throw Error('가로축/작업명 열을 선택하세요.');
  if(d.type==='timeline'&&rows.length){
   if(!keys.includes(d.startKey)||!keys.includes(d.endKey))throw Error('시작일과 종료일 열을 선택하세요.');
   for(const r of rows){const a=date(r[d.startKey]),b=date(r[d.endKey]);if(a===null||b===null||a>b)throw Error('일정은 유효한 YYYY-MM-DD이며 시작일이 종료일보다 늦을 수 없습니다.');}
   if(d.referenceDate&&date(d.referenceDate)===null)throw Error('기준일은 YYYY-MM-DD 형식입니다.');
  }else if(rows.length){if(!Array.isArray(d.series)||!d.series.length||d.series.length>8||d.series.some(k=>!keys.includes(k)||k===d.xKey))throw Error('숫자 계열을1~8개 선택하세요.');for(const k of d.series)if(rows.some(r=>number(r[k])!==null&&(!Number.isFinite(number(r[k]))||Math.abs(number(r[k]))>1e12))||!rows.some(r=>Number.isFinite(number(r[k]))&&number(r[k])!==null))throw Error(k+' 열에 숫자 또는 빈 값만 입력하세요.');}
  const image=typeof d.image==='string'?d.image:'';if(image&&(!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/.test(image)||image.length>2800000))throw Error('이미지는2MB 이내 PNG/JPEG/WebP/GIF만 지원합니다.');
  return {...d,version:1,title:String(d.title||'차트 위젯').slice(0,200),rows,xKey:String(d.xKey||''),series:d.series||[],image,width:Math.max(40,Math.min(100,Number(d.width)||100))};
 }
 function date(value){const s=String(value||'').trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t:null;}
 function chart(d){
  const timeline=d.type==='timeline',visible=timeline?d.rows.slice(0,100):d.rows,height=timeline?Math.max(240,visible.length*34+96):350,left=timeline?235:82,right=30,top=timeline||d.series.length<=4?42:62,bottom=height-46,width=960;
  const out=svg('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-label':d.title,xmlns:'http://www.w3.org/2000/svg'});out.append(svg('title',{},d.title),svg('rect',{width,height,rx:10,fill:'#111827'}));
  const text=(x,y,label,extra={})=>out.append(svg('text',{x,y,fill:'#dbe4f0','font-size':12,'font-family':'system-ui, sans-serif',...extra},label));
  if(timeline){
   const starts=visible.map(r=>date(r[d.startKey])),ends=visible.map(r=>date(r[d.endKey]));let lo=Math.min(...starts),hi=Math.max(...ends);const reference=date(d.referenceDate);if(reference!==null){lo=Math.min(lo,reference);hi=Math.max(hi,reference);}if(lo===hi)hi+=86400000;const x=t=>left+(t-lo)/(hi-lo)*(width-left-right);
   for(let i=0;i<=4;i++){const t=lo+(hi-lo)*i/4,xx=x(t);out.append(svg('line',{x1:xx,x2:xx,y1:top,y2:bottom,stroke:'#334155'}));text(xx,25,new Date(t).toISOString().slice(5,10),{'text-anchor':'middle'});}
   visible.forEach((r,i)=>{const y=top+i*34+15,a=x(starts[i]),b=x(ends[i]),label=String(r[d.xKey]);text(12,y+4,label.length>25?label.slice(0,24)+'…':label);out.append(svg('line',{x1:left,x2:width-right,y1:y+13,y2:y+13,stroke:'#243043'}));let shape;if(starts[i]===ends[i])shape=svg('path',{d:`M${a} ${y-7}l7 7-7 7-7-7Z`,fill:'#60a5fa'});else shape=svg('rect',{x:a,y:y-8,width:Math.max(3,b-a),height:16,rx:8,fill:'#1e3a5f',stroke:'#60a5fa'});shape.append(svg('title',{},`${label}: ${r[d.startKey]} ~ ${r[d.endKey]}`));out.append(shape);text(a,y-12,String(r[d.startKey]).slice(5)+(starts[i]===ends[i]?'':' ~ '+String(r[d.endKey]).slice(5)),{'font-size':10});});
   const ref=date(d.referenceDate);if(ref!==null&&ref>=lo&&ref<=hi){const xx=x(ref);out.append(svg('line',{x1:xx,x2:xx,y1:top-10,y2:bottom,stroke:'#fbbf24','stroke-dasharray':'5 4'}));text(xx,bottom+24,'기준 '+d.referenceDate,{'text-anchor':'middle',fill:'#fbbf24'});}
  }else{
   const dates=d.rows.map(r=>date(r[d.xKey])),dateMin=Math.min(...dates.filter(v=>v!==null)),dateMax=Math.max(...dates.filter(v=>v!==null)),temporal=d.type==='line'&&dates.every(v=>v!==null)&&dateMax>dateMin;
   const all=d.rows.flatMap(r=>d.series.map(k=>number(r[k]))).filter(v=>v!==null);let lo=Math.min(0,...all),hi=Math.max(0,...all);if(lo===hi)hi=lo+1;const y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top),x=i=>left+(temporal?(dates[i]-dateMin)/(dateMax-dateMin):d.rows.length===1?.5:i/(d.rows.length-1))*(width-left-right),colors=['#60a5fa','#fbbf24','#34d399','#f472b6','#c4b5fd','#fb923c','#22d3ee','#a3e635'];
   for(let i=0;i<=4;i++){const yy=top+(bottom-top)*i/4;out.append(svg('line',{x1:left,x2:width-right,y1:yy,y2:yy,stroke:'#334155'}));text(left-10,yy+4,new Intl.NumberFormat('ko-KR',{notation:Math.abs(hi-(hi-lo)*i/4)>=1e6?'compact':'standard',maximumSignificantDigits:4}).format(hi-(hi-lo)*i/4),{'text-anchor':'end'});}
   d.series.forEach((k,j)=>{text(left+(j%4)*210,20+Math.floor(j/4)*20,k.slice(0,15),{fill:colors[j]});let path='';d.rows.forEach((r,i)=>{const v=number(r[k]);if(v===null){path+=' ';return;}const xx=x(i),yy=y(v);if(d.type==='bar'){const step=(width-left-right)/Math.max(1,d.rows.length),w=Math.min(26,step/(d.series.length+1));const bar=svg('rect',{x:left+step*(i+.5)+(j-d.series.length/2)*w,y:Math.min(yy,y(0)),width:Math.max(1,w-1),height:Math.max(1,Math.abs(yy-y(0))),fill:colors[j]});bar.append(svg('title',{},`${r[d.xKey]} · ${k}: ${v}`));out.append(bar);}else{path+=(path&&!path.endsWith(' ')?'L':'M')+xx+' '+yy;const dot=svg('circle',{cx:xx,cy:yy,r:3,fill:colors[j]});dot.append(svg('title',{},`${r[d.xKey]} · ${k}: ${v}`));out.append(dot);}});if(d.type==='line')out.append(svg('path',{d:path.trim(),fill:'none',stroke:colors[j],'stroke-width':2}));});
   const indices=[...new Set(Array.from({length:Math.min(6,d.rows.length)},(_,i)=>Math.round(i*(d.rows.length-1)/Math.max(1,Math.min(6,d.rows.length)-1))))];for(const i of indices)text(x(i),bottom+25,String(d.rows[i][d.xKey]).slice(0,20),{'text-anchor':i===0?'start':i===d.rows.length-1?'end':'middle'});
  }
  return out;
 }
 function download(name,text,type){const u=URL.createObjectURL(new Blob([text],{type})),a=node('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);}
 async function png(d,graphic,status){let u;try{u=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(graphic)],{type:'image/svg+xml'}));const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=u;});const c=document.createElement('canvas');c.width=960*2;c.height=Math.ceil(graphic.viewBox.baseVal.height)*2;c.getContext('2d').drawImage(img,0,0,c.width,c.height);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error();download(d.title.replace(/[\\/:*?"<>|]/g,'_')+'.png',blob,'image/png');status.textContent='PNG를 저장했습니다.';}catch{status.textContent='이미지를 저장하지 못했습니다. 다시 시도해 주세요.';}finally{if(u)URL.revokeObjectURL(u);}}
 function table(host,d,staticMode){const details=node('details'),summary=node('summary','데이터 · '+d.rows.length+'행');details.append(summary);const wrap=node('div',undefined,'portable-data'),t=node('table'),head=node('tr');const keys=Object.keys(d.rows[0]);keys.forEach(k=>head.append(node('th',k)));const thead=node('thead');thead.append(head);const tbody=node('tbody');t.append(thead,tbody);wrap.append(t);details.append(wrap);host.append(details);let page=0;const status=node('span');const draw=()=>{tbody.replaceChildren();for(const row of d.rows.slice(staticMode?0:page*50,staticMode?d.rows.length:(page+1)*50)){const tr=node('tr');keys.forEach(k=>tr.append(node('td',String(row[k]??''))));tbody.append(tr);}status.textContent=(page+1)+' / '+Math.ceil(d.rows.length/50);};draw();if(!staticMode){const prev=button('이전',()=>{if(page>0)page--;draw();}),next=button('다음',()=>{if((page+1)*50<d.rows.length)page++;draw();});details.append(prev,status,next);}else details.open=true;}
 function resize(host,d,update){
  const handle=button('폭 조절',()=>{});handle.className='portable-resize';handle.setAttribute('role','separator');handle.setAttribute('aria-label','위젯 폭 조절');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-valuemin','40');handle.setAttribute('aria-valuemax','100');handle.setAttribute('aria-valuenow',d.width);let drag=null;
  const cancel=()=>{if(drag){host.style.width=d.width+'%';handle.setAttribute('aria-valuenow',d.width);drag=null;}};
  handle.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();drag={id:e.pointerId,x:e.clientX,base:host.getBoundingClientRect().width/(d.width/100),value:d.width};handle.setPointerCapture(e.pointerId);};
  handle.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;drag.value=Math.round(Math.max(40,Math.min(100,d.width+(e.clientX-drag.x)/drag.base*100)));host.style.width=drag.value+'%';handle.setAttribute('aria-valuenow',drag.value);};
  handle.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;const width=drag.value;drag=null;if(host.isConnected)update({...d,width});};handle.onpointercancel=cancel;handle.onlostpointercapture=cancel;
  handle.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancel();}else if(['ArrowLeft','ArrowRight','Home'].includes(e.key)){e.preventDefault();const id=host.dataset.blockId,doc=APP.activeId;update({...d,width:e.key==='Home'?100:Math.max(40,Math.min(100,d.width+(e.key==='ArrowLeft'?-5:5)))});requestAnimationFrame(()=>{if(APP.activeId===doc)[...document.querySelectorAll('[data-studio-widget=portable-chart]')].find(n=>n.dataset.blockId===id)?.querySelector('.portable-resize')?.focus({preventScroll:true});});}};host.append(handle);
 }
 function render(host,input,update,editable,staticMode=false){
  const d=validate(input);host.classList.add('portable-widget');host.style.width=d.width+'%';host.style.maxWidth='100%';host.append(node('h3',d.title));
  if(d.sourceRef&&!d.rows.length&&!d.image){host.append(node('p','Claude 외부 위젯 · '+d.sourceRef),node('p','이 표시는 원본 차트 데이터가 아닙니다. PNG 이미지를 선택하거나 CSV·JSON 데이터를 연결하면 이 문서 안에서 표시됩니다.','portable-notice'));}
  let graphic;if(d.rows.length){graphic=chart(d);host.append(graphic);if(d.type==='timeline'&&d.rows.length>100)host.append(node('p','차트에는 앞100개 일정을 표시합니다. 전체 자료는 데이터 표에서 확인하세요.'));table(host,d,staticMode);}else if(d.image){const img=node('img');img.src=d.image;img.alt=d.title;img.onerror=()=>{img.replaceWith(node('p','이미지를 읽을 수 없습니다. 편집에서 다시 선택해 주세요.'));};host.append(img);}else if(!d.sourceRef)host.append(node('p','CSV·JSON 데이터 또는 이미지를 연결해 위젯을 완성하세요.'));
  if(staticMode)return;
  if(editable)resize(host,d,update);
  const actions=node('div',undefined,'portable-widget-actions'),status=node('span');status.setAttribute('role','status');
  if(editable)actions.append(button('데이터·이미지 편집',()=>edit(d,update)),button('폭 줄이기',()=>update({...d,width:Math.max(40,d.width-10)})),button('폭 늘리기',()=>update({...d,width:Math.min(100,d.width+10)})));
  if(graphic)actions.append(button('PNG 저장',()=>png(d,graphic,status)));
  if(d.rows.length)actions.append(button('위젯 JSON 내려받기',()=>download('widget.json',JSON.stringify(d,null,2),'application/json')));
  actions.append(status);host.append(actions);
 }
 function edit(original,update){
  const docId=APP.activeId;openStudioDialog('차트·일정 위젯 편집',dialog=>{
   let image=original.image||'';const title=node('input'),type=node('select'),source=node('textarea'),x=node('select'),series=node('div'),start=node('select'),end=node('select'),ref=node('input'),file=node('input'),error=node('p',undefined,'portable-error');error.setAttribute('role','alert');title.value=original.title;ref.type='date';ref.value=original.referenceDate||'';
   for(const [value,label]of [['line','꺾은선'],['bar','막대'],['timeline','일정 타임라인']]){const o=node('option',label);o.value=value;type.append(o);}type.value=original.type;
   source.value=original.rows.length?JSON.stringify(original.rows,null,2):'';source.placeholder='DATE,PLAN,ACTUAL\n2026-01-01,10,8\n2026-01-11,20,18';source.rows=9;
   const label=(name,control)=>{control.setAttribute('aria-label',name);const l=node(control.tagName==='DIV'?'fieldset':'label',undefined,'portable-field');if(control.tagName==='DIV')l.append(node('legend',name));else l.append(document.createTextNode(name));l.append(control);dialog.append(l);};label('위젯 제목',title);label('차트 종류',type);label('데이터 (CSV·TSV 또는 JSON)',source);
   let rows=original.rows,selection=original.series||[],mappingSource=original,loadedText=source.value,imageLoading=false,imageRead=0;
   const options=(control,keys,chosen)=>{control.replaceChildren();keys.forEach(k=>{const o=node('option',k);o.value=k;control.append(o);});if(keys.includes(chosen))control.value=chosen;};
   const mapping=()=>{const keys=Object.keys(rows[0]||{});options(x,keys,mappingSource.xKey||keys[0]);options(start,keys,keys.includes(mappingSource.startKey)?mappingSource.startKey:keys.find(k=>/start|시작/i.test(k))||keys[1]);options(end,keys,keys.includes(mappingSource.endKey)?mappingSource.endKey:keys.find(k=>/end|종료/i.test(k))||keys[2]);series.replaceChildren();keys.forEach(k=>{const c=node('input');c.type='checkbox';c.value=k;c.checked=selection.includes(k)||!selection.length&&k!==x.value&&rows.some(r=>number(r[k])!==null)&&rows.every(r=>number(r[k])===null||Number.isFinite(number(r[k])));const l=node('label',k);l.prepend(c);series.append(l);});};mapping();
   dialog.append(button('열 확인·데이터 읽기',()=>{try{const text=source.value.trim().replace(/^\uFEFF/,'');if(text.length>1500000)throw Error('데이터는1.5MB 이내로 입력하세요.');const parsed=/^[\[{]/.test(text)?JSON.parse(text):csv(text);rows=Array.isArray(parsed)?parsed:parsed.rows;if(!Array.isArray(rows)||rows.length>2000||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('객체 행 배열이 필요합니다 (최대2,000행).');mappingSource=Array.isArray(parsed)?original:{...original,...parsed};selection=Array.isArray(parsed)?[]:parsed.series||[];if(!Array.isArray(parsed)){if(parsed.title)title.value=String(parsed.title);if(['line','bar','timeline'].includes(parsed.type))type.value=parsed.type;if(parsed.referenceDate)ref.value=parsed.referenceDate;}loadedText=source.value;mapping();error.textContent=rows.length+'행의 열을 읽었습니다. 아래 매핑을 확인하고 적용하세요.';}catch(e){error.textContent=e.message;rows=[];mapping();}}));
   label('가로축 / 작업명 열',x);label('숫자 계열 (최대8개)',series);label('일정 시작일 열',start);label('일정 종료일 열 (같은 날짜는 마일스톤)',end);label('기준일 (선택)',ref);file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif';label('데이터 대신 PNG·JPEG·WebP·GIF 선택 (2MB 이내)',file);
   file.onchange=async()=>{const read=++imageRead;imageLoading=true;try{const f=file.files[0];if(!f)return;if(f.size>2*1024*1024)throw Error('이미지는2MB 이내로 선택하세요.');const value=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);});validate({...empty(),image:value});if(read!==imageRead)return;image=value;error.textContent='이미지를 읽었습니다. 적용을 눌러 저장하세요.';}catch(e){error.textContent=e.message||'이미지를 읽지 못했습니다.';}finally{if(read===imageRead)imageLoading=false;}};
   dialog.append(button('이미지 제거',()=>{image='';file.value='';error.textContent='적용 시 이미지를 제거합니다.';}),node('p','데이터가 있으면 차트를 표시하고, 데이터가 없으면 이미지를 표시합니다. 데이터 수정 후에는 열 확인·데이터 읽기를 눌러 주세요.'),error,button('적용',()=>{try{if(imageLoading)throw Error('이미지를 읽는 중입니다. 완료 후 적용하세요.');if(source.value!==loadedText)throw Error('데이터가 바뀌었습니다. 열 확인·데이터 읽기를 먼저 눌러 주세요.');if(APP.activeId!==docId||!RICH.editor?.isEditable)throw Error('문서가 바뀌었거나 편집 권한이 없습니다. 다시 열어 주세요.');const d=validate({...original,title:title.value,type:type.value,rows,xKey:x.value,series:[...series.querySelectorAll('input:checked')].map(c=>c.value),startKey:start.value,endKey:end.value,referenceDate:ref.value,image});update(d);studioDialog.close();}catch(e){error.textContent=e.message;}}),button('취소',()=>studioDialog.close()));
  });
 }
 function exportHTML(html){const t=document.createElement('template');t.innerHTML=html;for(const host of t.content.querySelectorAll('section[data-studio-widget="portable-chart"]')){try{const d=JSON.parse(studioDecodeAttribute(host.dataset.studioData));host.replaceChildren();render(host,d,()=>{},false,true);}catch{host.replaceChildren(node('p','위젯 데이터를 확인하세요.'));}}return t.innerHTML;}
 window.StudioPortableWidgets={token,paste,render,empty,validate,csv,exportHTML};
})();
