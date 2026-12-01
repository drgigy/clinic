// Nine ordered question groups; volunteered details still remain in the full visit note.
export const CLINIC_PROTOCOL=Object.freeze({version:'neurology-nine-groups-2026-11-27',receptionRetrievalAvailable:true,automaticStaffAlert:false,softTargetMinutes:10,routineQuestionTarget:8});
export const FIELD_STATES=['answered','explicitly_denied','uncertain','declined','not_provided','not_asked'];
export const OPENING_ACCOUNT='Please tell me in detail about your current problems. Take your time and include everything you would like the doctor to know.';
export const QUESTION_BANK=[
 {id:'name_age',fields:['name','age'],wording:'Please tell me your name and age.'},
 {id:'account',fields:['account'],wording:OPENING_ACCOUNT},
 {id:'medical_surgical',fields:['medical_surgical'],wording:'Have you had any previous medical illnesses or operations?'},
 {id:'allergies',fields:['allergies'],wording:'Do you have any allergies?'},
 {id:'family',fields:['family'],wording:'Is there any family history of diseases?'},
 {id:'personal',fields:['personal'],wording:'Could you please tell me about your diet and eating habits, including whether you follow a vegetarian or mixed diet, and whether you drink alcohol or smoke?'},
 {id:'investigations',fields:['investigations'],wording:'Please tell me about any investigation results or reports you have.'},
 {id:'medicines',fields:['medicines','medicine_frequency'],wording:'Please tell me which medicines you are currently taking and how often you take each one.'},
 {id:'expectations_referral',fields:['expectations','referral'],wording:'Could you please tell me what you hope to get from this consultation and whether a doctor or a friend referred you? If a doctor referred you, please share the doctor’s name.'}
].map((q,i)=>({...q,priority:i+1,branch:'general'}));
const byId=new Map(QUESTION_BANK.map(q=>[q.id,q]));
export const INTERVIEW_FIELD_IDS=['name','age','account','medical_surgical','allergies','family','investigations','medicines','medicine_frequency','personal','ideas','expectations','concerns','caregiver','referral','onset','course','allergy_reaction','report_availability'];
export const BRANCHES=['other','headache','stroke','seizure','movement','pain','back','neck','hand','numbness'];
export const URGENT_TRIGGERS=['none','sudden_neurological_symptoms','sudden_severe_headache','seizure_without_recovery','progressive_weakness_breathing_swallowing','back_bladder_saddle','acute_deterioration'];
export const UPDATE_INTERVIEW_TOOL={name:'update_interview',behavior:'BLOCKING',description:'Record medicine names in medicines and how often each is taken in medicine_frequency. Leave medicine_frequency without an update if not volunteered; never guess it. Explicit no medicines, unknown medicines or declined medicines applies to the whole medicines group. Silently extract all patient/caregiver facts from the latest answer, including facts volunteered about other questions. Call on every patient turn BEFORE speaking. Never infer a negative from silence. Indicate whether the spoken answer naturally finished or the patient is still thinking/continuing. The client selects the next standardized question automatically. Do not treat brief pauses or background noise as a completed answer.',parameters:{type:'object',properties:{answerComplete:{type:'boolean',description:'True only when the patient has naturally completed their answer, including a spoken unknown or decline. False during an unfinished account, hesitation, brief pause or noise.'},skipCurrentQuestion:{type:'boolean',description:'True when the patient verbally asks to skip or declines the current question.'},updates:{type:'array',items:{type:'object',properties:{id:{type:'string',enum:INTERVIEW_FIELD_IDS},status:{type:'string',enum:FIELD_STATES.filter(s=>s!=='not_asked')},value:{type:'string'}},required:['id','status','value']}},branch:{type:'string',enum:BRANCHES},priorityUnclear:{type:'boolean'},caregiverSpeaking:{type:'boolean'},relevantQuestionIds:{type:'array',items:{type:'string',enum:INTERVIEW_FIELD_IDS}},staffAssistanceRequested:{type:'boolean',description:'True only if the patient or caregiver explicitly asks for staff assistance. Do not infer a request from a symptom, uncertainty or communication difficulty.'},urgent:{type:'object',description:'Not routine risk assessment. Record volunteered symptom context; set explicitImmediateEmergency only for a clearly described immediate emergency. Do not screen for warning signs or infer an emergency from historical symptoms or a broad keyword.',properties:{explicitImmediateEmergency:{type:'boolean'},trigger:{type:'string',enum:URGENT_TRIGGERS},timing:{type:'string',enum:['new_ongoing','new_resolved','historical_evaluated','unclear']},reason:{type:'string'}},required:['explicitImmediateEmergency','trigger','timing','reason']}},required:['answerComplete','skipCurrentQuestion','updates','branch','priorityUnclear','caregiverSpeaking','relevantQuestionIds','staffAssistanceRequested','urgent']}};
export class InterviewChecklist{
 constructor({now=()=>Date.now(),protocol=CLINIC_PROTOCOL}={}){this.now=now;this.startedAt=now();this.protocol=protocol;this.fields=Object.fromEntries(INTERVIEW_FIELD_IDS.map(id=>[id,{status:'not_asked',value:'',asked:false}]));this.askedGroups=new Set(['name_age']);this.pending='name_age';this.fields.name.asked=true;this.fields.age.asked=true;this.branch='other';this.followups=0;this.closed=false;this.alert=null;this.reportedConcerns=[];this.caregiverSpeaking=false;this.priorityUnclear=false;}
 pendingFields(){return byId.get(this.pending)?.fields||[];}
 record(input={}){
  for(const update of Array.isArray(input.updates)?input.updates:[]){if(!INTERVIEW_FIELD_IDS.includes(update.id)||!FIELD_STATES.includes(update.status)||update.status==='not_asked')continue;this.fields[update.id]={...this.fields[update.id],status:update.status,value:String(update.value||'').slice(0,2000)};}
  if(['explicitly_denied','uncertain','declined'].includes(this.fields.medicines.status)&&this.fields.medicine_frequency.status==='not_asked')this.fields.medicine_frequency={...this.fields.medicine_frequency,status:this.fields.medicines.status,value:''};
  if(BRANCHES.includes(input.branch)&&this.branch==='other')this.branch=input.branch;
  this.caregiverSpeaking ||= input.caregiverSpeaking===true;this.priorityUnclear=input.priorityUnclear===true;
  const urgent=input.urgent;
  if(URGENT_TRIGGERS.includes(urgent?.trigger)&&urgent.trigger!=='none'){
   const reported={timing:String(urgent.timing||'unclear'),reason:String(urgent.reason||'').trim().slice(0,2000)};
   if(reported.reason&&!this.reportedConcerns.some(item=>item.reason===reported.reason&&item.timing===reported.timing)&&this.reportedConcerns.length<20)this.reportedConcerns.push(reported);
   // Broad symptom flags and historical/uncertain timing do not stop history taking.
   // Keep only the explicit, clearly described immediate-emergency response.
   if(urgent.explicitImmediateEmergency===true&&reported.reason&&['new_ongoing','new_resolved'].includes(urgent.timing)){
    this.alert={trigger:urgent.trigger,...reported,notification:'No automatic notification; immediate-medical-help message provided.'};this.closed=true;return {action:'urgent',alert:this.alert};
   }
  }
  if(input.staffAssistanceRequested===true){this.closed=true;this.assistance=true;return {action:'staff_assistance'};}
  return null;
 }
 eligible(q){return !this.askedGroups.has(q.id)&&q.fields.some(id=>this.fields[id].status==='not_asked');}
 next(){
  if(this.closed)return {action:'complete'};
  for(const id of this.pendingFields())if(this.fields[id].status==='not_asked')this.fields[id].status='not_provided';
  const chosen=QUESTION_BANK.find(q=>this.eligible(q));
  if(!chosen){this.closed=true;this.pending=null;return {action:'closing',receptionRetrievalAvailable:this.protocol.receptionRetrievalAvailable};}
  this.pending=chosen.id;this.askedGroups.add(chosen.id);for(const id of chosen.fields)this.fields[id].asked=true;
  if(chosen.id!=='account')this.followups++;
  return {action:'question',questionId:chosen.id,wording:chosen.id==='medicines'&&this.fields.medicines.status==='answered'?'How often do you take each of the medicines you mentioned?':chosen.wording};
 }
 skip(){for(const id of this.pendingFields())if(this.fields[id].status==='not_asked'){this.fields[id].status='declined';this.fields[id].value='Patient chose to skip.';}}
 snapshot(){return {protocolVersion:this.protocol.version,branch:this.branch,dedicatedBranchAvailable:false,source:this.caregiverSpeaking?'caregiver':'patient',fields:structuredClone(this.fields),urgent:this.alert,reportedConcerns:structuredClone(this.reportedConcerns),staffAssistance:this.assistance===true,followups:this.followups};}
}
