import {NOTE_SCHEMA,NOTE_INSTRUCTION,makeVisitNote} from './doctor-assist-core.js';
const MODELS=['gemini-3.6-flash','gemini-flash-latest','gemini-2.5-flash'];
const CLINIC_NOTE_STYLE='Clinic note formatting override: Patient name and age already appear in the EMR header. Keep identity only in the structured patientName and patientAge fields; do not repeat name/age labels or an introductory patient-reported/awaiting-review sentence in any clinical field. For a topic neither asked nor volunteered, return an empty string, not Not asked or an empty heading. Preserve volunteered facts even when no question was asked. Retain explicit denials, uncertainty and declined answers accurately. Keep ideas, expectations and concerns separate, and leave only the unasked components empty. Do not infer negatives from an omitted section.';
export async function generateClinicNote(capture,apiKey,fetcher=fetch) {
  if(!capture?.audio?.size)throw Object.assign(Error('No patient recording was captured.'),{code:'no-patient-information'});
  if(capture.audio.size>19*1024*1024)throw Error('Recording exceeds the supported size. Keep this page open and ask clinic staff for help.');
  if(!apiKey)throw Error('Gemini authorization is missing.');
  const bytes=new Uint8Array(await capture.audio.arrayBuffer());let binary='';
  for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  const body=JSON.stringify({systemInstruction:{parts:[{text:NOTE_INSTRUCTION+'\n\n'+CLINIC_NOTE_STYLE}]},contents:[{role:'user',parts:[
    {text:'Create the detailed patient-reported intake note from the COMPLETE recording without filtering or omitting information. Do not treat assistant questions as patient statements. Supplemental live transcript (recognition may be imperfect):\n'+capture.transcript+'\nSupporting interview checklist (do not turn unasked fields into negatives):\n'+JSON.stringify(capture.interview||{})},
    {inline_data:{mime_type:capture.audio.type||'audio/webm',data:btoa(binary)}}
  ]}],generationConfig:{temperature:0,maxOutputTokens:16384,responseMimeType:'application/json',responseSchema:NOTE_SCHEMA}});
  for(let attempt=0;attempt<MODELS.length;attempt++){
    const response=await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS[attempt]}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},body,signal:AbortSignal.timeout(120000)});
    const payload=await response.json();
    if(!response.ok){if([404,429,500,502,503,504].includes(response.status)&&attempt<MODELS.length-1){await new Promise(r=>setTimeout(r,1500));continue;}throw Error('Note generation failed. Check Gemini authorization and retry; the conversation is still held in this page.');}
    if(payload.candidates?.[0]?.finishReason==='MAX_TOKENS')throw Error('The generated note was incomplete. Please retry.');
    const text=payload.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();
    if(!text)throw Error('No note was returned. Please retry.');
    return makeVisitNote(JSON.parse(text),{interview:capture.interview});
  }
}
