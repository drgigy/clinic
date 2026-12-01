// A compact representation of the same 256-bit token, not a new credential.
export function compactToken(hex){
  if(!/^[a-f0-9]{64}$/.test(hex))throw Error('Invalid private link.');
  return btoa(String.fromCharCode(...hex.match(/../g).map(byte=>parseInt(byte,16)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function expandToken(code){
  if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('Invalid private link.');
  const hex=Array.from(atob(code.replace(/-/g,'+').replace(/_/g,'/')+'='),byte=>byte.charCodeAt(0).toString(16).padStart(2,'0')).join('');
  if(compactToken(hex)!==code)throw Error('Invalid private link.');
  return hex;
}
export function shortPatientLink(url){
  if(!/^https:\/\/neuroclinic\.woyz\.in\/patient-assist\.html#[a-f0-9]{64}$/.test(url))throw Error('The link was not confirmed. Please try again.');
  return 'https://neuroclinic.woyz.in/p.html#'+compactToken(url.split('#')[1]);
}
