// This module is the only clinic write path for the standalone page.
// Every commit creates one absent document; there is no update/delete fallback.
export const PROJECT = 'clinic-app-cccc0';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const API = `https://firestore.googleapis.com/v1/${ROOT}`;
const plain = value => String(value ?? '').trim();
export const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function freezePatient(p) {
  if (!p?.id || !plain(p.patientId) || !plain(p.name) || p.id.includes('/')) throw Error('This patient needs a saved name and ID before starting.');
  return Object.freeze(Object.fromEntries(['id','patientId','name','age','sex','mobile','date'].map(k=>[k,plain(p[k])])));
}
export function makeClinicRecord(session, patient, note) {
  if (!/^doctor-assist-[a-zA-Z0-9-]+$/.test(session.id) || !session.uid) throw Error('Invalid conversation identity.');
  const p=freezePatient(patient), body=plain(note?.transcription);
  if (!body || body.length>150000) throw Error('The generated note is empty or too long.');
  const time=new Date(session.startedAt).toISOString();
  const text='Patient-reported history collected by Doctor Assist; awaiting clinician review.\n\n'+body;
  const html=text.split('\n\n').map(block=>`<p>${escapeHtml(block).replace(/\n/g,'<br>')}</p>`).join('');
  return Object.freeze({id:`assistant_${session.id}`,patientAppointmentId:p.id,patientId:p.patientId,patientKey:p.patientId,name:p.name,mobile:p.mobile,
    date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time)),
    createdAt:time,updatedAt:time,source:'assistant',recordKind:'assistant',assistantSessionId:session.id,createdBy:session.uid,reviewStatus:'unreviewed',note:text,noteHtml:html,docs:{visit:html}});
}
export function encodeValue(value) {
  if(typeof value==='string')return {stringValue:value};
  if(typeof value==='boolean')return {booleanValue:value};
  if(value&&typeof value==='object'&&!Array.isArray(value))return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encodeValue(v)]))}};
  throw Error('Unsupported record field.');
}
export function decodeFields(fields={}) {
  return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,'mapValue'in v?decodeFields(v.mapValue.fields):v.stringValue??v.booleanValue??v.integerValue??v.doubleValue??null]));
}
const canonical = value => JSON.stringify(value && typeof value==='object' ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,JSON.parse(canonical(value[k]))])) : value);
export function sameRecord(a,b){return canonical(a)===canonical(b);}
export async function appendClinicRecord({record,patient,getUser,fetcher=fetch}) {
  const p=freezePatient(patient);
  if(record.id!==`assistant_${record.assistantSessionId}` || !/^assistant_doctor-assist-[a-zA-Z0-9-]+$/.test(record.id) || record.patientId!==p.patientId || record.patientAppointmentId!==p.id || record.source!=='assistant' || record.recordKind!=='assistant')throw Error('Record identity mismatch. Nothing was saved.');
  function user(){const u=getUser();if(!u||u.uid!==record.createdBy)throw Error('Sign in to the original clinic account before retrying.');return u;}
  const token=await user().getIdToken();user();
  const headers={'Content-Type':'application/json',Authorization:`Bearer ${token}`};
  async function request(suffix,body){
    const response=await fetcher(API+suffix,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    const result=await response.json();
    if(!response.ok){const error=Error(`Clinic save was not confirmed (${response.status}). Retry save; existing entries will not be overwritten.`);error.status=response.status;throw error;}
    return result;
  }
    const patientPath=`${ROOT}/patients/${p.id}`,recordPath=`${ROOT}/medicalRecords/${record.id}`;
    // Browser-authenticated optimistic transaction: verify the read version
    // atomically with the create, without a server-only BeginTransaction call.
    const rows=await request(':batchGet',{documents:[patientPath,recordPath]});
    const existing=rows.find(row=>row.found?.name===recordPath)?.found;
    if(existing){
      user();
      if(sameRecord(decodeFields(existing.fields),record))return record.id;
      throw Error('An entry already exists with this ID. Nothing was changed. Contact clinic staff.');
    }
    const live=rows.find(row=>row.found?.name===patientPath)?.found;
    if(!live)throw Error('The selected patient no longer exists. Nothing was saved.');
    const current=freezePatient({...decodeFields(live.fields),id:p.id});
    if(!sameRecord(current,p))throw Error('The patient details changed during this conversation. Nothing was saved; ask clinic staff to review.');
    if(!live.updateTime)throw Error('Could not verify the patient version. Nothing was saved; please retry.');
    user();
    await request(':commit',{writes:[
      {verify:patientPath,currentDocument:{updateTime:live.updateTime}},
      {update:{name:recordPath,fields:encodeValue(record).mapValue.fields},currentDocument:{exists:false}}
    ]});
    return record.id;
}
