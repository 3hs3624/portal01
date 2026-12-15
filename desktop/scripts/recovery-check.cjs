'use strict';
// E02 desktop recovery check (test only): builds recovery files from fixture workspaces, then launches Electron twice
// with one brand-new userData profile: "restore" through the storage dialog, then "reopen" to confirm it survives a restart.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const electron=require('electron');
const root=path.resolve(__dirname,'..'),web=path.join(root,'staged-web');
if(!fs.existsSync(path.join(web,'recovery-package.js'))){console.error('Run npm run stage first');process.exit(2);}
const RP=require(path.join(web,'recovery-package.js'));
const USER='desktop-recovery-fixture-user';
const views={
 markdown:w=>({documents:w.documents.map(d=>[d.id,d.title,d.content,d.folderId||'',d.createdAt,d.updatedAt]).sort(),folders:(w.folders||[]).map(f=>[f.id,f.name,f.parentId||'']).sort()}),
 insight:w=>({dashboards:w.dashboards.map(d=>[d.id,d.name,d.dataSource.id,JSON.stringify(d.board)]).sort(),sources:[...w.sources,...w.detached].map(s=>[s.id,s.name,JSON.stringify(s.sheets)]).sort()})
};
const formats={markdown:'md-editor-workspace',insight:'insight-bi-workspace'};
(async()=>{
 const fixtures=JSON.parse(fs.readFileSync(path.resolve(root,'..','tests','fixtures','recovery_workspaces.json'),'utf8')),packages={};
 for(const app of Object.keys(views)){const pkg=await RP.build(fixtures[app],{app,workspaceFormat:formats[app],userId:USER});packages[app]={text:RP.serialize(pkg),expected:JSON.parse(JSON.stringify(views[app](fixtures[app])))};}
 const packagesFile=path.join(root,'recovery-packages.json');fs.writeFileSync(packagesFile,JSON.stringify(packages));
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'portal01-recovery-profile-'));
 try{
  for(const phase of ['restore','reopen']){
   const args=[...(process.env.PORTAL01_NO_SANDBOX==='1'?['--no-sandbox']:[]),path.join(__dirname,'recovery-smoke.cjs')];
   const r=spawnSync(electron,args,{cwd:root,stdio:'inherit',env:{...process.env,PORTAL01_RECOVERY_PROFILE:profile,PORTAL01_RECOVERY_PHASE:phase,PORTAL01_RECOVERY_PACKAGES:packagesFile},timeout:120000});
   if(r.status!==0){console.error('Desktop recovery '+phase+' failed ('+(r.status??r.signal)+')');process.exit(1);}
  }
  console.log('PASS desktop new-profile recovery: restore and restart keep fixture IDs, documents, dashboards and data links');
 }finally{fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
