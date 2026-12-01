export const endpoint='https://asia-south1-clinic-app-cccc0.cloudfunctions.net/patientAssist';
export async function patientRequest(action,body={},headers={}){
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({action,...body}),signal:AbortSignal.timeout(action==='submit'?480000:45000)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(result.error||'Unable to connect. Please retry.'),{code:result.code});
  return result;
}
