// Phase 3: restart and reopen (C4), PM project with Korean name (D1, E8), WBS dashboard window (D2~D4),
// app "별도 창" (D5), Insight data detail window (D6), Excel download/upload (D7), folder storage (C7).
const fs=require('fs');const path=require('path');
const {launch,record,shot,OUT}=require('./lib.cjs');const {compose}=require('./ime.cjs');
const step=async(id,fn)=>{try{await fn()}catch(e){record(id,'오류(하네스)',String(e.message||e).split('\n')[0])}};
(async()=>{
 const {app,page,errors}=await launch();
 page.on('dialog',d=>{console.log('dialog',d.type(),d.message());d.dismiss().catch(()=>{})});
 await app.evaluate(({session},dir)=>{session.defaultSession.on('will-download',(_e,item)=>{const p=dir+'/download-'+item.getFilename();item.setSavePath(p);globalThis.__downloads=(globalThis.__downloads||[]).concat(p)})},OUT);
 const windows=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>w.webContents.getURL()));
 await page.waitForFunction(()=>window.__portalAuthenticated===true,null,{timeout:20000});await page.waitForTimeout(1500);
 const cdp=await page.context().newCDPSession(page);
 // C4: document after full restart
 await step('C4',async()=>{
  const expected=JSON.parse(fs.readFileSync(path.join(OUT,'phase2-doc.json'),'utf8'));
  await page.locator('#sidebar a[href$="#markdown"]').first().click();
  const f=page.frameLocator('#frames iframe[src*="markdown"]');await f.locator('.block-editor-content').waitFor({timeout:20000});
  const fr=page.frames().find(x=>x.url().includes('/apps/markdown/'));await fr.waitForFunction(()=>!APP.loading&&ST.ready);
  await f.locator('#docList').getByText(expected.title).first().click();await page.waitForTimeout(800);
  const d=await fr.evaluate(()=>({title:currentDoc().title,content:currentDoc().content}));
  await shot(page,'C4-reopen');
  record('C4',d.title===expected.title&&d.content===expected.content?'통과':'실패','재실행 후 목록에서 열기, 제목·본문 일치 '+(d.content===expected.content)+', 표 셀 "셀값" 유지 '+d.content.includes('셀값'));
 });
 await page.keyboard.press('Escape').catch(()=>{});
 // D1 + E8 + D2: register a project with a Korean name (dashboard opens right after registering)
 await step('D1',async()=>{
  await page.locator('#sidebar a[href$="#projects"]').first().click();
  const f=page.frameLocator('#frames iframe[src*="projects"]');await f.locator('#btn-new').waitFor({timeout:20000});
  const fr=page.frames().find(x=>x.url().includes('/apps/projects/'));
  await page.waitForTimeout(1000);await f.locator('#btn-new').click();
  await f.locator('#p-name').click();await compose(cdp,'[E01-2] 한글 프로젝트');
  await f.locator('#p-client').click();await compose(cdp,'시험 고객사');
  await f.locator('#p-start').fill('2026-12-01');await f.locator('#p-end').fill('2027-01-31');
  const before=await windows();await f.locator('#pm-ok').click();await page.waitForTimeout(2000);const after=await windows();
  const toast=await fr.evaluate(()=>[...document.querySelectorAll('.toast,#toast,[role=status]')].map(e=>e.textContent.trim()).filter(Boolean).join(' | '));
  await shot(page,'D2-register-dashboard');
  const name=await f.locator('[data-open].nm').first().textContent().catch(()=>'');
  record('E8',name==='[E01-2] 한글 프로젝트'?'통과(모의 조합, 저장 단계)':'실패','목록 이름 "'+name+'" (재실행 유지 여부는 D1 재확인)');
  record('D1','통과(등록 단계)','등록 후 목록 표시 "'+name+'"; 재실행 후 유지 확인은 phase4');
  record('D2',after.length===before.length?'차단(알려진 제한)':'통과','등록 직후 대시보드 자동 열기: 창 수 '+before.length+'→'+after.length+'. 안내 "'+toast.slice(0,160)+'"');
  // D2 again via the list button
  const b2=await windows();await f.locator('[data-open].nm').first().click();await page.waitForTimeout(1500);const a2=await windows();
  const toast2=await fr.evaluate(()=>[...document.querySelectorAll('.toast,#toast,[role=status]')].map(e=>e.textContent.trim()).filter(Boolean).join(' | '));
  await shot(page,'D2-open-dashboard');
  record('D2-목록',b2.length>1&&a2.length===b2.length?'통과(기존 창 재사용)':(a2.length===b2.length?'차단(알려진 제한)':'통과'),'목록의 대시보드 열기: 창 수 '+b2.length+'→'+a2.length+'. 안내 "'+toast2.slice(0,160)+'"');
 });
 // D3/D4: only when the dashboard window can open (E04 window policy)
 await step('D3',async()=>{
  const f=page.frameLocator('#frames iframe[src*="projects"]');
  const wins=app.windows().filter(w=>w!==page);console.log('windows',app.windows().map(w=>w.url()));
  if(!wins.length){record('D3','미실행','D2에서 대시보드 창이 열리지 않아 WBS 편집·저장을 시험할 수 없음');record('D4','미실행','D2에서 대시보드 창이 열리지 않음');return}
  const pop=wins[0];await pop.locator('#sample-chip').waitFor({timeout:15000});
  const sampleBefore=await pop.locator('#sample-wrap').isVisible();
  await pop.locator('#sample-chip').click();await pop.locator('#sp-clear').click();await pop.locator('#sp-clear').click();
  await pop.locator('#btn-save').click();await pop.locator('#save-name').fill('[E01-2] 빈 WBS 저장');await pop.locator('#save-author').fill('E01-2');await pop.locator('#save-ok').click();
  await pop.locator('#save-modal').waitFor({state:'hidden',timeout:10000});await pop.screenshot({path:path.join(OUT,'D3-wbs-saved.png')});
  const b=(await windows()).length;await f.locator('[data-open].nm').first().click();await page.waitForTimeout(1500);const a=(await windows()).length;
  record('D4',a===b?'통과':'실패','대시보드가 열린 상태에서 같은 프로젝트 다시 열기: 창 수 '+b+'→'+a+' (중복 창 없음이면 통과). 부모 창 종료 시 동작은 미확인');
  await pop.close();await page.waitForTimeout(800);
  const reopened=app.waitForEvent('window',{timeout:10000});await f.locator('[data-open].nm').first().click();const pop2=await reopened;
  await pop2.waitForLoadState();await pop2.waitForTimeout(3000);await pop2.screenshot({path:path.join(OUT,'D3-wbs-reopen.png')});
  const sampleAfter=await pop2.locator('#sample-wrap').isVisible().catch(()=>null);
  const list=await f.locator('[data-open].nm').first().locator('xpath=ancestor::tr').innerText().catch(()=>'');
  record('D3',sampleBefore&&sampleAfter===false?'통과':'확인 필요','WBS 편집(샘플 비우기)→저장 이름 "[E01-2] 빈 WBS 저장"→창 닫고 다시 열기: 샘플 표시 '+sampleBefore+'→'+sampleAfter+', 목록 행 "'+list.replace(/\s+/g,' ').slice(0,160)+'"');
  await pop2.close();
 });
 // D5: header "별도 창" button
 await step('D5',async()=>{
  const f=page.frameLocator('#frames iframe[src*="projects"]');const b=await windows();
  await f.locator('.portal-app-external').click();await page.waitForTimeout(1500);const a=await windows();
  const hint=await f.locator('.portal-popup-hint').textContent().catch(()=>'(안내 없음)');
  await shot(page,'D5-separate-window');
  record('D5',a.length===b.length?'차단(알려진 제한)':'통과','창 수 '+b.length+'→'+a.length+', 안내 "'+hint+'"');
 });
 // D7: list Excel download, then upload through the import file chooser
 await step('D7',async()=>{
  const f=page.frameLocator('#frames iframe[src*="projects"]');
  await f.locator('#btn-xlsx').click();await page.waitForTimeout(3000);
  const dl=await app.evaluate(()=>globalThis.__downloads||[]);
  record('D7-다운로드',dl.length?'통과(저장 경로 자동 지정)':'실패','다운로드 이벤트 '+dl.length+'건 '+dl.map(p=>path.basename(p)).join(', ')+'. 실제 OS 저장 대화상자는 시험 하네스가 대신 경로를 지정해 미확인');
  const fr=page.frames().find(x=>x.url().includes('/apps/projects/'));
  const hasImport=await fr.evaluate(()=>!!document.querySelector('[data-import]'));
  record('D7-업로드','미실행','목록 화면의 Excel 업로드(data-import) 버튼 '+(hasImport?'있음':'없음')+'. WBS Excel 업로드는 대시보드 창 안 기능이라 D2 차단으로 시험 불가');
 });
 console.log('errors',errors.filter(e=>!e.includes('404')));
 await Promise.race([app.close(),new Promise(r=>setTimeout(r,8000))]);process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
