import {patientRequest} from './api.js';

export function installPatientAssistLinks(getUser){
  let generating=false;
  const dialog=document.createElement('dialog');
  dialog.className='patient-assist-link-dialog';dialog.setAttribute('aria-label','Patient Assist link');
  dialog.innerHTML='<h2>Patient Assist</h2><p>Send this private link only to this patient. Each link saves one new note and expires after 30 days. Generate a new link for every follow-up.</p><label>Patient link<input type="text" readonly aria-label="Patient Assist link"></label><p role="status" aria-live="polite"></p><div><button type="button" data-copy>Copy link</button><button type="button" data-close>Close</button></div>';
  document.body.append(dialog);
  const input=dialog.querySelector('input'),status=dialog.querySelector('[role="status"]');
  const copy=async()=>{try{await navigator.clipboard.writeText(input.value);status.textContent='Link copied. Ready to send to the patient.';}catch{input.focus();input.select();status.textContent='Select and copy the link above to send it to the patient.';}};
  dialog.querySelector('[data-copy]').addEventListener('click',copy);
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-patient-assist]');
    if(!button||generating)return;
    const user=getUser();if(!user){alert('Sign in to the clinic first.');return;}
    generating=true;button.disabled=true;
    try{
      const bearer=await user.getIdToken();
      if(getUser()?.uid!==user.uid)throw Error('The signed-in account changed. Please try again.');
      const result=await patientRequest('create',{appointmentId:button.dataset.patientAssist},{Authorization:'Bearer '+bearer});
      if(!/^https:\/\/neuroclinic\.woyz\.in\/patient-assist\.html#[a-f0-9]{64}$/.test(result.url))throw Error('The link was not confirmed. Please try again.');
      input.value=result.url;status.textContent='';dialog.showModal();await copy();
    }catch(error){alert('Could not create the Patient Assist link. '+error.message);}
    finally{generating=false;button.disabled=false;}
  });
}
