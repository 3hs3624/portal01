const email=(process.argv[2]||'').trim().toLowerCase(),key=process.env.SERVICE_ROLE_KEY;
if(!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)){console.error('실패: 이메일 형식을 확인하세요.');process.exit(1);}
const r=await fetch(process.env.API_URL+'/auth/v1/admin/users',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({email,email_confirm:true})});
if(!r.ok){const e=await r.json().catch(()=>({}));console.error('실패('+r.status+'): '+(e.error_code==='email_exists'?'이미 있는 계정입니다.':e.msg||'로그인 서버 상태를 확인하세요.'));process.exit(1);}
console.log('계정을 만들었습니다: '+email);
