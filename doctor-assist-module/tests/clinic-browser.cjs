const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
(async()=>{
  const {encodeValue,decodeFields,freezePatient}=await import('../clinic-records.js');
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const patientId=date.slice(2,4)+'9901';
  const patients=[{id:'testA',patientId,name:'Synthetic Patient One',age:'40',sex:'Female',date,mobile:'',visitType:'First consultation',mode:'In clinic',diagnosis:'Others',tests:[]},{id:'testB',patientId:date.slice(2,4)+'9902',name:'Synthetic Patient Two',age:'50',sex:'Male',date,mobile:'',visitType:'Review',mode:'In clinic',diagnosis:'Others',tests:[]}];
  const oldNote={id:'original-note',patientId,patientKey:patientId,date,createdAt:new Date().toISOString(),source:'ambient',recordKind:'visit',note:'History of Present Illness:\nORIGINAL DATA MUST NOT CHANGE',docs:{visit:'<strong>History of Present Illness:</strong><br>ORIGINAL DATA MUST NOT CHANGE'}};
  const notes=[structuredClone(oldNote)],baseline=JSON.stringify(patients);let commits=0,failSave=true,txId=0;
  const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;const filename=path.join(root,pathname==='/'?'index.html':pathname);if(!filename.startsWith(root+path.sep))throw Error();const bytes=await fs.readFile(filename);res.setHeader('Content-Type',filename.endsWith('.html')?'text/html':filename.endsWith('.css')?'text/css':filename.endsWith('.png')?'image/png':'text/javascript');res.end(bytes);}catch{res.statusCode=404;res.end();}});
  await new Promise(resolve=>server.listen(8881,'127.0.0.1',resolve));let browser;
  try{
    browser=await chromium.launch({channel:'chrome',headless:true});
    const context=await browser.newContext({viewport:{width:1440,height:1000}}),errors=[];
    await context.addInitScript(({patients,date})=>{window.__patients=patients;window.__date=date;window.__authUser=null;localStorage.setItem('clinicGeminiApiKey.v1','synthetic-key');},{patients,date});
    await context.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith('http://127.0.0.1:8881/'))return route.continue();
      return route.abort();
    });
    await context.route('**/firebase-app.js',r=>r.fulfill({contentType:'text/javascript',body:'export const initializeApp=c=>{if(c.projectId!=="clinic-app-cccc0")throw Error("Wrong project");return {};};'}));
    await context.route('**/firebase-auth.js',r=>r.fulfill({contentType:'text/javascript',body:`const user={uid:'synthetic-staff',email:'synthetic@invalid',getIdToken:async()=> 'fake'};const listeners=[];const auth={get currentUser(){return window.__authUser;}};export const getAuth=()=>auth;export const onAuthStateChanged=(a,fn)=>{listeners.push(fn);setTimeout(()=>fn(a.currentUser),0);};export const signInWithEmailAndPassword=async()=>{window.__authUser=user;listeners.forEach(fn=>fn(user));};export const signOut=async()=>{window.__authUser=null;listeners.forEach(fn=>fn(null));};`}));
    await context.route('**/firebase-firestore.js',r=>r.fulfill({contentType:'text/javascript',body:`export const getFirestore=()=>({});export const collection=(db,name)=>({name});export const doc=(db,name,id)=>({name,id});export const where=(field,op,value)=>({field,value});export const query=(ref,condition)=>({...ref,condition});export const orderBy=()=>null;export const getDocFromServer=async ref=>({id:ref.id,exists:()=>true,data:()=>window.__patients.find(p=>p.id===ref.id)});export const setDoc=()=>{throw Error('FORBIDDEN setDoc');};export const deleteDoc=()=>{throw Error('FORBIDDEN deleteDoc');};export const onSnapshot=(ref,callback)=>{setTimeout(()=>{if(ref.name==='settings')return callback({exists:()=>false,data:()=>({})});const rows=ref.name==='patients'?window.__patients.filter(p=>!ref.condition?.field||p[ref.condition.field]===ref.condition.value):(window.__notes||[]);callback({docs:rows.map(row=>({id:row.id,data:()=>row}))});},0);return ()=>{};};`}));
    await context.route('**/doctor-assist-live.js*',r=>r.fulfill({contentType:'text/javascript',body:`export const loadVoiceSDK=async()=>({});export class DoctorAssistVoice{constructor(options){this.options=options;}async start(){this.options.onState('listening');}async pause(){}async resume(){}async finish(){return {audio:new Blob(['synthetic audio'],{type:'audio/webm'}),transcript:'Patient: Synthetic history',interview:{}};}release(){}}`}));
    await context.route('https://generativelanguage.googleapis.com/**',r=>r.fulfill({json:{candidates:[{content:{parts:[{text:JSON.stringify({hasPatientInformation:true,patientName:'Synthetic Patient One',patientAge:'40',presentingComplaint:'Synthetic history for review'})}]},finishReason:'STOP'}]}}));
    await context.route('https://firestore.googleapis.com/**',async r=>{
      const url=r.request().url(),body=r.request().postDataJSON();assert.equal(r.request().headers().authorization,'Bearer fake');
      const base='projects/clinic-app-cccc0/databases/(default)/documents';
      if(url.endsWith(':beginTransaction'))return r.fulfill({status:403,json:{error:{message:'Server transaction unavailable'}}});
      if(url.endsWith(':batchGet'))return r.fulfill({json:body.documents.map(name=>{const id=name.split('/').at(-1);const isPatient=name.includes('/patients/');const value=isPatient?patients.find(p=>p.id===id):notes.find(n=>n.id===id);return value?{found:{name,updateTime:'2026-12-01T09:00:00Z',fields:encodeValue(isPatient?freezePatient(value):value).mapValue.fields}}:{missing:name};})});
      assert.ok(url.endsWith(':commit'));assert.equal(body.writes.length,2);assert.ok(body.writes[0].verify.startsWith(base+'/patients/'));assert.deepEqual(body.writes[0].currentDocument,{updateTime:'2026-12-01T09:00:00Z'});const write=body.writes[1];assert.deepEqual(write.currentDocument,{exists:false});assert.ok(write.update.name.startsWith(base+'/medicalRecords/assistant_doctor-assist-'));
      if(failSave){failSave=false;return r.fulfill({status:503,json:{error:{message:'Synthetic failure'}}});}
      const note=decodeFields(write.update.fields);assert.ok(!notes.some(n=>n.id===note.id));notes.push(note);commits++;
      return r.fulfill({json:{writeResults:[{}]}});
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:8881/doctor-asist.html');
    await page.locator('#loginForm').waitFor();assert.equal(await page.locator('[data-assist]').count(),0);
    await page.locator('#email').fill('synthetic@invalid.test');await page.locator('#password').fill('not-a-real-password');await page.locator('#loginForm button').click();
    await page.locator('[data-assist="testA"]').waitFor();assert.equal(await page.locator('[data-assist]').count(),2);
    assert.equal(await page.locator('[data-main-tab], [data-medical-record], [data-attendance]').count(),0);
    await fs.mkdir('/private/tmp/clinic-doctor-assist-qa',{recursive:true});
    await page.screenshot({path:'/private/tmp/clinic-doctor-assist-qa/desktop-list.png'});
    await page.locator('#nextDay').click();await page.getByText('No patients for this date.').waitFor();await page.locator('#previousDay').click();await page.locator('[data-assist="testA"]').waitFor();
    await page.locator('[data-assist="testA"]').click();await page.locator('dialog.doctor-assist[open]').waitFor();
    assert.ok((await page.locator('.da-patient').textContent()).includes('ID: '+patientId));
    assert.equal(await page.locator('[data-assist="testB"]').isDisabled(),true);
    assert.equal(await page.locator('[data-language="malayalam"]').getAttribute('aria-pressed'),'true');
    await page.screenshot({path:'/private/tmp/clinic-doctor-assist-qa/desktop-chat.png'});
    await page.locator('.da-start').click();await page.getByText('കേൾക്കുന്നു…',{exact:true}).waitFor();
    await page.locator('.da-pause').click();assert.equal(await page.locator('.da-pause').textContent(),'Resume');await page.locator('.da-pause').click();
    await page.locator('.da-start').click();await page.locator('[data-action="retry"]:visible').waitFor();assert.equal(commits,0);assert.deepEqual(notes,[oldNote]);
    await page.locator('[data-action="retry"]').click();await page.getByText('കുറിപ്പ് സൂക്ഷിച്ചു. അടുത്ത വ്യക്തിക്ക് തുടങ്ങാം.',{exact:true}).waitFor();assert.equal(commits,1);assert.equal(notes.length,2);assert.equal(notes[1].patientId,patientId);
    await page.locator('.da-close').click();assert.equal(await page.locator('[data-assist="testB"]').isDisabled(),false);
    await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/private/tmp/clinic-doctor-assist-qa/mobile-list.png'});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[data-assist="testB"]').click();await page.locator('dialog.doctor-assist[open]').waitFor();
    await page.screenshot({path:'/private/tmp/clinic-doctor-assist-qa/mobile-chat.png'});
    assert.ok(await page.locator('.doctor-assist').evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.ok(await page.locator('.da-avatar').evaluate(el=>getComputedStyle(el).backgroundImage.includes('assistant-mouth-poses.png')));
    await page.locator('.da-close').click();
    await page.setViewportSize({width:1440,height:1000});await page.addInitScript(({notes})=>{window.__notes=notes;window.__authUser={uid:'synthetic-staff',getIdToken:async()=> 'fake'};localStorage.setItem('clinicSelectedDate.v1',window.__date);},{notes});
    await page.goto('http://127.0.0.1:8881/index.html');await page.locator('[data-main-tab="staff"]').first().click();await page.locator('[data-medical-record="testA"]').click();
    await page.locator(`[data-open-record="${notes[1].id}"]`).click();assert.match(await page.locator('#medicalNoteText').textContent(),/Synthetic history for review/);
    await page.locator('[data-open-record="original-note"]').click();assert.match(await page.locator('#medicalNoteText').textContent(),/ORIGINAL DATA MUST NOT CHANGE/);
    assert.deepEqual(notes[0],oldNote);assert.equal(JSON.stringify(patients),baseline);assert.deepEqual(errors,[]);
    console.log('PASS: same login, date list, selected patient lock, Malayalam default, Pause/Resume, failed-save retry, one new sidebar entry, original notes unchanged, desktop/mobile. All data and APIs synthetic.');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
