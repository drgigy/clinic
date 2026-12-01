import assert from 'node:assert/strict';
import {InterviewChecklist,QUESTION_BANK,CLINIC_PROTOCOL,INTERVIEW_FIELD_IDS} from '../doctor-assist-interview.js';
import {makeVisitNote,VISIT_NOTE_HEADINGS,intakeInstruction} from '../doctor-assist-core.js';
const update=(id,value,status='answered')=>({id,value,status});
const identify=engine=>{engine.record({updates:[update('name','Example'),update('age','42')]});assert.equal(engine.next().questionId,'account');};
// A detailed account covers all applicable fields, including volunteered associated symptoms.
const detailed=new InterviewChecklist();identify(detailed);
detailed.record({branch:'headache',updates:INTERVIEW_FIELD_IDS.map(id=>update(id,'Provided in the initial account'))});
assert.equal(detailed.next().action,'closing');assert.equal(detailed.followups,0);
// Previously volunteered medicine/allergy information is not requested again, even across another section.
const volunteered=new InterviewChecklist();identify(volunteered);volunteered.record({branch:'other',updates:[update('account','Detailed pain account'),update('medicines','List provided'),update('medicine_frequency','Once daily'),update('allergies','No known drug allergy','explicitly_denied')]});
const asked=[];for(let i=0;i<15;i++){const next=volunteered.next();if(next.action!=='question')break;asked.push(next.questionId);volunteered.record({updates:[update(next.questionId,'Provided')]});}
assert.ok(!asked.includes('medicines'));assert.ok(!asked.includes('allergies'));assert.ok(asked.length<=6);
// Unknown, declined, not asked, not provided, and explicit denial remain distinct; no inferred negatives.
const unknown=new InterviewChecklist();identify(unknown);unknown.record({updates:[update('account','Patient described symptoms'),update('medicines','Cannot recall','uncertain'),update('family','Prefers not to answer','declined'),update('allergies','No medicine allergy reported','explicitly_denied')]});
const snapshot=unknown.snapshot();assert.equal(snapshot.fields.personal.status,'not_asked');assert.equal(snapshot.fields.medicines.status,'uncertain');
const note=makeVisitNote({hasPatientInformation:true,patientName:'Example',patientAge:'42',presentingComplaint:'Symptoms reported',allergies:'Patient explicitly denies medicine allergies',additionalNote:'The patient also needs transport help.',sourceOfHistory:'Caregiver, daughter; patient also contributed.'},{interview:snapshot});
assert.match(note.transcription,/Family history:\nPatient declined/);assert.match(note.transcription,/Personal history:\nNot asked/);assert.match(note.transcription,/Medication details unavailable; prescription\/list to be reviewed/);assert.doesNotMatch(note.transcription,/Source of history:|No dedicated symptom branch/);assert.match(note.transcription,/transport help/);assert.doesNotMatch(note.transcription,/No family history|No alcohol|normal examination/i);
assert.deepEqual(note.transcription.split('\n').filter(line=>VISIT_NOTE_HEADINGS.some(h=>line.startsWith(h+':'))).map(line=>line.split(':')[0]),VISIT_NOTE_HEADINGS);
// Several symptoms do not start multiple branches; chosen branch remains stable.
const multiple=new InterviewChecklist();identify(multiple);multiple.record({branch:'back',updates:[update('account','Back pain and hand symptoms')]});multiple.record({branch:'hand'});assert.equal(multiple.branch,'back');assert.equal(multiple.next().questionId,'medical_surgical','symptom branches do not add questions');
// Broad flags, old events and uncertain timing are retained without routine escalation.
for(const timing of ['new_ongoing','new_resolved','historical_evaluated','unclear']){
 const routine=new InterviewChecklist();identify(routine);
 assert.equal(routine.record({branch:'headache',updates:[update('account','Patient described the problem')],urgent:{explicitImmediateEmergency:false,trigger:'sudden_neurological_symptoms',timing,reason:'Volunteered symptom details for the doctor.'}}),null);
 assert.equal(routine.closed,false);assert.equal(routine.next().action,'question');
 const recorded=makeVisitNote({hasPatientInformation:true,patientName:'Example',patientAge:'42'},{interview:routine.snapshot()});
 assert.match(recorded.transcription,/Volunteered symptom details for the doctor/);assert.doesNotMatch(recorded.transcription,/Urgent concern:|directed to clinic staff/);
}
const legacyFlag=new InterviewChecklist();assert.equal(legacyFlag.record({urgent:{trigger:'sudden_neurological_symptoms',timing:'new_ongoing',reason:'Broad flag without an explicit immediate emergency.'}}),null);
// An unmistakable immediate emergency retains one brief medical-help response.
const acute=new InterviewChecklist();assert.equal(acute.record({urgent:{explicitImmediateEmergency:true,trigger:'progressive_weakness_breathing_swallowing',timing:'new_ongoing',reason:'Patient says they cannot breathe right now.'}}).action,'urgent');assert.equal(acute.next().action,'complete');
const preservedUrgent=makeVisitNote({hasPatientInformation:false},{interview:acute.snapshot()});assert.match(preservedUrgent.transcription,/cannot breathe right now/);assert.match(acute.snapshot().urgent.notification,/No automatic notification/);
const old=new InterviewChecklist();assert.equal(old.record({urgent:{explicitImmediateEmergency:true,trigger:'sudden_neurological_symptoms',timing:'historical_evaluated',reason:'Stroke years ago, assessed in hospital.'}}),null);assert.equal(old.closed,false);
// Communication uncertainty does not automatically route to staff; a direct request still works.
const help=new InterviewChecklist();assert.equal(help.record({needsStaffAssistance:true}),null);assert.equal(help.closed,false);assert.equal(help.record({staffAssistanceRequested:true}).action,'staff_assistance');
// No dedicated screening questions, including beyond the soft history time budget.
const removedIds=['headache.sudden','headache.neurology','headache.fever','stroke.timing','stroke.recurrence','seizure.recovery','back.bladder','back.saddle','back.weakness','context.urgent_timing','context.pregnancy','context.cancer_immune','context.back_risks'];
for(const id of removedIds)assert.ok(!QUESTION_BANK.some(question=>question.id===id),'removed screen: '+id);
assert.equal(QUESTION_BANK.some(question=>question.priority===0),false);
let now=0;const timed=new InterviewChecklist({now:()=>now});identify(timed);timed.record({branch:'back',updates:[update('account','Long uninterrupted account')]});now=12*60000;
assert.equal(timed.next().questionId,'medical_surgical','long accounts do not remove the remaining ordered questions');assert.equal(timed.snapshot().fields.family.status,'not_asked');
// Closing is silent-note/no recap, and reception language is enabled only by clinic configuration.
assert.equal(CLINIC_PROTOCOL.receptionRetrievalAvailable,true);assert.equal(CLINIC_PROTOCOL.automaticStaffAlert,false);
for(const lang of ['english','malayalam','arabic','hindi','tamil']){const prompt=intakeInstruction(lang);assert.match(prompt,/Do NOT summarise, recap/);assert.match(prompt,/Do not ask a final Anything else/);assert.match(prompt,/NOT confirmed physical printing/);}
const noReception=new InterviewChecklist({protocol:{...CLINIC_PROTOCOL,receptionRetrievalAvailable:false,routineQuestionTarget:0}});identify(noReception);noReception.record({updates:INTERVIEW_FIELD_IDS.map(id=>update(id,'Provided'))});assert.equal(noReception.next().receptionRetrievalAvailable,false);
assert.deepEqual(QUESTION_BANK.map(q=>q.id),['name_age','account','medical_surgical','allergies','family','personal','investigations','medicines','expectations_referral']);assert.deepEqual(QUESTION_BANK[0].fields,['name','age']);
const ordered=new InterviewChecklist();const sequence=['name_age'];while(true){ordered.record({answerComplete:true,updates:ordered.pendingFields().map(id=>update(id,'Fictional response'))});const next=ordered.next();if(next.action!=='question')break;sequence.push(next.questionId);}assert.deepEqual(sequence,QUESTION_BANK.map(q=>q.id));
const partial=new InterviewChecklist();partial.record({updates:[update('name','Fictional name')]});assert.equal(partial.next().questionId,'account','age is never asked as a separate question');assert.equal(partial.fields.age.status,'not_provided');
assert.ok(!QUESTION_BANK.some(q=>['ideas','expectations','concerns','caregiver','onset','course'].includes(q.id)));
console.log('PASS: nine ordered question groups: detailed account, no repeated questions, uncertainty, one branch, no routine screening/escalation, explicit immediate emergency, assistance by request, soft time budget, conditional closing/template.');

