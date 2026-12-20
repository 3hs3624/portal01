// Phase 4: PM project after restart (D1/E8), then logout (B6 part 1).
const {launch,record,shot}=require('./lib.cjs');
(async()=>{
 const {app,page}=await launch();
 await page.waitForFunction(()=>window.__portalAuthenticated===true,null,{timeout:20000});await page.waitForTimeout(1500);
 await page.locator('#sidebar a[href$="#projects"]').first().click();
 const f=page.frameLocator('#frames iframe[src*="projects"]');await f.locator('#btn-new').waitFor({timeout:20000});await page.waitForTimeout(1500);
 const names=await f.locator('[data-open].nm').allTextContents();await shot(page,'D1-after-restart');
 const fr=page.frames().find(x=>x.url().includes('/apps/projects/'));console.log('project ids',await fr.evaluate(()=>typeof projects!=='undefined'?projects.map(p=>({id:p.id,name:p.name,createdAt:p.createdAt})):'n/a').catch(e=>String(e)));
 record('D1',names.filter(n=>n==='[E01-2] 한글 프로젝트').length===1?'통과':'실패','재실행 후 목록 '+JSON.stringify(names));
 record('E8',names.includes('[E01-2] 한글 프로젝트')?'통과(모의 조합)':'실패','한글 프로젝트명 재실행 후 유지 '+names.includes('[E01-2] 한글 프로젝트'));
 await page.locator('#logout').click();await page.locator('#login-panel').waitFor({state:'visible',timeout:15000});
 await Promise.race([app.close(),new Promise(r=>setTimeout(r,8000))]);
 const second=await launch();await second.page.waitForTimeout(4000);
 const login=await second.page.locator('#login-panel').isVisible();const auth=await second.page.evaluate(()=>window.__portalAuthenticated===true);
 await shot(second.page,'B6-after-logout-restart');
 record('B6',login&&!auth?'통과(모의 서버)':'실패','로그아웃 후 재실행: 로그인 화면 '+login+', 인증 상태 '+auth);
 await Promise.race([second.app.close(),new Promise(r=>setTimeout(r,8000))]);process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
