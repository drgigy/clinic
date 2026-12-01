import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {appendClinicRecord,makeClinicRecord,freezePatient,encodeValue,decodeFields} from '../clinic-records.js';
const patient=freezePatient({id:'appt-one',patientId:'TEST-001',name:'Synthetic Patient',date:'2026-12-01',age:'40',sex:'Female',mobile:''});
const owner={uid:'staff-test',getIdToken:async()=> 'synthetic-token'};
const session={id:'doctor-assist-test-001',uid:owner.uid,startedAt:new Date('2026-12-01T09:00:00Z')};
const record=makeClinicRecord(session,patient,{transcription:'Presenting complaints:\nSynthetic history <script>alert(1)</script>'});
function harness(){
  const root='projects/clinic-app-cccc0/databases/(default)/documents';
  const docs=new Map([[`${root}/patients/${patient.id}`,{...patient}],[`${root}/medicalRecords/existing`,{note:'Original clinical record',docs:{visit:'Original HTML'},createdAt:'2020-01-01'}]]);
  const snapshots=new Map();let writes=0,id=0,loseResponse=false,afterRead=()=>{};
  const fetcher=async(url,options)=>{
    assert.ok(url.startsWith('https://firestore.googleapis.com/v1/'+root));
    assert.equal(options.headers.Authorization,'Bearer synthetic-token');assert.equal(options.method,'POST');
    const body=JSON.parse(options.body),ok=value=>({ok:true,json:async()=>value});
    if(url.endsWith(':beginTransaction'))return {ok:false,status:403,json:async()=>({})};
    if(url.endsWith(':batchGet')){assert.equal(body.transaction,undefined);const version='2026-12-01T09:00:00.'+String(++id).padStart(6,'0')+'Z';const snap=new Map([...docs].map(([k,v])=>[k,structuredClone(v)]));snapshots.set(version,snap);const result=body.documents.map(name=>snap.has(name)?{found:{name,updateTime:version,fields:encodeValue(snap.get(name)).mapValue.fields}}:{missing:name});afterRead();return ok(result);}
    assert.ok(url.endsWith(':commit'));assert.equal(body.transaction,undefined);assert.equal(body.writes.length,2);
    const [verify,write]=body.writes;assert.equal(verify.verify,root+'/patients/'+patient.id);assert.deepEqual(Object.keys(verify).sort(),['currentDocument','verify']);assert.deepEqual(write.currentDocument,{exists:false});assert.ok(write.update.name.startsWith(root+'/medicalRecords/assistant_doctor-assist-'));assert.equal(write.delete,undefined);assert.equal(write.updateMask,undefined);
    const old=snapshots.get(verify.currentDocument.updateTime);
    if(docs.has(write.update.name)||JSON.stringify(old.get(root+'/patients/'+patient.id))!==JSON.stringify(docs.get(root+'/patients/'+patient.id)))return {ok:false,status:409,json:async()=>({})};
    docs.set(write.update.name,decodeFields(write.update.fields));writes++;
    if(loseResponse)throw Error('Simulated connection loss after commit');return ok({writeResults:[{}]});
  };
  return {docs,fetcher,root,get writes(){return writes;},set loseResponse(v){loseResponse=v;},set afterRead(fn){afterRead=fn;}};
}
test('adds exactly one assistant entry; all existing patient and clinical data are byte-for-byte unchanged',async()=>{
  const h=harness(),before=structuredClone([...h.docs]);
  await appendClinicRecord({record,patient,getUser:()=>owner,fetcher:h.fetcher});
  assert.equal(h.writes,1);assert.equal(h.docs.size,before.length+1);
  for(const [key,value]of before)assert.deepEqual(h.docs.get(key),value);
  assert.doesNotMatch(record.noteHtml,/<script>/);assert.match(record.noteHtml,/&lt;script&gt;/);
  assert.doesNotMatch(record.note,/awaiting clinician review|Patient-reported history collected/);
  assert.equal(record.reviewStatus,'unreviewed');
});
test('a repeated save is read-only and never duplicates or overwrites a note',async()=>{
  const h=harness(),args={record,patient,getUser:()=>owner,fetcher:h.fetcher};
  await appendClinicRecord(args);const before=structuredClone([...h.docs]);await appendClinicRecord(args);
  assert.equal(h.writes,1);assert.deepEqual([...h.docs],before);
});
test('missing patient version refuses to commit rather than weakening protection',async()=>{
  const h=harness();
  const fetcher=async(url,options)=>{
    const response=await h.fetcher(url,options);
    if(!url.endsWith(':batchGet'))return response;
    const rows=await response.json();
    for(const row of rows)if(row.found)delete row.found.updateTime;
    return {ok:true,json:async()=>rows};
  };
  await assert.rejects(appendClinicRecord({record,patient,getUser:()=>owner,fetcher}),/verify the patient version/);
  assert.equal(h.writes,0);
});
test('an uncertain successful commit can be retried without overwriting or duplicating',async()=>{
  const h=harness();h.loseResponse=true;const args={record,patient,getUser:()=>owner,fetcher:h.fetcher};
  await assert.rejects(appendClinicRecord(args),/connection loss/);h.loseResponse=false;await appendClinicRecord(args);assert.equal(h.writes,1);
});
test('simultaneous retries cannot replace each other',async()=>{
  const h=harness(),args={record,patient,getUser:()=>owner,fetcher:h.fetcher};
  await Promise.allSettled([appendClinicRecord(args),appendClinicRecord(args)]);await appendClinicRecord(args);assert.equal(h.writes,1);
});
test('a note ID collision refuses to overwrite even when linked to the same patient',async()=>{
  const h=harness();h.docs.set(`${h.root}/medicalRecords/${record.id}`,{...record,note:'DO NOT OVERWRITE'});const before=structuredClone([...h.docs]);
  await assert.rejects(appendClinicRecord({record,patient,getUser:()=>owner,fetcher:h.fetcher}),/already exists/);
  assert.equal(h.writes,0);assert.deepEqual([...h.docs],before);
});
test('changed patient identity or removed appointment prevents a new note',async()=>{
  for(const replacement of [null,{...patient,patientId:'OTHER'}]){
    const h=harness();if(replacement)h.docs.set(`${h.root}/patients/${patient.id}`,replacement);else h.docs.delete(`${h.root}/patients/${patient.id}`);
    const before=structuredClone([...h.docs]);await assert.rejects(appendClinicRecord({record,patient,getUser:()=>owner,fetcher:h.fetcher}));
    assert.equal(h.writes,0);assert.deepEqual([...h.docs],before);
  }
});
test('patient identity changing after the read aborts the transaction',async()=>{
  const h=harness();h.afterRead=()=>h.docs.set(`${h.root}/patients/${patient.id}`,{...patient,patientId:'CHANGED'});
  await assert.rejects(appendClinicRecord({record,patient,getUser:()=>owner,fetcher:h.fetcher}));assert.equal(h.writes,0);
});
test('account switch after reads and mismatched note binding both fail closed',async()=>{
  const h=harness();let current=owner;h.afterRead=()=>current={uid:'other'};
  await assert.rejects(appendClinicRecord({record,patient,getUser:()=>current,fetcher:h.fetcher}),/original clinic account/);
  await assert.rejects(appendClinicRecord({record:{...record,patientId:'OTHER'},patient,getUser:()=>owner,fetcher:h.fetcher}),/identity mismatch/);assert.equal(h.writes,0);
});
test('new conversations always produce separate entries even for the same patient',()=>{
  const next=makeClinicRecord({...session,id:'doctor-assist-test-002'},patient,{transcription:'Second history'});
  assert.notEqual(record.id,next.id);assert.equal(record.patientId,next.patientId);
  assert.throws(()=>freezePatient({...patient,patientId:''}));
});
test('standalone page has no patient update/delete APIs or original clinic script',()=>{
  const code=fs.readFileSync(new URL('../clinic.js',import.meta.url),'utf8');
  assert.doesNotMatch(code,/setDoc|updateDoc|deleteDoc|writeBatch|addDoc/);
  assert.doesNotMatch(fs.readFileSync(new URL('../../doctor-asist.html',import.meta.url),'utf8'),/data-main-tab|doctor-assistant.js/);
});
