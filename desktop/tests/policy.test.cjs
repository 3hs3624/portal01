const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {appURL,assetPath}=require('../src/policy.cjs');
test('origin allowlist rejects remote, credentials and foreign hosts',()=>{
 assert.equal(appURL('portal01://workspace/portal01/'),true);
 for(const url of ['https://workspace/','file:///tmp/a','portal01://other/portal01/','portal01://user@workspace/portal01/'])assert.equal(appURL(url),false);
});
test('asset resolver serves nested routes and rejects escapes and symlinks',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'portal-assets-'));
 try{
  await fs.mkdir(path.join(root,'web/apps/markdown'),{recursive:true});
  await fs.writeFile(path.join(root,'web/apps/markdown/index.html'),'ok');
  await fs.writeFile(path.join(root,'secret'),'private');
  await fs.symlink(path.join(root,'secret'),path.join(root,'web/leak'));
  const web=await fs.realpath(path.join(root,'web'));
  assert.equal(await assetPath(web,'portal01://workspace/portal01/apps/markdown/?v=1'),path.join(web,'apps/markdown/index.html'));
  for(const u of ['portal01://workspace/portal01/%2e%2e%2fsecret','portal01://workspace/portal01/leak','portal01://workspace/other','portal01://workspace/portal01/%5csecret','portal01://workspace/portal01/%00'])await assert.rejects(assetPath(web,u));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('window policy allows only app-filled windows, the Insight detail page and http(s) links outside the app',()=>{
 const {windowOpenDecision}=require('../src/policy.cjs');
 assert.equal(windowOpenDecision({url:'about:blank',frameName:''}),'blank');
 assert.equal(windowOpenDecision({url:'about:blank',frameName:'_blank'}),'blank');
 assert.equal(windowOpenDecision({url:'',frameName:'wbs_PRJ20261220104800abc'}),'blank');
 for(const frameName of ['evil','wbs_','wbs_../x','wbs_'+'x'.repeat(81)])assert.equal(windowOpenDecision({url:'about:blank',frameName}),'deny');
 assert.equal(windowOpenDecision({url:'portal01://workspace/portal01/apps/insight/data-detail.html',frameName:''}),'detail');
 assert.equal(windowOpenDecision({url:'portal01://workspace/portal01/apps/markdown/',frameName:''}),'deny');
 assert.equal(windowOpenDecision({url:'https://example.com/a',frameName:''}),'external');
 assert.equal(windowOpenDecision({url:'http://example.com/a',frameName:''}),'external');
 for(const url of ['https://user:pw@example.com/','file:///etc/hosts','mailto:a@example.com','javascript:alert(1)','about:srcdoc','portal01://other/portal01/'])assert.equal(windowOpenDecision({url,frameName:''}),'deny');
 assert.equal(windowOpenDecision(),'blank');
});
test('permission policy allows only folder and clipboard write for the app origin',()=>{
 const {permissionAllowed}=require('../src/policy.cjs');
 assert.equal(permissionAllowed('fileSystem','portal01://workspace/portal01/apps/markdown/'),true);
 assert.equal(permissionAllowed('fileSystem','portal01://workspace'),true);
 assert.equal(permissionAllowed('clipboard-sanitized-write','portal01://workspace/portal01/'),true);
 for(const p of ['media','geolocation','notifications','clipboard-read','openExternal','display-capture','unknown'])assert.equal(permissionAllowed(p,'portal01://workspace/portal01/'),false);
 for(const origin of ['https://example.com','file:///','',undefined,'portal01://other'])assert.equal(permissionAllowed('fileSystem',origin),false);
});
