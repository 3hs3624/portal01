// Web (Chromium) side of the same simulated-IME steps, for desktop parity. Serves the repository at /portal01/.
const {chromium}=require('playwright');const http=require('http');const fs=require('fs');const path=require('path');
const {compose}=require('./ime.cjs');const ROOT=path.resolve(__dirname,'../..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((q,s)=>{const u=decodeURIComponent(new URL(q.url,'http://x').pathname);if(u==='/portal01/ime-host'){s.writeHead(200,{'content-type':'text/html; charset=utf-8'});return s.end('<meta charset=utf-8><script>window.__portalAuthenticated=true;window.PortalUserId="e01-2-web";</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')}
 let p=path.join(ROOT,u.replace(/^\/portal01\//,''));if(!p.startsWith(ROOT))return s.end();if(fs.existsSync(p)&&fs.statSync(p).isDirectory())p=path.join(p,'index.html');
 if(!fs.existsSync(p)){s.writeHead(404);return s.end()}s.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(s)});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:933}});
 await page.goto(base+'/portal01/ime-host');const f=page.frameLocator('iframe');await f.locator('.block-editor-content').waitFor();
 const fr=page.frames()[1];await fr.waitForFunction(()=>!APP.loading&&ST.ready);
 const cdp=await page.context().newCDPSession(page);const doc=()=>fr.evaluate(()=>currentDoc().content);
 await f.locator('#newDoc').click();await page.waitForTimeout(500);
 await f.locator('.block-editor-content').click();await page.keyboard.press('Control+End');
 await compose(cdp,'한글 입력 테스트입니다');
 await compose(cdp,' 줄바꿈',{commit:false});await page.keyboard.press('Enter');await compose(cdp,'다음 줄');await page.waitForTimeout(200);
 const e2=await doc();
 await compose(cdp,' 되돌리기');const before=await doc();await page.keyboard.press('Control+z');await page.waitForTimeout(300);const after=await doc();
 console.log(JSON.stringify({browser:browser.version(),E2:e2,E3:{before:before.slice(-12),after:after.slice(-12)}}));
 await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
