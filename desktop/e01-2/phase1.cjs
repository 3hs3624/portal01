// Phase 1: A(설치·실행) and B1~B3(로그인) on a fresh profile.
const fs=require('fs');const {launch,record,shot}=require('./lib.cjs');
(async()=>{
 const {app,page,errors}=await launch();
 await page.locator('#login-panel').waitFor({state:'visible'});
 const info=await app.evaluate(({BrowserWindow,app})=>{const w=BrowserWindow.getAllWindows()[0];return {size:w.getSize(),title:w.getTitle(),userData:app.getPath('userData')}});
 await shot(page,'A1-login');
 record('A1',info.size[0]===1440&&info.size[1]===960?'통과':'실패','창 '+info.size.join('×')+', 로그인 화면 표시');
 const min=await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setSize(500,400);const s=w.getSize();w.setSize(1440,960);return s});
 record('A2',min[0]>=900&&min[1]>=600?'통과':'실패','500×400 요청 → 실제 '+min.join('×'));
 record('A3',fs.existsSync(info.userData)&&info.userData.endsWith('Portal01-Preview')?'통과':'실패','프로필 폴더 '+info.userData.replace(process.env.HOME,'~'));
 // A5: external top-level navigation and external window.open must stay blocked
 const ext=await page.evaluate(async()=>{const w=window.open('https://example.com/','_blank');location.href='https://example.com/';await new Promise(r=>setTimeout(r,1500));return {popup:w===null}});
 await page.waitForTimeout(500);
 record('A5',ext.popup&&page.url().startsWith('portal01://')?'통과':'실패','외부 주소 이동 후 URL '+page.url()+', 외부 새 창 '+(ext.popup?'거부':'열림'));
 await page.reload();await page.locator('#login-panel').waitFor({state:'visible'});
 // B1: OTP request (test double, no email is sent)
 await page.fill('#email','e01-2@example.test');await page.click('#login');
 await page.locator('#code-form').waitFor({state:'visible'});
 record('B1','통과(모의 서버)',await page.textContent('#login-message'));
 // B3: wrong code
 await page.fill('#otp','000000');await page.click('#verify-code');
 await page.waitForFunction(()=>document.querySelector('#login-message').textContent.includes('유효하지'));
 await shot(page,'B3-wrong-code');
 record('B3',(await page.locator('#login-panel').isVisible())?'통과(모의 서버)':'실패',await page.textContent('#login-message'));
 // B2: correct code
 await page.fill('#otp','123456');await page.click('#verify-code');
 await page.waitForFunction(()=>window.__portalAuthenticated===true,null,{timeout:20000});
 await page.waitForTimeout(1500);await shot(page,'B2-home');
 record('B2','통과(모의 서버)','워크스페이스 홈 표시, 페이지 오류 '+errors.length+'건',{errors:errors.slice()});
 await app.close();
})().catch(e=>{console.error(e);process.exit(1)});
