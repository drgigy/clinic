import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js';
import {getFirestore,collection,query,where,onSnapshot,doc,getDocFromServer} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';
import {createDoctorAssist} from './doctor-assist.js';
import {freezePatient,makeClinicRecord,appendClinicRecord,escapeHtml} from './clinic-records.js';
import {generateClinicNote} from './clinic-note.js';

const app=initializeApp({apiKey:'AIzaSyAp2LZSC3Pr08YhkwtECnafi3rMD372LBY',authDomain:'clinic-app-cccc0.firebaseapp.com',projectId:'clinic-app-cccc0',storageBucket:'clinic-app-cccc0.firebasestorage.app',messagingSenderId:'33132615828',appId:'1:33132615828:web:be437ef2859165e304fc81'});
const auth=getAuth(app),db=getFirestore(app),$=s=>document.querySelector(s);
const KEY='clinicGeminiApiKey.v1';
const dateKey=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let selectedDate=dateKey(),patients=[],unsubscribe=null,settingsUnsubscribe=null,selectedPatient=null,opening=false,loaded=false,online=navigator.onLine;
const preparedRecords=new Map();
function apiKey(){try{return localStorage.getItem(KEY)?.trim()||'';}catch{return '';}}
function status(text){$('#status').textContent=text;}
function render(){
  const search=$('#search').value.trim().toLowerCase();
  const rows=patients.filter(p=>`${p.name||''} ${p.patientId||''}`.toLowerCase().includes(search));
  $('#count').textContent=patients.length;
  $('#patients').innerHTML=rows.map((p,i)=>`<article class="patient-row"><span class="row-number">${i+1}</span><div class="patient-identity"><strong>${escapeHtml(p.name||'Unnamed patient')}</strong></div><span class="patient-demographics">${escapeHtml(p.age||'-')} <span>/</span> ${escapeHtml(p.sex||'-')}</span><span class="patient-id"><span class="mobile-id-label">ID: </span>${escapeHtml(p.patientId||'Missing ID')}</span><button class="primary" type="button" data-assist="${escapeHtml(p.id)}" aria-label="Doctor Assist for ${escapeHtml(p.name||'Unnamed patient')}" ${opening||selectedPatient||!online||!loaded?'disabled':''}>Doctor Assist</button></article>`).join('');
  if(loaded&&!rows.length)$('#patients').textContent=search?'No matching patients.':'No patients for this date.';
  for(const id of ['date','previousDay','nextDay','logout','authorize'])$('#'+id).disabled=!!selectedPatient||opening;
}
function showDate(){
  $('#date').value=selectedDate;
  $('#dateLabel').textContent=new Date(selectedDate+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short',year:'numeric'});
}
function subscribe(){
  unsubscribe?.();patients=[];loaded=false;render();showDate();
  if(!auth.currentUser)return;
  status('Loading patients…');
  unsubscribe=onSnapshot(query(collection(db,'patients'),where('date','==',selectedDate)),snapshot=>{
    patients=snapshot.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>String(a.createdAt||a.id).localeCompare(String(b.createdAt||b.id)));
    loaded=true;status(online?'':'Offline. Reconnect before starting a conversation.');render();
  },()=>{loaded=false;patients=[];status('Unable to load the clinic patient list. Check your connection and clinic login.');render();});
}
const assistant=createDoctorAssist({
  getUser:()=>auth.currentUser,getApiKey:apiKey,
  returnHomeAfterSave:true,
  canOpen:()=>!!auth.currentUser&&!!selectedPatient,
  onHome:()=>{selectedPatient=null;render();},
  generateNote:capture=>generateClinicNote(capture,apiKey()),
  persistNote:async(session,note)=>{
    if(!selectedPatient)throw Error('No patient is selected. Nothing was saved.');
    if(!preparedRecords.has(session.id))preparedRecords.set(session.id,makeClinicRecord(session,selectedPatient,note));
    const record=preparedRecords.get(session.id);
    await appendClinicRecord({record,patient:selectedPatient,getUser:()=>auth.currentUser});
    status(`Assistant Note saved for ${selectedPatient.name} (ID: ${selectedPatient.patientId}).`);
    preparedRecords.delete(session.id);
  }
});
const identity=document.createElement('div');identity.className='da-patient';
document.querySelector('.da-layout').prepend(identity);
$('#patients').addEventListener('click',async event=>{
  const button=event.target.closest('[data-assist]');if(!button||opening||selectedPatient||!auth.currentUser)return;
  if(!apiKey()){openAuthorization();return;}
  const uid=auth.currentUser.uid;opening=true;render();
  try{
    const snapshot=await getDocFromServer(doc(db,'patients',button.dataset.assist));
    if(!snapshot.exists())throw Error('The patient no longer exists.');
    if(auth.currentUser?.uid!==uid)throw Error('The signed-in account changed. Please select the patient again.');
    const patient=freezePatient({...snapshot.data(),id:snapshot.id});
    if(patient.date!==selectedDate)throw Error('The appointment date changed. Please reload the list.');
    selectedPatient=patient;
    identity.innerHTML=`<strong>${escapeHtml(patient.name)}</strong><span>Age: ${escapeHtml(patient.age||'-')} · Sex: ${escapeHtml(patient.sex||'-')} · ID: ${escapeHtml(patient.patientId)}</span>`;
    assistant.open();
  }catch(error){selectedPatient=null;status(error.message);}finally{opening=false;render();}
});
$('#search').addEventListener('input',render);
$('#date').addEventListener('change',()=>{if($('#date').value&&!selectedPatient){selectedDate=$('#date').value;subscribe();}});
for(const [id,offset] of [['previousDay',-1],['nextDay',1]])$('#'+id).addEventListener('click',()=>{
  if(selectedPatient)return;const day=new Date(selectedDate+'T12:00:00');day.setDate(day.getDate()+offset);
  selectedDate=`${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;subscribe();
});
$('#loginForm').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;$('#loginError').textContent='';
  try{await signInWithEmailAndPassword(auth,$('#email').value.trim(),$('#password').value);$('#password').value='';}
  catch{$('#loginError').textContent='Unable to sign in. Check your clinic email, password and connection.';}finally{button.disabled=false;}
});
$('#logout').addEventListener('click',async()=>{if(!selectedPatient)await signOut(auth);});
function openAuthorization(){if(selectedPatient)return;$('#apiKey').value=apiKey();$('#keyDialog').showModal();$('#apiKey').focus();}
$('#authorize').addEventListener('click',openAuthorization);
$('#cancelKey').addEventListener('click',()=>{$('#apiKey').value='';$('#keyDialog').close();});
$('#keyForm').addEventListener('submit',event=>{event.preventDefault();try{localStorage.setItem(KEY,$('#apiKey').value.trim());$('#apiKey').value='';$('#keyDialog').close();status('Gemini authorization saved on this device.');}catch{status('Browser storage is unavailable. Authorization was not saved.');}});
onAuthStateChanged(auth,user=>{
  $('#bootStatus').hidden=true;$('#login').hidden=!!user;$('#app').hidden=!user;
  unsubscribe?.();settingsUnsubscribe?.();patients=[];loaded=false;
  if(user){
    subscribe();
    settingsUnsubscribe=onSnapshot(doc(db,'settings','clinic'),snapshot=>{
      const name=snapshot.data()?.clinicName;
      if(typeof name==='string'&&name.trim()){
        const parsed=new DOMParser().parseFromString(name,'text/html');
        $('#clinicName').textContent=parsed.body.textContent.trim()||"Dr Gigy's Neuro Clinic";
      }
    },()=>{});
  }else{
    $('#patients').replaceChildren();$('#count').textContent='0';
    if(assistant.isOpen)document.querySelector('.da-status').textContent='Clinic sign-in changed. Stop the conversation, then sign in to the original account to save.';
  }
  render();
});
window.addEventListener('offline',()=>{online=false;status('Offline. Keep any active conversation open and retry saving after reconnecting.');render();});
window.addEventListener('online',()=>{online=true;status('');render();});
showDate();
