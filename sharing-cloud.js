/* Authenticated item sharing. No tokens or privileged keys leave the portal client. */
(function(root){
 'use strict';
 // Version history is a separate RPC, so sharing keeps working on servers that do not have it yet.
 const versions={versions:'list',version:'get',restore:'restore'};
 function create(client,authenticated){
  return {async request(action,args={}){
   if(!authenticated())throw Error('로그인을 다시 확인해 주세요.');
   const {data:user,error:authError}=await client.auth.getUser();const uid=user?.user?.id;if(authError||!uid)throw Error('로그인을 다시 확인해 주세요.');
   const history=Object.hasOwn(versions,action);const {data,error}=await client.rpc(history?'portal_item_versions':'portal_item_share',{p_action:history?versions[action]:action,p_args:args});
   if(error){const e=Error(error.message?.includes('Recipient cannot access')?'선택한 사용자의 앱 이용·편집 권한을 확인해 주세요. 조회 권한으로 공유할 수 있습니다.':history&&error.code==='PGRST202'?'이전 버전 기능의 서버 설정이 아직 적용되지 않았습니다. 관리자에게 portal-item-versions.sql 적용을 요청해 주세요.':history&&error.code==='PT409'?'다른 사용자가 방금 저장해 복원하지 않았습니다. 최신 목록을 확인한 뒤 다시 선택해 주세요.':history&&error.message?.includes('Version not found')?'이 버전은 새 저장으로 정리되어 더 이상 없습니다. 목록을 다시 확인해 주세요.':error.code==='PT409'?'다른 사용자가 먼저 수정했습니다. 변경 내용을 보관하고 최신 공유 항목을 다시 열어 주세요.':error.code==='42501'?'공유 권한이 없거나 변경되었습니다. 소유자에게 확인해 주세요.':error.code==='PGRST202'?'공유 저장소 설정이 필요합니다.':error.code==='22023'?'공유할 항목의 형식·용량을 확인해 주세요.':error.message||'공유 요청에 실패했습니다.');e.code=error.code;throw e;}
   const after=await client.auth.getUser();if(!authenticated()||after.data?.user?.id!==uid)throw Error('로그인 계정이 바뀌었습니다. 다시 열어 주세요.');return data;
  }};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={create};else root.PortalSharingCloud={create};
})(typeof globalThis!=='undefined'?globalThis:this);
