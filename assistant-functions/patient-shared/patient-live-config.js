import {intakeInstruction,LANGUAGES} from './doctor-assist-core.js';
import {UPDATE_INTERVIEW_TOOL} from './doctor-assist-interview.js';

export const PATIENT_LIVE_MODEL='gemini-3.8-live';
export function patientLiveConfig(language){
  if(!LANGUAGES.includes(language))throw Error('Choose a supported language.');
  return {
    responseModalities:['AUDIO'],
    realtimeInputConfig:{activityHandling:'NO_INTERRUPTION',automaticActivityDetection:{disabled:false,endOfSpeechSensitivity:'END_SENSITIVITY_LOW',prefixPaddingMs:300,silenceDurationMs:1500}},
    tools:[{functionDeclarations:[UPDATE_INTERVIEW_TOOL]}],
    speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Aoede'}}},
    inputAudioTranscription:{},outputAudioTranscription:{},
    systemInstruction:intakeInstruction(language)+'\nREMOTE PATIENT ASSIST OVERRIDE: This interview may happen before or after consultation, from home. Collect current problems, changes since treatment and the history the patient volunteers without assuming an in-person appointment today. Do not promise when the doctor will review it. Never tell the patient to collect paper from reception. For closing, thank them and ask them to press Stop to submit their information to the clinic. Do not claim it is saved until the application confirms it. This is not a monitored emergency service. Do not provide a new diagnosis or recommend starting, stopping or changing any medicine.'
  };
}
