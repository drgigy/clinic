let connection;
async function database(){
  if(!connection)connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open('clinic-patient-assist-pending-v1',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('pending');
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  return connection;
}
export async function draft(action,key,value){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('pending',action==='get'?'readonly':'readwrite');
    const store=transaction.objectStore('pending');let result;
    if(action==='put'){
      const existing=store.get(key);
      existing.onsuccess=()=>{
        if(existing.result&&existing.result.clientId!==value.clientId){transaction.abort();return;}
        store.put(value,key);
      };
    }else if(action==='delete')store.delete(key);
    else{const request=store.get(key);request.onsuccess=()=>{result=request.result;};}
    transaction.oncomplete=()=>resolve(result);
    transaction.onerror=transaction.onabort=()=>reject(Error('Local recording recovery is unavailable. Keep this page open until saved.'));
  });
}
