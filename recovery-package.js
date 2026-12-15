/* Portal recovery package: a workspace file kept outside the browser profile, checked before any restore. */
'use strict';
(root=>{
 // The file limit leaves 1MiB for the envelope above the 100MiB workspace limit so every supported workspace round-trips.
 const FORMAT='portal-recovery-package',VERSION=1,MAX_BYTES=101*1024*1024,encoder=new TextEncoder();
 function fail(code,message){const e=Error(message);e.code=code;e.recovery=true;return e;}
 function subtle(){const c=root.crypto&&root.crypto.subtle;if(!c)throw fail('crypto','이 환경에서는 복구본 무결성 검사를 실행할 수 없습니다. HTTPS 주소의 포털에서 다시 시도해 주세요.');return c;}
 async function sha256(text){const bytes=new Uint8Array(await subtle().digest('SHA-256',encoder.encode(text)));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
 // The account is stored only as a one-way tag so a file never carries the raw user id.
 async function accountTag(userId){return userId?sha256('portal-recovery-account:v1:'+userId):null;}
 const signed=p=>JSON.stringify([p.version,p.app,p.workspaceFormat,p.account,p.createdAt,p.workspace]);
 function isPackage(x){return !!x&&typeof x==='object'&&x.format===FORMAT;}
 async function build(workspace,{app,workspaceFormat,userId,summary=null,createdAt}={}){
  if(!app||!workspaceFormat||!workspace||typeof workspace!=='object')throw fail('input','복구본에 넣을 작업공간이 없습니다.');
  const p={format:FORMAT,version:VERSION,app,workspaceFormat,createdAt:createdAt||new Date().toISOString(),account:await accountTag(userId),summary,payloadBytes:0,checksum:'',workspace:JSON.parse(JSON.stringify(workspace))};
  p.payloadBytes=encoder.encode(JSON.stringify(p.workspace)).length;p.checksum='sha256:'+await sha256(signed(p));return p;
 }
 // Compact text, refused when it could not be verified again, so a reported file is always restorable.
 function serialize(p,maxBytes=MAX_BYTES){const text=JSON.stringify(p);if(encoder.encode(text).length>maxBytes)throw fail('size','복구본 파일이 허용 크기('+Math.round(maxBytes/1024/1024)+'MB)를 넘어 만들지 않았습니다. 큰 문서를 나누거나 정리한 뒤 다시 시도해 주세요.');return text;}
 // Every rejection happens before the caller touches the current work.
 async function verify(input,{app,workspaceFormat,userId,validate,maxBytes=MAX_BYTES}={}){
  const size=typeof input==='string'?encoder.encode(input).length:Number(input&&input.size);
  if(!Number.isFinite(size))throw fail('corrupt','복구본 파일을 읽을 수 없습니다.');
  if(size>maxBytes)throw fail('size','복구본 파일이 허용 크기('+Math.round(maxBytes/1024/1024)+'MB)를 넘습니다. 현재 작업은 바꾸지 않았습니다.');
  let p;try{p=JSON.parse(typeof input==='string'?input:await input.text());}catch{throw fail('corrupt','복구본 파일이 손상되었거나 JSON 형식이 아닙니다. 현재 작업은 바꾸지 않았습니다.');}
  if(!isPackage(p))throw fail('format','Portal 복구본 파일이 아닙니다. 복구본 파일 만들기로 만든 파일을 선택해 주세요. 현재 작업은 바꾸지 않았습니다.');
  if(!Number.isInteger(p.version)||p.version<1)throw fail('corrupt','복구본 버전 정보가 손상되었습니다. 현재 작업은 바꾸지 않았습니다.');
  if(p.version>VERSION)throw fail('version','더 새로운 버전(v'+p.version+')의 복구본입니다. 앱을 새로고침해 최신 버전으로 연 뒤 다시 시도해 주세요. 현재 작업은 바꾸지 않았습니다.');
  if(p.app!==app||p.workspaceFormat!==workspaceFormat)throw fail('app','다른 앱('+String(p.app||'알 수 없음')+')의 복구본입니다. 현재 작업은 바꾸지 않았습니다.');
  if(!p.workspace||typeof p.workspace!=='object'||typeof p.checksum!=='string'||typeof p.createdAt!=='string')throw fail('corrupt','복구본 내용이 비어 있거나 손상되었습니다. 현재 작업은 바꾸지 않았습니다.');
  if('sha256:'+await sha256(signed(p))!==p.checksum)throw fail('checksum','복구본이 만든 뒤 바뀌었거나 일부가 손상되었습니다(무결성 불일치). 현재 작업은 바꾸지 않았습니다.');
  const current=await accountTag(userId);
  if(p.account&&p.account!==current)throw fail('account','다른 계정에서 만든 복구본입니다. 복구본을 만든 계정으로 로그인한 뒤 복원해 주세요. 현재 작업은 바꾸지 않았습니다.');
  if(validate){try{validate(p.workspace);}catch(e){throw fail('invalid','복구본의 작업공간 형식이 올바르지 않습니다: '+(e.message||e));}}
  return {workspace:p.workspace,createdAt:p.createdAt,summary:p.summary||null,account:p.account?'matched':'none',payloadBytes:p.payloadBytes,version:p.version};
 }
 // External automatic backup policy (opt-in, runs only while the app is open). Pure helpers so the schedule and pruning are testable.
 const DAY=86400000,AUTO={intervals:{daily:DAY,weekly:7*DAY},keeps:[3,7,14,30],defaults:{enabled:false,interval:'daily',keep:7}};
 function autoSettings(x){const s={...AUTO.defaults,...(x&&typeof x==='object'?x:{})};return {enabled:s.enabled===true,interval:Object.hasOwn(AUTO.intervals,s.interval)?s.interval:AUTO.defaults.interval,keep:AUTO.keeps.includes(Number(s.keep))?Number(s.keep):AUTO.defaults.keep};}
 // Due when enabled and no verified automatic file exists within the interval; a failure does not postpone the next attempt.
 function autoDue(settings,last,now=Date.now()){const s=autoSettings(settings);if(!s.enabled)return false;const at=Date.parse(last&&last.ok&&last.at||'');return !Number.isFinite(at)||now-at>=AUTO.intervals[s.interval];}
 function autoNext(settings,last){const s=autoSettings(settings),at=Date.parse(last&&last.ok&&last.at||'');return s.enabled&&Number.isFinite(at)?new Date(at+AUTO.intervals[s.interval]).toISOString():null;}
 // The account namespace (first 12 hex of the one-way tag, or 'local') keeps two accounts sharing one folder from pruning each other's files.
 const autoPrefix=(app,tag)=>'portal-'+String(app).replace(/[^a-z0-9-]/gi,'')+'-'+(/^[0-9a-f]{12,}$/.test(tag||'')?tag.slice(0,12):'local')+'-auto-recovery-';
 function autoFileName(app,date=new Date(),tag=null){return autoPrefix(app,tag)+date.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z').replace('T','-')+'.json';}
 // Only files this policy created are ever pruned; anything else in the folder is left alone.
 function autoPrune(names,app,keep,tag=null){const prefix=autoPrefix(app,tag),own=names.filter(n=>n.startsWith(prefix)&&/^\d{8}-\d{6}Z\.json$/.test(n.slice(prefix.length))).sort().reverse();return own.slice(Math.max(1,autoSettings({keep}).keep));}
 const api={FORMAT,VERSION,MAX_BYTES,build,serialize,verify,isPackage,accountTag,sha256,AUTO,autoSettings,autoDue,autoNext,autoFileName,autoPrune};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.PortalRecoveryPackage=api;
})(typeof window!=='undefined'?window:globalThis);
