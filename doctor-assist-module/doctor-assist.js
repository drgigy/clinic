import {DoctorAssistVoice,loadVoiceSDK} from './doctor-assist-live.js?v=6';
import {IntakeSession} from './doctor-assist-core.js?v=6';
const sessionCopy={
 tamil:{thinking:'அடுத்த கேள்வி தயாராகிறது…',complete:'உரையாடல் முடிந்தது. குறிப்பை உருவாக்கிச் சேமிக்க Stop அழுத்தவும்.',urgent:'இதற்கு உடனடி மருத்துவ உதவி தேவைப்படலாம். தயவுசெய்து இப்போதே அவசர மருத்துவ உதவியை நாடுங்கள்.',assistance:'இந்த உரையாடலுக்கு உதவ வரவேற்புப் பணியாளர் அல்லது மருத்துவமனை ஊழியரை அணுகவும். தானியங்கி அறிவிப்பு அனுப்பப்படவில்லை.'},
 hindi:{thinking:'अगला प्रश्न तैयार हो रहा है…',complete:'बातचीत पूरी हुई। नोट बनाने और सहेजने के लिए Stop दबाएँ।',urgent:'इसके लिए तुरंत चिकित्सा सहायता की आवश्यकता हो सकती है। कृपया अभी तत्काल चिकित्सा सहायता लें।',assistance:'कृपया इस बातचीत में सहायता के लिए रिसेप्शन या क्लिनिक के कर्मचारियों से मदद माँगें। कोई स्वचालित सूचना नहीं भेजी गई है।'},
 english:{thinking:'Preparing the next question…',complete:'Interview complete. Press Stop to create and save your note.',urgent:'This may need immediate medical attention. Please seek urgent medical help now.',assistance:'Please ask the receptionist or clinic staff to help you with this interview. No automatic notification has been sent.'},
 malayalam:{thinking:'അടുത്ത ചോദ്യം തയ്യാറാക്കുന്നു…',complete:'സംഭാഷണം പൂർത്തിയായി. കുറിപ്പ് തയ്യാറാക്കി സൂക്ഷിക്കാൻ Stop അമർത്തുക.',urgent:'ഇതിന് ഉടൻ വൈദ്യസഹായം ആവശ്യമാകാം. ദയവായി ഇപ്പോൾ തന്നെ അടിയന്തര വൈദ്യസഹായം തേടുക.',assistance:'ഈ സംഭാഷണത്തിന് സഹായിക്കാനായി റിസപ്ഷനിസ്റ്റിനെയോ ക്ലിനിക്കിലെ ജീവനക്കാരെയോ സമീപിക്കുക. സ്വയമേവ അറിയിപ്പ് അയച്ചിട്ടില്ല.'},
 arabic:{thinking:'جارٍ إعداد السؤال التالي…',complete:'اكتملت المقابلة. اضغط Stop لإعداد الملاحظة وحفظها.',urgent:'قد تحتاج هذه الحالة إلى عناية طبية فورية. يرجى طلب المساعدة الطبية العاجلة الآن.',assistance:'يرجى طلب مساعدة موظف الاستقبال أو طاقم العيادة في هذه المقابلة. لم يتم إرسال إشعار تلقائي.'}
};
const copy={
 tamil:{connecting:'இணைக்கிறது…',listening:'கேட்டுக்கொண்டிருக்கிறேன்…',speaking:'உதவியாளர் பேசுகிறார். அவர் பேசி முடித்த பிறகு பதிலளிக்கவும்.',saving:'வருகைக் குறிப்பு உருவாக்கிச் சேமிக்கப்படுகிறது…',saved:'குறிப்பு சேமிக்கப்பட்டது. அடுத்த நோயாளிக்குத் தயார்.',retry:'மீண்டும் சேமிக்கவும்',discard:'இந்த உரையாடலைக் கைவிடவும்',start:'Start',stop:'Stop',close:'Home'},
 hindi:{connecting:'जुड़ रहा है…',listening:'सुन रही हूँ…',speaking:'असिस्टेंट बोल रही है। कृपया बोलना समाप्त होने के बाद उत्तर दें।',saving:'विज़िट नोट बनाया और सहेजा जा रहा है…',saved:'नोट सहेज दिया गया। अगले मरीज के लिए तैयार है।',retry:'फिर से सहेजें',discard:'यह बातचीत छोड़ दें',start:'Start',stop:'Stop',close:'Home'},
 english:{connecting:'Connecting…',listening:'Listening…',speaking:'Doctor Assist is speaking. Please wait until it finishes before replying.',saving:'Creating and saving the visit note…',saved:'Visit note saved. Ready for the next patient.',retry:'Retry save',discard:'Discard this conversation',start:'Start',stop:'Stop',close:'Home'},
 malayalam:{connecting:'ബന്ധിപ്പിക്കുന്നു…',listening:'കേൾക്കുന്നു…',speaking:'അസിസ്റ്റന്റ് സംസാരിക്കുന്നു. സംസാരിച്ചുതീരുന്നതുവരെ കാത്തിരുന്ന ശേഷം മറുപടി പറയുക.',saving:'വിവരങ്ങൾ കുറിപ്പാക്കി സൂക്ഷിക്കുന്നു…',saved:'കുറിപ്പ് സൂക്ഷിച്ചു. അടുത്ത വ്യക്തിക്ക് തുടങ്ങാം.',retry:'വീണ്ടും സൂക്ഷിക്കുക',discard:'ഈ സംഭാഷണം ഒഴിവാക്കുക',start:'Start',stop:'Stop',close:'Home'},
 arabic:{connecting:'جارٍ الاتصال…',listening:'أستمع إليك…',speaking:'المساعد يتحدث. يرجى الانتظار حتى ينتهي ثم الرد.',saving:'جارٍ إعداد وحفظ ملاحظة الزيارة…',saved:'تم حفظ الملاحظة. جاهز للمريض التالي.',retry:'إعادة محاولة الحفظ',discard:'تجاهل هذه المحادثة',start:'Start',stop:'Stop',close:'Home'}
};
export function createDoctorAssist({getUser,getApiKey,generateNote,persistNote,onHome=()=>{},canOpen=()=>true,returnHomeAfterSave=false,Voice=DoctorAssistVoice}){
  const dialog=document.createElement('dialog');dialog.className='doctor-assist';dialog.setAttribute('aria-label','Doctor Assist');
  dialog.innerHTML=`<div class="da-layout"><header class="da-header"><div class="da-languages" role="group" aria-label="Reply language"><button type="button" data-language="malayalam" lang="ml">മലയാളം</button><button type="button" data-language="english">English</button><button type="button" data-language="arabic" lang="ar">العربية</button><button type="button" data-language="hindi" lang="hi">हिन्दी</button><button type="button" data-language="tamil" lang="ta">தமிழ்</button></div><time class="da-clock"><span class="da-time"></span><span class="da-date"></span></time></header><div class="da-alert" role="alert" hidden></div><div class="da-stage"><button type="button" class="da-start" aria-label="Start conversation" aria-pressed="false"><span class="da-avatar" role="img" aria-label="Doctor Assist avatar"></span><span class="da-record-label" data-doctor-assist-label>Start</span></button><button type="button" class="da-pause" data-action="pause" hidden>Pause</button><p class="da-status" role="status" aria-live="polite"></p><div class="da-recovery" hidden><button type="button" data-action="retry">Retry save</button><button type="button" data-action="discard">Discard this conversation</button></div></div><div class="da-bottom"><footer class="da-footer"><span>POWERED BY</span><span class="da-brand-pill" role="img" aria-label="WOYZ"><span class="da-brand-dot" aria-hidden="true"></span>WOYZ</span></footer><button class="da-close" type="button" aria-label="Return to home screen">Home</button></div></div>`;
  document.body.append(dialog);
  const $=selector=>dialog.querySelector(selector),button=$('.da-start'),label=button.querySelector('[data-doctor-assist-label]'),close=$('.da-close'),status=$('.da-status'),recovery=$('.da-recovery'),pauseButton=$('[data-action="pause"]');
  let language='malayalam',state='idle',session=null,voice=null,epoch=0,clock=null,returnFocus=null,closing=false,pauseBusy=false;
  if(!['malayalam','english','arabic','hindi','tamil'].includes(language))language='malayalam';
  const text=()=>({...copy[language]||copy.malayalam,...sessionCopy[language]||sessionCopy.malayalam});
  function message(value,error=false){status.textContent=value;status.dataset.error=String(error);status.dir=language==='arabic'?'rtl':'auto';}
  function render(){
    const active=state==='starting'||state==='active'||state==='paused',busy=state==='saving';
    dialog.dataset.active=String(active);button.dataset.active=String(active);button.setAttribute('aria-pressed',String(active));button.setAttribute('aria-label',active?'Stop conversation':'Start conversation');label.textContent=busy?'…':active?'Stop':'Start';
    if(!active)button.dataset.speaking='false';
    button.disabled=busy||state==='failed';close.disabled=busy;
    pauseButton.hidden=state!=='active'&&state!=='paused';pauseButton.textContent=state==='paused'?'Resume':'Pause';pauseButton.setAttribute('aria-label',state==='paused'?'Resume conversation':'Pause conversation');pauseButton.disabled=pauseBusy;
    recovery.hidden=state!=='failed';
    $('[data-action="retry"]').textContent=text().retry;$('[data-action="discard"]').textContent=text().discard;
    for(const item of dialog.querySelectorAll('[data-language]')){item.disabled=state!=='idle';item.setAttribute('aria-pressed',String(item.dataset.language===language));}
  }
  function tick(){const now=new Date();$('.da-clock').dateTime=now.toISOString();$('.da-time').textContent=now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',hour12:true}).toUpperCase();$('.da-date').textContent=now.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});}
  function reset(){voice?.release();voice=null;session=null;state='idle';button.dataset.speaking='false';render();}
  async function start(){
    if(state!=='idle')return;const user=getUser();if(!user){message('Tap Home and sign in first.',true);return;}
    const apiKey=getApiKey();if(!apiKey){message('Tap Home and add your Gemini key under Settings → Authorize before starting.',true);return;}
    $('.da-alert').hidden=true;$('.da-alert').textContent='';
    const attempt=++epoch;session=new IntakeSession(user.uid);state='starting';render();message(text().connecting);
    const live=new Voice({apiKey,language,onState:next=>{if(attempt!==epoch||state==='saving'||state==='paused')return;button.dataset.speaking=String(next==='speaking');message(text()[next]||text().listening);render();if(next==='assistance'&&state==='active')void stop();},onAssistance:kind=>{if(attempt!==epoch)return;const banner=$('.da-alert');banner.textContent=text()[kind==='urgent'?'urgent':'assistance'];banner.dir=language==='arabic'?'rtl':'auto';banner.hidden=false;},onError:(value,autoStop)=>{if(attempt!==epoch)return;message(value,true);if(autoStop)void stop();}});voice=live;
    try{await live.start();if(attempt!==epoch){live.release();return;}state='active';session.phase='active';render();}
    catch(error){if(attempt!==epoch)return;reset();message('Could not start: '+error.message,true);}
  }
  async function save(){
    if(!session)return;state='saving';render();message(text().saving);
    try{
      const currentUid=getUser()?.uid;
      if(currentUid!==session.uid)throw Error('The signed-in account changed. Sign in to the original account before saving.');
      if(!session.note)session.note=await generateNote(session.capture);
      // The account can also change during the AI request.
      await session.save({currentUid:getUser()?.uid,generate:generateNote,persist:persistNote});
      reset();message(text().saved);if(closing||returnHomeAfterSave)finishClose();
    }catch(error){
      if(error.code==='no-patient-information'){reset();message(error.message);if(closing)finishClose();return;}
      state='failed';closing=false;render();message('Not saved. '+error.message+' Retry before starting the next patient.',true);
    }
  }
  async function stop(){
    if(state==='starting'){++epoch;reset();message('');if(closing)finishClose();return;}
    if(state!=='active'&&state!=='paused')return;
    state='saving';render();message(text().saving);
    try{session.capture=await voice.finish();voice=null;await save();}
    catch(error){voice?.release();voice=null;state='failed';closing=false;render();message('Unable to finish the recording. '+error.message,true);}
  }
  function finishClose(){++epoch;clearInterval(clock);clock=null;closing=false;dialog.close();onHome();returnFocus?.focus();}
  async function requestClose(){
    if(state==='saving')return;
    if(state==='failed'){message('This conversation has not been saved. Retry save or choose Discard this conversation before returning Home.',true);return;}
    if(state==='active'||state==='paused'||state==='starting'){closing=true;await stop();return;}
    finishClose();
  }
  pauseButton.addEventListener('click',async()=>{
    if(pauseBusy||!['active','paused'].includes(state))return;
    const attempt=epoch,currentVoice=voice,resuming=state==='paused';pauseBusy=true;
    if(!resuming){state='paused';button.dataset.speaking='false';message(({tamil:'தற்காலிகமாக நிறுத்தப்பட்டது. தொடர Resume அழுத்தவும்.',english:'Paused. Press Resume to continue.',malayalam:'താൽക്കാലികമായി നിർത്തി. തുടരാൻ Resume അമർത്തുക.',arabic:'متوقف مؤقتاً. اضغط Resume للمتابعة.',hindi:'रुका हुआ है। जारी रखने के लिए Resume दबाएँ।'})[language]);}
    render();
    try{if(resuming){await currentVoice.resume();if(attempt===epoch&&state==='paused'){state='active';session.phase='active';button.dataset.speaking=String(currentVoice.sources?.size>0);message(currentVoice.sources?.size?text().speaking:text().listening);}}else await currentVoice.pause();}
    catch(error){if(attempt===epoch&&state==='paused')message('Unable to '+(resuming?'resume':'pause')+'. Press Stop to save the conversation.',true);}
    finally{pauseBusy=false;if(attempt===epoch)render();}
  });
  close.addEventListener('click',()=>void requestClose());
  button.addEventListener('click',()=>{if(state==='starting'||state==='active'||state==='paused')void stop();else void start();});
  dialog.addEventListener('cancel',event=>{event.preventDefault();void requestClose();});
  for(const item of dialog.querySelectorAll('[data-language]'))item.addEventListener('click',()=>{if(state!=='idle')return;language=item.dataset.language;message('');render();});
  $('[data-action="retry"]').addEventListener('click',()=>{if(state==='failed'&&session?.capture)void save();});
  $('[data-action="discard"]').addEventListener('click',()=>{
    if(!window.confirm('Discard this unsaved conversation? No visit note will be saved.'))return;
    ++epoch;reset();message('');
  });
  window.addEventListener('beforeunload',event=>{if(state!=='idle'){event.preventDefault();event.returnValue='';}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&(state==='active'||state==='paused'))void stop();});
  return {
    open(){if(dialog.open||!canOpen())return;language='malayalam';returnFocus=document.activeElement;message('');render();tick();clock=setInterval(tick,1000);dialog.showModal();close.focus();loadVoiceSDK().catch(()=>{});},
    get busy(){return state!=='idle';},
    get isOpen(){return dialog.open;}
  };
}
