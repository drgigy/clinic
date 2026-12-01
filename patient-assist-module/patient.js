import {DoctorAssistVoice} from '../doctor-assist-module/doctor-assist-live.js';
import {patientRequest} from './api.js';
import {draft} from './drafts.js';

const $=s=>document.querySelector(s),token=location.hash.slice(1);
let state='loading',language='malayalam',voice=null,capture=null,clientId=null,draftKey='',timer=null,pauseBusy=false;
const words={
  malayalam:{start:'Start',ready:'തുടങ്ങാൻ തയ്യാറാണ്.',connecting:'ബന്ധിപ്പിക്കുന്നു...',listening:'കേൾക്കുന്നു...',speaking:'അസിസ്റ്റന്റ് സംസാരിക്കുന്നു...',thinking:'അടുത്ത ചോദ്യം തയ്യാറാക്കുന്നു...',saving:'കുറിപ്പ് സൂക്ഷിക്കുന്നു. ഈ പേജ് അടയ്ക്കരുത്.',saved:'കുറിപ്പ് ക്ലിനിക്കിൽ സൂക്ഷിച്ചു. നന്ദി. ഈ പേജ് അടയ്ക്കാം.',consent:'മുകളിൽ കാണുന്ന വിവരങ്ങൾ എന്റേതാണ്. സംഭാഷണം റെക്കോർഡ് ചെയ്ത് കുറിപ്പ് ക്ലിനിക്കിലേക്ക് അയയ്ക്കാൻ ഞാൻ സമ്മതിക്കുന്നു.',notice:'ഇത് അടിയന്തര സേവനമല്ല. വിവരങ്ങൾ ക്ലിനിക്കിന്റെ പിന്നീടുള്ള പരിശോധനയ്ക്കാണ്.',complete:'സംഭാഷണം പൂർത്തിയായി. കുറിപ്പ് അയയ്ക്കാൻ Stop അമർത്തുക.'},
  english:{start:'Start',ready:'Ready when you are.',connecting:'Connecting...',listening:'Listening...',speaking:'The assistant is speaking...',thinking:'Preparing the next question...',saving:'Saving your note. Keep this page open.',saved:'Your note has been saved to the clinic. Thank you. You can close this page.',consent:'These are my details. I agree to this conversation being recorded and a note being sent to the clinic.',notice:"Not an emergency service. Submitted information is for the clinic's later review.",complete:'Interview complete. Press Stop to submit your note.'}
};
const copy=()=>words[language]||words.english;
function message(text,error=false){$('#status').textContent=text;$('#status').dataset.error=String(error);}
function render(){
  document.body.dataset.state=state;
  const active=['active','paused'].includes(state);
  $('#start').hidden=['completed','invalid'].includes(state);
  $('#start').textContent=active?'Stop':state==='saving'?'Saving...':copy().start;
  $('#start').disabled=!(active||(state==='ready'&&$('#consent').checked));
  $('#pause').hidden=!active;$('#pause').disabled=pauseBusy;$('#pause').textContent=state==='paused'?'Resume':'Pause';
  $('#retry').hidden=state!=='failed';
  $('#consentLabel').hidden=state!=='ready';$('#consentText').textContent=copy().consent;
  $('#notice').textContent=copy().notice;
  for(const button of document.querySelectorAll('[data-language]')){button.disabled=state!=='ready';button.setAttribute('aria-pressed',String(button.dataset.language===language));}
}
const request=(action,body={})=>patientRequest(action,body,{'x-patient-link':token});
async function complete(){
  state='completed';capture=null;clearTimeout(timer);voice?.release();voice=null;
  await draft('delete',draftKey).catch(()=>{});
  $('#identity').hidden=true;$('#languages').hidden=true;$('#alert').hidden=true;
  $('#patientName').textContent='';$('#patientMeta').textContent='';
  render();message(copy().saved);
}
async function save(){
  if(!capture||state==='saving')return;
  state='saving';render();message(copy().saving);
  try{
    const bytes=new Uint8Array(await capture.audio.arrayBuffer());let binary='';
    if(bytes.length>19*1024*1024)throw Error('The recording is too large to send. Keep this page open and contact clinic staff.');
    for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    const result=await request('submit',{clientId,audio:btoa(binary),mimeType:capture.audio.type||'audio/webm',transcript:capture.transcript||''});
    if(result.saved!==true)throw Error('Saving was not confirmed. Please retry.');
    await complete();
  }catch(error){
    if(error.code==='no-patient-information'){capture=null;await draft('delete',draftKey).catch(()=>{});state='ready';render();message(error.message,true);return;}
    state='failed';render();message(error.message+' Your recording is retained for Retry save. Do not start another conversation.',true);
  }
}
async function stop(){
  if(!['active','paused'].includes(state))return;
  state='finishing';clearTimeout(timer);render();message(copy().saving);
  try{
    capture=await voice.finish();voice=null;
    await draft('put',draftKey,{clientId,capture,createdAt:Date.now()}).catch(()=>{});
    await save();
  }catch(error){state='failed';voice?.release();voice=null;render();message('Unable to finish the recording. Keep this page open and contact clinic staff.',true);}
}
async function start(){
  if(state!=='ready'||!$('#consent').checked)return;
  state='starting';render();message(copy().connecting);$('#alert').hidden=true;
  voice=new DoctorAssistVoice({language,onState:next=>{if(['starting','active'].includes(state)){message(copy()[next]||copy().listening);if(next==='assistance'&&state==='active')void stop();}},
    onError:(text,autoStop)=>{message(text,true);if(autoStop&&['active','paused'].includes(state))void stop();},
    onAssistance:kind=>{$('#alert').hidden=false;$('#alert').textContent=kind==='urgent'?'This may need immediate medical attention. Seek urgent medical help now.':'Please contact clinic staff for help. No automatic notification has been sent.';}});
  voice.getConnection=()=>request('voice',{clientId,language});
  try{await voice.start();state='active';render();timer=setTimeout(()=>void stop(),27*60*1000);}
  catch(error){voice?.release();voice=null;state='ready';render();message('Unable to start. '+error.message,true);}
}
$('#start').addEventListener('click',()=>{if(['active','paused'].includes(state))void stop();else void start();});
$('#retry').addEventListener('click',()=>{if(state==='failed')void save();});
$('#consent').addEventListener('change',render);
for(const button of document.querySelectorAll('[data-language]'))button.addEventListener('click',()=>{if(state==='ready'){language=button.dataset.language;render();message(copy().ready);}});
$('#pause').addEventListener('click',async()=>{
  if(pauseBusy||!['active','paused'].includes(state))return;
  pauseBusy=true;const resume=state==='paused';
  if(!resume)state='paused';render();
  try{if(resume){await voice.resume();if(state==='paused'){state='active';message(copy().listening);}}else{await voice.pause();if(state==='paused')message('Paused. Press Resume to continue.');}}
  catch{message('Unable to pause or resume. Press Stop to save.',true);}
  finally{pauseBusy=false;render();}
});
window.addEventListener('beforeunload',event=>{if(['starting','active','paused','finishing','saving','failed'].includes(state)){event.preventDefault();event.returnValue='';}});
window.addEventListener('hashchange',()=>{
  if(['starting','active','paused','finishing','saving','failed'].includes(state)){
    history.replaceState(null,'',location.pathname+'#'+token);
    message('Save this conversation before opening another patient link.',true);
  }else location.reload();
});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&['active','paused'].includes(state))void stop();});
async function boot(){
  try{
    if(!/^[a-f0-9]{64}$/.test(token))throw Error('Open the private Patient Assist link sent by your clinic.');
    draftKey=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
    const info=await request('info');
    if(info.completed){await complete();return;}
    const p=info.patient;if(!p?.patientId)throw Error('Patient identity is unavailable. Contact clinic staff.');
    $('#patientName').textContent=p.name;
    $('#patientMeta').textContent=`Age: ${p.age||'-'} | Sex: ${p.sex||'-'} | UHID: ${p.patientId} | Mobile: ${p.mobile||'-'}`;
    $('#identity').hidden=false;$('#languages').hidden=false;
    const pending=await draft('get',draftKey).catch(()=>null);
    if(pending){clientId=pending.clientId;capture=pending.capture;state='failed';render();message('An unsaved recording was recovered. Press Retry save to send it to the clinic.',true);return;}
    try{clientId=sessionStorage.getItem('patient-assist-client-'+draftKey)||crypto.randomUUID();sessionStorage.setItem('patient-assist-client-'+draftKey,clientId);}catch{clientId=crypto.randomUUID();}
    state='ready';render();message(copy().ready);
  }catch(error){state='invalid';render();message(error.message,true);}
}
void boot();
