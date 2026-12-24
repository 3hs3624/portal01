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
  [/Account disabled/,'중지된 계정입니다.'],
  [/already approved this request/,'이미 승인한 요청입니다. 다른 CAB 승인자의 결정을 기다립니다.'],
  [/scheduled change is pending/,'이 앱에 적용 예약된 변경이 있습니다. 예약 시각에 적용된 뒤 또는 예약을 취소한 뒤 다시 요청하세요.'],
  [/Emergency permission required/,'긴급 변경 요청 권한(meta.emergency)이 없습니다.'],
  [/Emergency changes apply immediately/,'긴급 변경은 승인 즉시 적용되므로 적용 예정 시각을 지정할 수 없습니다.'],
  [/Invalid schedule time/,'적용 예정 시각은 지금부터 5분 뒤 ~ 180일 이내로 지정하세요.'],
  [/Requester cannot review own/,'본인이 요청한 긴급 변경은 사후 검토할 수 없습니다. 다른 승인자가 검토해야 합니다.'],
  [/Post-implementation review not required/,'사후 검토가 필요한 긴급 변경이 아니거나 이미 검토되었습니다.'],
  [/Review note required/,'검토 의견(사유)을 입력하세요.'],
  [/Only a scheduled change/,'적용 예약된 변경만 예약 취소할 수 있습니다.'],
  [/Policy permission required/,'메타데이터 승인 정책 관리 권한(meta.policy)이 없습니다.'],
  [/Not enough approvers/,'요청자를 제외한 승인자 수보다 많은 승인 수는 지정할 수 없습니다. 시스템관리에서 승인 권한자를 먼저 늘리세요.'],
  [/A bundle request is open/,'승인을 기다리는 설정 묶음 요청이 이미 있습니다. 그 요청이 결정된 뒤 다시 요청하세요.'],
  [/settings changed after the bundle/,'요청 이후 이 포털의 설정이 바뀌었습니다. 요청을 반려하거나 철회하고 다시 비교해 요청하세요.'],
  [/bundle changes nothing/,'이 포털의 설정과 같아 바꿀 내용이 없습니다. 묶음에 없는 역할은 지우지 않습니다.'],
  [/Unknown permission in bundle/,'이 포털에 없는 권한이 묶음에 있습니다. 두 포털의 프로그램과 서버 SQL 버전을 맞추세요.'],
  [/Cannot grant permissions beyond/,'내가 갖지 않은 권한이 든 역할은 승인할 수 없습니다. 그 권한을 가진 승인자에게 요청하세요.'],
  [/Role read permission required/,'역할이 든 묶음을 요청하려면 역할 조회 권한(system.roles.read)이 필요합니다.'],
  [/Role manage permission required/,'역할이 든 묶음을 승인하려면 역할 조회·관리 권한(system.roles.read, system.roles.manage)이 필요합니다.'],
  [/Invalid approval count/,'필요 승인 수는 1~5 사이로 지정하세요.']
 ];
 function translate(error){
  const raw=error?.message||'';const hit=MESSAGES.find(([re])=>re.test(raw));
  const e=Error(hit?hit[1]:error?.code==='PGRST202'?'조직 승인 절차가 서버에 설치되지 않았습니다(portal-metadata-governance.sql).':error?.code==='22023'?'요청 형식을 확인해 주세요: '+raw:raw||'메타데이터 요청에 실패했습니다.');
  e.code=error?.code;return e;
 }
 function create(client,authenticated){
  async function call(rpc,action,args){
   if(!authenticated())throw Error('로그인을 다시 확인해 주세요.');
   const {data:user,error:authError}=await client.auth.getUser();const uid=user?.user?.id;if(authError||!uid)throw Error('로그인을 다시 확인해 주세요.');
   const {data,error}=await client.rpc(rpc,{p_action:action,p_args:args});
   if(error)throw translate(error);
   const after=await client.auth.getUser();if(!authenticated()||after.data?.user?.id!==uid)throw Error('로그인 계정이 바뀌었습니다. 다시 열어 주세요.');
   return data;
  }
  // bundle: portal-config-bundle.sql, moving settings between installations.
  const request=(action,args={})=>call('portal_metadata',action,args),bundle=(action,args={})=>call('portal_config_bundle',action,args);
  return Object.freeze({request,bundle});
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={create,translate,ORG_KEY};else root.PortalMetadataCloud={create};
})(typeof globalThis!=='undefined'?globalThis:this);
