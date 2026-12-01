import test from 'node:test';
import assert from 'node:assert/strict';
import {createPatientLink,readPatientLink,reserveVoice,reserveSubmission,releaseSubmission,appendPatientNote,linkRef,LINK_LIFETIME,recordingMime} from '../patient-links.js';

const client='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',now=1800000000000;
test('accept Chrome and Safari recording codec parameters without accepting arbitrary media',()=>{
  assert.equal(recordingMime('audio/mp4;codecs=mp4a.40.2'),'audio/mp4');
  assert.equal(recordingMime('audio/webm;codecs=opus'),'audio/webm');
  assert.throws(()=>recordingMime('text/html'),/Unsupported/);
});
function fixture(){
  const patient={name:'Synthetic Patient',patientId:'269901',age:'45',sex:'Female',mobile:'0000000000'};
  const original={note:'ORIGINAL NOTE',docs:{visit:'ORIGINAL HTML'}};
  const rows=new Map([['patients/p1',patient],['medicalRecords/original',original]]);let queue=Promise.resolve();
  const snapshot=path=>({id:path.split('/').at(-1),exists:rows.has(path),data:()=>structuredClone(rows.get(path))});
  const db={doc:path=>({path,id:path.split('/').at(-1),get:async()=>snapshot(path)}),runTransaction:fn=>{
    const job=queue.then(async()=>{
      const writes=[];
      const result=await fn({get:async ref=>snapshot(ref.path),create:(ref,data)=>{assert.ok(!rows.has(ref.path),'create cannot overwrite');writes.push([ref.path,data]);},update:(ref,data)=>{assert.ok(ref.path.startsWith('patientAssistLinks/'),'cannot update patient or clinical data');assert.ok(rows.has(ref.path));writes.push([ref.path,{...rows.get(ref.path),...data}]);}});
      for(const [path,data] of writes)rows.set(path,structuredClone(data));return result;
    });queue=job.catch(()=>{});return job;
  }};
  return {db,rows,unchanged:()=>{assert.deepEqual(rows.get('patients/p1'),patient);assert.deepEqual(rows.get('medicalRecords/original'),original);}};
}
const tokenOf=result=>result.url.split('#')[1];
async function active(db){const token=tokenOf(await createPatientLink(db,'p1','staff',now));await reserveVoice(db,token,client,now);return token;}
test('fresh links permit repeated follow-ups; each creates only one new clinical entry',async()=>{
  const {db,rows,unchanged}=fixture();
  const a=await active(db),b=await active(db);assert.notEqual(a,b);
  for(const token of [a,b]){
    const {lease}=await reserveSubmission(db,token,client,'payload',now+1);
    const id=await appendPatientNote(db,token,client,lease,{transcription:'Presenting complaints:\nSynthetic history'},now+10*86400000);
    assert.equal(rows.get('medicalRecords/'+id).recordKind,'patient-assist');
    assert.equal(rows.get('medicalRecords/'+id).patientId,'269901');
    assert.deepEqual(await readPatientLink(db,token,now+10*86400000),{completed:true});
    assert.equal((await reserveSubmission(db,token,client,'payload',now+10*86400000)).completed,true);
  }
  assert.equal([...rows.keys()].filter(k=>k.startsWith('medicalRecords/')).length,3);unchanged();
});
test('failed saves retain recording identity; retry and concurrent commits never overwrite or duplicate',async()=>{
  const {db,rows,unchanged}=fixture(),token=await active(db);
  let {lease}=await reserveSubmission(db,token,client,'payload',now);
  await assert.rejects(reserveSubmission(db,token,client,'payload',now+1),/in progress/);
  await releaseSubmission(db,token,lease);
  await assert.rejects(reserveSubmission(db,token,client,'different',now+2),/different recording/);
  ({lease}=await reserveSubmission(db,token,client,'payload',now+2));
  const ids=await Promise.all([1,2].map(()=>appendPatientNote(db,token,client,lease,{transcription:'Synthetic note'},now+3)));
  assert.equal(ids[0],ids[1]);assert.equal([...rows.keys()].filter(k=>k.startsWith('medicalRecords/')).length,2);unchanged();
});
test('invalid/expired links, cross-browser use and changed patient identity fail closed',async()=>{
  const {db,rows}=fixture(),token=await active(db);
  await assert.rejects(readPatientLink(db,'269901',now),/invalid/);
  await assert.rejects(readPatientLink(db,'0'.repeat(64),now),/invalid/);
  await assert.rejects(readPatientLink(db,token,now+LINK_LIFETIME),/expired/);
  await assert.rejects(reserveVoice(db,token,other,now+10001),/another browser/);
  await assert.rejects(reserveSubmission(db,token,other,'payload',now+1),/another browser/);
  const {lease}=await reserveSubmission(db,token,client,'payload',now+1);
  rows.set('patients/p1',{...rows.get('patients/p1'),patientId:'OTHER'});
  await assert.rejects(appendPatientNote(db,token,client,lease,{transcription:'Note'},now+2),/patient ID changed/);
  assert.equal([...rows.keys()].filter(k=>k.startsWith('medicalRecords/')).length,1);
});
test('record collision never overwrites the existing entry',async()=>{
  const {db,rows,unchanged}=fixture(),token=await active(db);
  const {lease}=await reserveSubmission(db,token,client,'payload',now+1);
  const path='medicalRecords/patient_assist_'+linkRef(db,token).id;rows.set(path,{note:'DO NOT REPLACE'});
  await assert.rejects(appendPatientNote(db,token,client,lease,{transcription:'Replacement'},now+2),/Nothing was replaced/);
  assert.deepEqual(rows.get(path),{note:'DO NOT REPLACE'});unchanged();
});
test('voice abuse is bounded and tokens are never stored in raw form',async()=>{
  const {db,rows}=fixture(),token=await active(db);
  await assert.rejects(reserveVoice(db,token,client,now+1),/few seconds/);
  for(let i=1;i<6;i++)await reserveVoice(db,token,client,now+i*10001);
  await assert.rejects(reserveVoice(db,token,client,now+70000),/limit/);
  assert.ok(!JSON.stringify([...rows]).includes(token));
});
test('no-information attempt can restart without changing any records',async()=>{
  const {db,unchanged}=fixture(),token=await active(db),{lease}=await reserveSubmission(db,token,client,'silence',now+1);
  await releaseSubmission(db,token,lease,true);
  await reserveVoice(db,token,client,now+10001);
  await reserveSubmission(db,token,client,'new audio',now+10002);unchanged();
});
