// Web control for D7: same blob + a.download pattern on an http origin in Chromium.
const {chromium}=require('playwright');const http=require('http');
const NAME=process.argv[2];(async()=>{const s=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end('<meta charset=utf-8><iframe src="/frame"></iframe>')});await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const b=await chromium.launch();const p=await b.newPage({acceptDownloads:true});await p.goto('http://127.0.0.1:'+s.address().port+'/');
 const [d]=await Promise.all([p.waitForEvent('download'),p.evaluate((process_name)=>{const u=URL.createObjectURL(new Blob(['x'],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=u;a.download=process_name;document.body.append(a);a.click()},NAME)]);
 console.log(JSON.stringify({browser:b.version(),suggested:d.suggestedFilename()}));await b.close();s.close()})();
