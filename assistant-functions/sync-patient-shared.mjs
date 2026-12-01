import {mkdir,copyFile} from 'node:fs/promises';
const target=new URL('./patient-shared/',import.meta.url);
await mkdir(target,{recursive:true});
for(const name of ['doctor-assist-core.js','doctor-assist-interview.js','clinic-note.js','patient-live-config.js']){
  await copyFile(new URL('../doctor-assist-module/'+name,import.meta.url),new URL(name,target));
}
