// E01-2 evidence harness: drives the real Electron preview through Playwright's Electron support.
const {_electron}=require('playwright');const path=require('path');const fs=require('fs');
const OUT=path.join(__dirname,'out');fs.mkdirSync(OUT,{recursive:true});
const file=path.join(OUT,'results.json');
const results=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
function record(id,result,note,extra={}){results[id]={result,note,...extra,at:new Date().toISOString()};fs.writeFileSync(file,JSON.stringify(results,null,1));console.log(id,result,'-',note);}
async function launch(){
 const app=await _electron.launch({executablePath:path.resolve(__dirname,'../node_modules/electron/dist/electron'),args:['--no-sandbox',path.join(__dirname,'mock-main.cjs')],env:{...process.env,NODE_OPTIONS:''}});
 const page=await app.firstWindow();await page.waitForLoadState();
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text())});
 return {app,page,errors};
}
const shot=(page,name)=>page.screenshot({path:path.join(OUT,name+'.png')});
module.exports={launch,record,shot,OUT,results};
