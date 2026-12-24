// Phase 2: restart with saved session (B5), Write Studio editing (C1~C3, C5, C6) and simulated IME (E1~E5, E7).
const {launch,record,shot}=require('./lib.cjs');const {compose}=require('./ime.cjs');
(async()=>{
 const {app,page,errors}=await launch();
 page.on('dialog',d=>{console.log('dialog',d.type(),d.message());d.dismiss().catch(()=>{})});
 await page.waitForFunction(()=>window.__portalAuthenticated===true,null,{timeout:20000});
 record('B5','통과(모의 서버)','재실행 후 인증코드 입력 없이 세션 복원(로컬 프로필의 세션 + /auth/v1/user 확인)');
 await page.waitForTimeout(1500);await page.locator('#sidebar a[href$="#markdown"]').first().click();
 const f=page.frameLocator('#frames iframe[src*="markdown"]');
 await f.locator('.block-editor-content').waitFor({timeout:20000});
 const fr=page.frames().find(x=>x.url().includes('/apps/markdown/'));
 await fr.waitForFunction(()=>!APP.loading&&ST.ready);
 const cdp=await page.context().newCDPSession(page);
 const doc=()=>fr.evaluate(()=>({id:currentDoc().id,title:currentDoc().title,content:currentDoc().content}));
 // C1 + E1: new document, Korean/English/digits, fast composition without delays
 await f.locator('#newDoc').click();await page.waitForTimeout(500);
 await f.locator('#docTitle').click();await page.keyboard.press('Control+a');
 await compose(cdp,'[E01-2] 한글 문서 123 ABC');
 await f.locator('.block-editor-content').click();await page.keyboard.press('Control+End');
 await compose(cdp,'한글 입력 테스트입니다');
 let d=await doc();const docId=d.id;
 record('C1',d.title==='[E01-2] 한글 문서 123 ABC'&&d.content.includes('한글 입력 테스트입니다')?'통과':'실패','제목 "'+d.title+'", 본문 "'+d.content+'"');
 record('E1',d.content==='한글 입력 테스트입니다'?'통과(모의 조합)':'실패','자모 단계 조합 후 확정, 결과 "'+d.content+'"');
 // E2: Enter while the last syllable is still composing
 await compose(cdp,' 줄바꿈',{commit:false});
 await cdp.send('Input.imeSetComposition',{text:'꿈',selectionStart:1,selectionEnd:1});
 await page.keyboard.press('Enter');await compose(cdp,'다음 줄');await page.waitForTimeout(200);
 d=await doc();const lines=d.content.split('\n').filter(Boolean);
 record('E2',/줄바꿈\n+다음 줄/.test(d.content)&&(d.content.match(/꿈/g)||[]).length===1?'통과(모의 조합)':'실패','결과 본문 '+JSON.stringify(d.content));
 // E3: undo right after composing
 await compose(cdp,' 되돌리기');const before=(await doc()).content;
 await page.keyboard.press('Control+z');await page.waitForTimeout(300);const after=(await doc()).content;
 record('E3',after!==before&&!after.includes('되돌리기')?'통과(모의 조합)':(after!==before?'확인 필요':'실패'),'되돌리기 전 끝 '+JSON.stringify(before.slice(-12))+' → 후 끝 '+JSON.stringify(after.slice(-12)));
 // E7: click elsewhere while composing
 await page.keyboard.press('Control+End');await compose(cdp,' 확정',{commit:false});
 await f.locator('#docTitle').click();await page.waitForTimeout(300);d=await doc();
 record('E7',d.content.includes('확정')?'통과(모의 조합)':'실패','조합 중 제목 칸 클릭 후 본문 끝 '+JSON.stringify(d.content.slice(-10)));
 // C2: automatic save to the selected storage (this browser profile)
 await fr.waitForFunction(()=>!ST.dirty&&!ST.saving&&APP.generation===APP.localGeneration,null,{timeout:20000});
 const status=await f.locator('#saveWorkspace').textContent();const saved=await fr.evaluate(id=>storageAPI('load',{id:activeStorage().id}).then(r=>r.workspace.documents.find(x=>x.id===id)),docId);
 await shot(page,'C2-saved');
 record('C2',saved&&saved.title===d.title&&saved.content===d.content?'통과':'실패','상태 "'+status.trim()+'", 저장본 제목 일치 '+(saved?.title===d.title));
 // C5 + E4: table block, add row, Korean cell, Enter during composition
 await f.locator('.block-editor-content').click();await page.keyboard.press('Control+End');await page.keyboard.press('Enter');
 await f.locator('[data-command="table"]').first().click();await page.waitForTimeout(500);
 const table=f.locator('.block-editor-content table').last();await table.waitFor();
 const rows0=await table.locator('tr').count();
 await table.locator('tr').last().locator('td').first().hover();await f.locator('#studioTableAddRow').click();await page.waitForTimeout(300);
 const rows1=await table.locator('tr').count();
 await table.locator('tr').last().locator('td').first().click();await compose(cdp,'셀값',{commit:false});
 await page.keyboard.press('Enter');await page.waitForTimeout(300);
 const rows2=await table.locator('tr').count();const cell=await table.locator('tr').nth(rows1-1).locator('td').first().innerText();
 record('E4',rows2===rows1?'통과(모의 조합)':'실패','셀 조합 중 Enter 전후 행 수 '+rows1+'→'+rows2+', 셀 "'+cell.replace(/\n/g,'⏎')+'"');
 await fr.waitForFunction(()=>!ST.dirty&&!ST.saving&&APP.generation===APP.localGeneration,null,{timeout:20000});
 d=await doc();
 record('C5',rows1===rows0+1&&d.content.includes('셀값')?'통과(저장 단계)':'실패','행 '+rows0+'→'+rows1+' 추가, 저장된 Markdown에 "셀값" 포함 '+d.content.includes('셀값')+' (재열기 확인은 C4)');
 await shot(page,'C5-table');
 // C3: move to another document and back
 const snapshot=await doc();
 await f.locator('#docList').getByText('Write Studio 시작하기').first().click();await page.waitForTimeout(800);
 const other=(await doc()).title;
 await f.locator('#docList').getByText('[E01-2] 한글 문서 123 ABC').first().click();await page.waitForTimeout(800);
 d=await doc();
 record('C3',other!==snapshot.title&&d.title===snapshot.title&&d.content===snapshot.content?'통과':'실패','다른 문서 "'+other+'" 이동 후 복귀, 제목·본문 일치 '+(d.content===snapshot.content));
 // C6: close the window with an unsaved change
 await f.locator('.block-editor-content').click();await page.keyboard.press('Control+End');await compose(cdp,' 미저장');
 const close=await app.evaluate(async({BrowserWindow,dialog})=>{const w=BrowserWindow.getAllWindows()[0],show=dialog.showMessageBoxSync;let asked=0;dialog.showMessageBoxSync=()=>{asked++;return 0};w.close();await new Promise(r=>setTimeout(r,1500));dialog.showMessageBoxSync=show;return {asked,alive:!w.isDestroyed()}});
 await shot(page,'C6-after-close');
 record('C6',close.alive&&close.asked===1?'통과(모의 응답)':'실패','미저장 상태에서 창 닫기: 확인 대화상자 '+close.asked+'회, "계속 편집" 선택 후 창 유지 '+close.alive);
 await fr.waitForFunction(()=>!ST.dirty&&!ST.saving&&APP.generation===APP.localGeneration,null,{timeout:20000});
 // E5: manual search with composed Korean
 await page.locator('.sidebar-manual').first().click();await page.locator('#manual-search').waitFor();
 await page.locator('#manual-search').click();await compose(cdp,'조건부 서식');await page.waitForTimeout(500);
 const found=await page.locator('#manual-list a[href="#manual/pm-excel"]').count();const val=await page.locator('#manual-search').inputValue();
 await shot(page,'E5-manual-search');
 record('E5',found>0&&val==='조건부 서식'?'통과(모의 조합)':'실패','검색어 "'+val+'", 결과 링크 '+found+'건. 문서 제목 입력은 C1에서 확인');
 require('fs').writeFileSync(require('path').join(__dirname,'out','phase2-doc.json'),JSON.stringify(await (async()=>{await page.locator('#sidebar a[href$="#markdown"]').first().click();await page.waitForTimeout(800);return doc()})()));
 console.log('errors',errors);
 await app.close();
})().catch(e=>{console.error(e);process.exit(1)});
