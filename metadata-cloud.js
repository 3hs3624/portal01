/* Organization metadata package change control (metadata engine M6). Calls the portal_metadata RPC with the signed-in
   session; no tokens or privileged keys leave the portal host. Apps reach it as parent.PortalMetadataAPI. */
(function(root){
 'use strict';
 const ORG_KEY='portal-metadata-org-v1';
 const MESSAGES=[
  [/Requester cannot approve/,'본인이 요청한 변경은 승인·반려할 수 없습니다. 다른 승인자에게 요청하세요.'],
  [/already in review/,'이 앱에 검토 중인 변경 요청이 이미 있습니다. 그 요청이 결정된 뒤 다시 요청하세요.'],
  [/changed after the request/,'요청 이후 다른 변경이 먼저 적용되었습니다. 요청을 반려하고 현재 패키지 기준으로 다시 요청하세요.'],
  [/no longer in review/,'이미 결정된 요청입니다. 목록을 새로 고칩니다.'],
  [/Only the requester/,'요청자만 철회할 수 있습니다.'],
  [/Rejection note required/,'반려 사유를 입력하세요.'],
  [/Reason required/,'변경 사유를 입력하세요.'],
  [/already applied/,'이미 적용된 패키지입니다.'],
  [/Already using the default/,'이미 기본 정의를 쓰고 있습니다.'],
  [/Unsupported package version/,'이 Portal이 해석하는 주 버전(1.x.x) 패키지만 요청할 수 있습니다.'],
  [/Executable content/,'정의에 실행 코드처럼 보이는 값이 있습니다.'],
  [/Approval permission required/,'메타데이터 승인 권한(meta.approve)이 없습니다.'],
  [/Request permission required/,'메타데이터 변경 요청 권한(meta.request)이 없습니다.'],
  [/Metadata permission required/,'메타데이터 변경 요청·승인 권한이 없습니다. 시스템관리에서 역할을 확인하세요.'],
  [/Account disabled/,'중지된 계정입니다.']
 ];
 function translate(error){
  const raw=error?.message||'';const hit=MESSAGES.find(([re])=>re.test(raw));
  const e=Error(hit?hit[1]:error?.code==='PGRST202'?'조직 승인 절차가 서버에 설치되지 않았습니다(portal-metadata-governance.sql).':error?.code==='22023'?'요청 형식을 확인해 주세요: '+raw:raw||'메타데이터 요청에 실패했습니다.');
  e.code=error?.code;return e;
 }
 function create(client,authenticated){
  async function request(action,args={}){
   if(!authenticated())throw Error('로그인을 다시 확인해 주세요.');
   const {data:user,error:authError}=await client.auth.getUser();const uid=user?.user?.id;if(authError||!uid)throw Error('로그인을 다시 확인해 주세요.');
   const {data,error}=await client.rpc('portal_metadata',{p_action:action,p_args:args});
   if(error)throw translate(error);
   const after=await client.auth.getUser();if(!authenticated()||after.data?.user?.id!==uid)throw Error('로그인 계정이 바뀌었습니다. 다시 열어 주세요.');
   return data;
  }
  return Object.freeze({request});
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={create,translate,ORG_KEY};else root.PortalMetadataCloud={create};
})(typeof globalThis!=='undefined'?globalThis:this);