// A volunteered list without frequency still gets one frequency question, with no repeats.
const frequency=new InterviewChecklist();identify(frequency);
frequency.record({updates:INTERVIEW_FIELD_IDS.filter(id=>id!=='medicine_frequency').map(id=>update(id,'Provided'))});
const frequencyQuestion=frequency.next();assert.equal(frequencyQuestion.questionId,'medicines');assert.match(frequencyQuestion.wording,/How often/);
frequency.record({updates:[update('medicine_frequency','Twice daily')]});assert.equal(frequency.next().action,'closing');
const noMedicines=new InterviewChecklist();identify(noMedicines);noMedicines.record({updates:INTERVIEW_FIELD_IDS.filter(id=>id!=='medicine_frequency').map(id=>update(id,id==='medicines'?'No medicines':'Provided',id==='medicines'?'explicitly_denied':'answered'))});assert.equal(noMedicines.next().action,'closing');
assert.match(QUESTION_BANK.find(q=>q.id==='medicines').wording,/how often you take each/);

assert.match(QUESTION_BANK.find(q=>q.id==='personal').wording,/Could you please.*diet.*eating habits.*vegetarian or mixed.*alcohol or smoke/);
assert.deepEqual(QUESTION_BANK.at(-1).fields,['expectations','referral']);assert.match(QUESTION_BANK.at(-1).wording,/doctor or a friend.*doctor’s name/);

const cleanNote=makeVisitNote({hasPatientInformation:true,patientName:'Example',sourceOfHistory:'Patient'},{interview:{fields:{},dedicatedBranchAvailable:false}});assert.doesNotMatch(cleanNote.transcription,/^Note:|Source of history|symptom branch/m);
