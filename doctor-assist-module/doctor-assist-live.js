import {InterviewChecklist,UPDATE_INTERVIEW_TOOL} from './doctor-assist-interview.js?v=4';
import {intakeInstruction} from './doctor-assist-core.js?v=6';
let sdk;
export const loadVoiceSDK=()=>sdk||=(import('https://esm.sh/@google/genai@1.45.0').catch(error=>{sdk=null;throw error;}));
export class DoctorAssistVoice {
  constructor({apiKey,language,onState=()=>{},onError=()=>{},onAssistance=()=>{},loadSDK=loadVoiceSDK}){Object.assign(this,{apiKey,language,onState,onError,onAssistance,loadSDK});this.closed=false;this.ending=false;this.paused=false;this.pausedCalls=[];this.turns=[];this.sources=new Set();this.nextPlay=0;this.chunks=[];this.replyActive=false;this.listenAfter=0;this.listenTimer=null;this.checklist=new InterviewChecklist();this.toolResults=new Map();this.allowSpeech=true;this.awaitingAnswer=false;this.assistanceRequested=false;this.patientRevision=0;this.lastAdvancedRevision=0;this.answerSpeechSeconds=0;}
  async start(){
    try{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Use a current browser with microphone recording support over HTTPS.');
      this.onState('connecting');
      // Resume playback in the Start gesture, before permission/network promises resolve.
      this.output=new AudioContext({sampleRate:24000});await this.output.resume();
      const [{GoogleGenAI},stream]=await Promise.all([this.loadSDK(),navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).then(stream=>{if(this.closed){stream.getTracks().forEach(t=>t.stop());throw Error('Start cancelled');}this.stream=stream;return stream;})]);
      if(this.closed)return;
      this.input=new AudioContext();
      await this.input.audioWorklet.addModule(new URL('./doctor-assist-mic.js',import.meta.url));
      if(this.closed)return;
      await this.input.resume();
      this.microphone=this.input.createMediaStreamSource(stream);this.processor=new AudioWorkletNode(this.input,'doctor-assist-capture');
      this.processor.port.onmessage=({data})=>{
        if(this.closed||this.ending||this.paused||!this.connection||this.replyActive||this.sources.size||Date.now()<this.listenAfter)return;
        // Speech evidence must not depend on the separately delivered ASR transcript.
        // Audio and transcript/tool events may arrive in different orders.
        if(this.awaitingAnswer){
          let energy=0;for(const sample of data)energy+=sample*sample;
          if(data.length&&Math.sqrt(energy/data.length)>.015)this.answerSpeechSeconds+=data.length/this.input.sampleRate;
        }
        const pcm=new Int16Array(data.length);for(let i=0;i<data.length;i++)pcm[i]=Math.round(Math.max(-1,Math.min(1,data[i]))*32767);
        const bytes=new Uint8Array(pcm.buffer);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
        try{this.connection.sendRealtimeInput({audio:{data:btoa(binary),mimeType:`audio/pcm;rate=${this.input.sampleRate}`}});}catch{this.fail('The voice connection was interrupted. Press Stop to save the information collected.');}
      };
      // Patient links obtain a short-lived, constrained credential after microphone permission.
      const credential=this.getConnection?await this.getConnection():null;
      if(this.closed)return;
      const ai=new GoogleGenAI({apiKey:credential?.token||this.apiKey,httpOptions:{apiVersion:credential?.apiVersion||'v1beta'}});
      const connection=await ai.live.connect({model:credential?.model||'gemini-3.8-live',config:credential?.config||{responseModalities:['AUDIO'],realtimeInputConfig:{activityHandling:'NO_INTERRUPTION',automaticActivityDetection:{disabled:false,endOfSpeechSensitivity:'END_SENSITIVITY_LOW',prefixPaddingMs:300,silenceDurationMs:1500}},tools:[{functionDeclarations:[UPDATE_INTERVIEW_TOOL]}],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Aoede'}}},inputAudioTranscription:{},outputAudioTranscription:{},systemInstruction:intakeInstruction(this.language)},callbacks:{onmessage:m=>this.message(m),onerror:()=>this.fail('The voice connection failed. Press Stop to save what was collected.'),onclose:()=>this.fail('The voice session ended. Press Stop to save what was collected.')}});
      if(this.closed){connection.close();return;}
      this.connection=connection;
      const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      this.recorder=new MediaRecorder(stream,mimeType?{mimeType,audioBitsPerSecond:48000}:{audioBitsPerSecond:48000});
      this.recorder.ondataavailable=e=>{if(!this.closed&&e.data.size)this.chunks.push(e.data);};
      this.recorder.start(1000);
      this.microphone.connect(this.processor);this.processor.connect(this.input.destination);
      this.replyActive=true;
      this.connection.sendClientContent({turns:[{role:'user',parts:[{text:'The patient has pressed Start. Begin with the configured greeting and ask their name and age together as ONE question. The current questionId is name_age. Never ask age as a separate question.'}]}],turnComplete:true});
      // Five to ten minutes is a soft question-selection target, never a narrative cutoff.
    }catch(error){this.release();throw error;}
  }
  append(role,text){if(!text)return;const previous=this.turns.at(-1);if(previous?.role===role)previous.text+=text;else this.turns.push({role,text});}
  message(message){
    if(this.closed)return;const c=message.serverContent;
    if(c?.inputTranscription?.text){
      this.append('Patient',c.inputTranscription.text);
      if(this.awaitingAnswer&&c.inputTranscription.text.trim())this.patientRevision++;
    }
    if(message.toolCall&&!this.ending){if(this.paused)this.pausedCalls.push(...message.toolCall.functionCalls||[]);else this.handleTools(message.toolCall.functionCalls||[]);}
    // Transcription is an independent stream and can arrive after turnComplete.
    // A late transcript must never close the live microphone gate again.
    if(this.allowSpeech&&c?.outputTranscription?.text)this.append('Assistant',c.outputTranscription.text);
    if(!this.ending&&this.allowSpeech)for(const part of c?.modelTurn?.parts||[])if(part.inlineData?.mimeType?.startsWith('audio/pcm')&&part.inlineData.data)this.play(part.inlineData.data);
    // Ignore automatic barge-in as a playback command: Stop/Home and the urgent staff-assistance pathway may cut off queued speech.
    if(c?.turnComplete||c?.interrupted){this.replyActive=false;this.resumeListeningWhenReady();}
    if(message.goAway)this.fail('The voice session is ending. Press Stop to save the information collected.');
  }
  play(encoded){
    if(this.closed||this.ending||!this.allowSpeech)return;
    // Audio may arrive before its checklist tool call. Keep the patient's answer
    // evidence until the tool consumes it, or that call can wrongly return listen.
    if(!this.replyActive)this.awaitingAnswer=false;
    this.replyActive=true;clearTimeout(this.listenTimer);
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));const view=new DataView(bytes.buffer);const buffer=this.output.createBuffer(1,Math.floor(bytes.length/2),24000);const samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=view.getInt16(i*2,true)/32768;
    const source=this.output.createBufferSource();source.buffer=buffer;source.connect(this.output.destination);const when=Math.max(this.output.currentTime,this.nextPlay);this.nextPlay=when+buffer.duration;this.sources.add(source);
    source.onended=()=>{this.sources.delete(source);this.resumeListeningWhenReady();};source.start(when);if(!this.paused)this.onState('speaking');
  }
  resumeListeningWhenReady(){
    if(this.closed||this.ending||this.paused||this.replyActive||this.sources.size)return;
    clearTimeout(this.listenTimer);
    // A short playback tail prevents residual speaker echo becoming the next patient turn.
    this.listenAfter=Date.now()+150;
    this.listenTimer=setTimeout(()=>{
      if(!this.closed&&!this.ending&&!this.paused&&!this.replyActive&&!this.sources.size){
        // Normal Gemini replies are audible even if the model does not invoke the
        // checklist first. Muting is reserved for an explicit incomplete-answer hold.
        this.allowSpeech=!this.checklist.closed;
        this.awaitingAnswer=!this.checklist.closed;
        this.onState(this.assistanceRequested?'assistance':this.checklist.closed?'complete':'listening');
      }
    },150);
  }
  handleTools(calls){
    const responses=[];
    for(const call of calls){
      if(call.name!=='update_interview'){responses.push({id:call.id,name:call.name,response:{action:'listen',error:'Unsupported tool'}});continue;}
      let result=this.toolResults.get(call.id);
      if(!result){
        const args=call.args&&typeof call.args==='object'?call.args:{};
        result=this.checklist.record(args);
        // The model has the audio before ASR necessarily arrives. Accept either a
        // fresh transcript, speech frames, or new extracted facts as answer evidence.
        const extractedAnswer=Array.isArray(args.updates)&&args.updates.some(update=>
          this.checklist.pendingFields().includes(update?.id)&&['answered','explicitly_denied','uncertain','declined','not_provided'].includes(update.status));
        const heardAnswer=this.patientRevision>this.lastAdvancedRevision||this.answerSpeechSeconds>=.12||extractedAnswer;
        const unconsumedAnswer=this.patientRevision>this.lastAdvancedRevision||this.answerSpeechSeconds>=.12;
        if(!result&&args.answerComplete!==false&&(this.awaitingAnswer||unconsumedAnswer)&&heardAnswer){
          if(args.skipCurrentQuestion===true)this.checklist.skip();
          result=this.checklist.next();this.lastAdvancedRevision=this.patientRevision;this.answerSpeechSeconds=0;this.awaitingAnswer=false;
        }
        result ||= {action:'listen',instruction:'Listen quietly. Wait for a naturally completed spoken answer; do not request a button press.'};
        const permitted=['question','closing','urgent','staff_assistance'].includes(result.action);
        if(permitted||!this.replyActive)this.allowSpeech=permitted;
        if(permitted){this.replyActive=true;clearTimeout(this.listenTimer);this.onState('thinking');}
        if(['urgent','staff_assistance'].includes(result.action)){
          this.awaitingAnswer=false;this.assistanceRequested=true;
          this.clearAudio();this.onAssistance(result.action,result.alert);
        }
        this.toolResults.set(call.id,result);
      }
      responses.push({id:call.id,name:call.name,response:result});
    }
    try{this.connection?.sendToolResponse({functionResponses:responses});}
    catch{this.fail('The interview checklist connection failed. Press Stop to save the information collected.');}
  }
  async pause(){
    if(this.closed||this.ending||this.paused)return;
    this.paused=true;clearTimeout(this.listenTimer);
    this.stream?.getAudioTracks().forEach(track=>track.enabled=false);
    if(this.recorder?.state==='recording')this.recorder.pause();
    await this.output?.suspend();
  }
  async resume(){
    if(this.closed||this.ending||!this.paused)return;
    await this.output?.resume();
    if(this.closed||this.ending)return;
    this.paused=false;
    if(this.recorder?.state==='paused')this.recorder.resume();
    this.stream?.getAudioTracks().forEach(track=>track.enabled=true);
    if(this.pausedCalls.length){const calls=this.pausedCalls.splice(0);this.handleTools(calls);}
    if(this.sources.size)this.onState('speaking');
    else if(this.replyActive)this.onState('thinking');
    else this.resumeListeningWhenReady();
  }
  clearAudio(){for(const source of this.sources){try{source.stop();}catch{}}this.sources.clear();this.nextPlay=0;}
  fail(message){if(!this.closed&&!this.ending&&!this.failed){this.failed=true;this.onError(message,false);}}
  async finish(){
    if(this.closed)throw Error('The conversation is no longer available.');
    this.ending=true;clearTimeout(this.listenTimer);this.clearAudio();
    this.stream?.getAudioTracks().forEach(track=>track.enabled=false);
    try{this.connection?.sendRealtimeInput({audioStreamEnd:true});}catch{}
    if(this.recorder?.state!=='inactive')await new Promise(resolve=>{this.recorder.addEventListener('stop',resolve,{once:true});this.recorder.stop();});
    // Allow final live transcription events to arrive; complete microphone audio is retained as the primary source.
    await new Promise(resolve=>setTimeout(resolve,700));
    const audio=new Blob(this.chunks,{type:this.recorder?.mimeType||'audio/webm'});
    const transcript=this.turns.map(turn=>`${turn.role}: ${turn.text}`).join('\n');
    const interview=this.checklist.snapshot();
    this.release();this.chunks=[];this.turns=[];return {audio,transcript,interview};
  }
  release(){
    this.closed=true;clearTimeout(this.listenTimer);this.clearAudio();
    if(this.recorder&&this.recorder.state!=='inactive')this.recorder.stop();
    this.stream?.getTracks().forEach(track=>track.stop());
    this.microphone?.disconnect();this.processor?.disconnect();
    try{this.connection?.close();}catch{}
    this.input?.close().catch(()=>{});this.output?.close().catch(()=>{});
    this.pausedCalls=[];this.apiKey=null;this.connection=null;this.toolResults.clear();this.checklist=null;this.chunks=[];this.turns=[];
  }
}
