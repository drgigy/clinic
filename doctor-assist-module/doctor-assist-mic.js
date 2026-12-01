class DoctorAssistCapture extends AudioWorkletProcessor {
  constructor(){super();this.buffer=new Float32Array(2048);this.offset=0;}
  process(inputs){
    const input=inputs[0]?.[0];
    if(input)for(const value of input){this.buffer[this.offset++]=value;if(this.offset===this.buffer.length){this.port.postMessage(this.buffer);this.offset=0;}}
    // Leave outputs silent: never feed a patient's microphone back to the speakers.
    return true;
  }
}
registerProcessor('doctor-assist-capture',DoctorAssistCapture);
