import {onRequest} from 'firebase-functions/v2/https';
import {defineSecret} from 'firebase-functions/params';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {GoogleGenAI} from '@google/genai';
import {createPatientLink,readPatientLink,reserveVoice,reserveSubmission,releaseSubmission,appendPatientNote,digest,fail,recordingMime} from './patient-links.js';
import {generateClinicNote} from './patient-shared/clinic-note.js';
import {patientLiveConfig,PATIENT_LIVE_MODEL} from './patient-shared/patient-live-config.js';

const secret=defineSecret('DOCTOR_ASSISTANT_GEMINI_KEY');
export const patientAssist=onRequest({region:'asia-south1',secrets:[secret],timeoutSeconds:540,memory:'512MiB',maxInstances:3,concurrency:4,
  cors:['https://neuroclinic.woyz.in','http://127.0.0.1:8881']},async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(req.method!=='POST'){res.status(405).json({error:'POST required.'});return;}
  try{
    const db=getFirestore(),body=req.body||{},token=req.headers['x-patient-link'];
    if(body.action==='create'){
      const bearer=(req.headers.authorization||'').replace(/^Bearer /,'');
      let user;try{user=await getAuth().verifyIdToken(bearer,true);}catch{fail('Staff sign-in required.',401);}
      if(user.firebase?.sign_in_provider==='anonymous')fail('Staff sign-in required.',403);
      res.json(await createPatientLink(db,body.appointmentId,user.uid));return;
    }
    if(body.action==='info'){res.json(await readPatientLink(db,token));return;}
    if(body.action==='voice'){
      const config=patientLiveConfig(body.language);
      await reserveVoice(db,token,body.clientId);
      const ai=new GoogleGenAI({apiKey:secret.value(),httpOptions:{apiVersion:'v1beta'}});
      const credential=await ai.authTokens.create({config:{uses:1,expireTime:new Date(Date.now()+30*60000).toISOString(),newSessionExpireTime:new Date(Date.now()+60000).toISOString(),liveConnectConstraints:{model:PATIENT_LIVE_MODEL,config}}});
      res.json({token:credential.name,model:PATIENT_LIVE_MODEL,config,apiVersion:'v1beta'});return;
    }
    if(body.action==='submit'){
      if(typeof body.audio!=='string'||body.audio.length>27*1024*1024||!body.audio.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.audio))fail('Recording is missing or too large. Contact clinic staff.');
      const mimeType=recordingMime(body.mimeType);
      if(typeof body.transcript!=='string'||body.transcript.length>150000)fail('Invalid recording transcript.');
      // Generate from audio and transcript only. Public clients cannot submit a note or clinical fields.
      const payloadHash=digest(JSON.stringify([body.audio,mimeType,body.transcript]));
      const reservation=await reserveSubmission(db,token,body.clientId,payloadHash);
      if(reservation.completed){res.json({saved:true});return;}
      try{
        const capture={audio:new Blob([Buffer.from(body.audio,'base64')],{type:mimeType}),transcript:body.transcript};
        const note=await generateClinicNote(capture,secret.value());
        await appendPatientNote(db,token,body.clientId,reservation.lease,note);
        res.json({saved:true});return;
      }catch(error){
        await releaseSubmission(db,token,reservation.lease,error.code==='no-patient-information');
        if(error.code==='no-patient-information')fail('No patient information was heard. Please start again.',422,'no-patient-information');
        throw error;
      }
    }
    fail('Unsupported request.');
  }catch(error){
    // Never log link tokens, recordings, Gemini replies or patient details.
    res.status(error.status||503).json({error:error.status?error.message:'Patient Assist is temporarily unavailable. Keep this page open and retry.',code:error.code==='no-patient-information'?error.code:'request-failed'});
  }
});
