import {randomBytes,createHash} from 'node:crypto';

export const LINK_LIFETIME=30*24*60*60*1000;
export const digest=value=>createHash('sha256').update(value).digest('hex');
export function fail(message,status=400,code='invalid-request'){throw Object.assign(Error(message),{status,code});}
export function recordingMime(value){
  const mime=typeof value==='string'?value.split(';')[0].trim().toLowerCase():'';
  if(!['audio/webm','audio/mp4','audio/ogg'].includes(mime))fail('Unsupported recording format.');
  return mime;
}
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(value);
const clientId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
const text=value=>String(value??'').trim();
function identity(snapshot){
  const p=snapshot.data();
  if(!snapshot.exists||!text(p?.patientId)||!text(p?.name))fail('Patient details could not be verified. Ask clinic staff.',409);
  return {id:snapshot.id,...Object.fromEntries(['patientId','name','age','sex','mobile'].map(k=>[k,text(p[k])]))};
}
export function linkRef(db,token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))fail('This link is invalid. Ask clinic staff for a new link.',403);
  return db.doc('patientAssistLinks/'+digest(token));
}
function check(snapshot,now){
  if(!snapshot.exists)fail('This link is invalid. Ask clinic staff for a new link.',403);
  const link=snapshot.data();
  if(link.revoked||link.expiresAt<=now)fail('This link has expired. Ask clinic staff for a new link.',410);
  return link;
}
function owner(link,client){
  if(!clientId(client)||link.clientId!==client)fail('This interview is open on another browser. Use that browser or ask staff for a new link.',409);
}
export async function createPatientLink(db,appointmentId,uid,now=Date.now()){
  if(!validId(appointmentId)||!uid)fail('Staff sign-in and a saved patient are required.',401);
  const token=randomBytes(32).toString('hex');
  const ref=linkRef(db,token);
  await db.runTransaction(async tx=>{
    const patient=identity(await tx.get(db.doc('patients/'+appointmentId)));
    tx.create(ref,{patient,issuedBy:uid,createdAt:now,expiresAt:now+LINK_LIFETIME,status:'ready',tokenUses:0});
  });
  return {url:'https://neuroclinic.woyz.in/patient-assist.html#'+token,expiresAt:now+LINK_LIFETIME};
}
export async function readPatientLink(db,token,now=Date.now()){
  const link=check(await linkRef(db,token).get(),now);
  if(link.status==='completed')return {completed:true};
  // Patient links never read medicalRecords or expose any clinical history.
  return {patient:link.patient,expiresAt:link.expiresAt};
}
export async function reserveVoice(db,token,client,now=Date.now()){
  if(!clientId(client))fail('Invalid interview identity.');
  return db.runTransaction(async tx=>{
    const ref=linkRef(db,token),link=check(await tx.get(ref),now);
    if(link.status==='completed')fail('This interview is already saved. Ask staff for a new link.',409);
    if(link.clientId&&link.clientId!==client)owner(link,client);
    if(link.submissionHash)fail('A recording is awaiting saving. Retry saving it first.',409);
    if(link.tokenUses>=6)fail('Voice connection limit reached. Ask staff for a new link.',429);
    if(link.lastTokenAt&&now-link.lastTokenAt<10000)fail('Please wait a few seconds before trying Start again.',429);
    tx.update(ref,{clientId:client,status:'active',startedAt:link.startedAt||now,lastTokenAt:now,tokenUses:link.tokenUses+1});
    return link;
  });
}
export async function reserveSubmission(db,token,client,payloadHash,now=Date.now()){
  return db.runTransaction(async tx=>{
    const ref=linkRef(db,token),link=check(await tx.get(ref),now);
    owner(link,client);
    if(link.status==='completed')return {completed:true,recordId:link.recordId};
    if(link.submissionHash&&link.submissionHash!==payloadHash)fail('A different recording is already pending for this link. Nothing was overwritten.',409);
    if(link.leaseUntil>now)fail('Saving is still in progress. Wait a moment, then retry.',409,'save-in-progress');
    const lease=randomBytes(16).toString('hex');
    tx.update(ref,{submissionHash:payloadHash,lease,leaseUntil:now+10*60*1000,status:'saving'});
    return {lease};
  });
}
export async function releaseSubmission(db,token,lease,noInformation=false){
  await db.runTransaction(async tx=>{
    const ref=linkRef(db,token),snapshot=await tx.get(ref),link=snapshot.data();
    if(!link||link.lease!==lease||link.status==='completed')return;
    tx.update(ref,{leaseUntil:0,status:'active',...(noInformation?{submissionHash:''}:{})});
  });
}
const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function appendPatientNote(db,token,client,lease,note,now=Date.now()){
  const body=text(note?.transcription);
  if(!body||body.length>150000)fail('The note could not be generated. Retry saving.',502);
  return db.runTransaction(async tx=>{
    const ref=linkRef(db,token),link=check(await tx.get(ref),now);
    owner(link,client);
    if(link.status==='completed')return link.recordId;
    if(link.lease!==lease||link.status!=='saving')fail('Save state changed. Please retry.',409);
    const patient=identity(await tx.get(db.doc('patients/'+link.patient.id)));
    if(patient.patientId!==link.patient.patientId)fail('The patient ID changed. Nothing was saved; contact clinic staff.',409);
    const recordId='patient_assist_'+ref.id,recordRef=db.doc('medicalRecords/'+recordId);
    if((await tx.get(recordRef)).exists)fail('A record already exists with this identity. Nothing was replaced; contact clinic staff.',409);
    const time=new Date(now).toISOString();
    const html=body.split('\n\n').map(block=>'<p>'+escape(block).replace(/\n/g,'<br>')+'</p>').join('');
    // create() is intentional: never set/merge/update a medical record or patient.
    tx.create(recordRef,{id:recordId,patientAppointmentId:patient.id,patientId:patient.patientId,patientKey:patient.patientId,
      name:patient.name,mobile:patient.mobile,date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)),
      createdAt:time,updatedAt:time,source:'assistant',recordKind:'patient-assist',createdBy:link.issuedBy,
      patientAssistLinkId:ref.id,reviewStatus:'unreviewed',note:body,noteHtml:html,docs:{visit:html}});
    tx.update(ref,{status:'completed',recordId,completedAt:now,leaseUntil:0});
    return recordId;
  });
}
