import {expandToken} from './share-link.mjs';

if(location.hash){
  try{
    // Keep the credential in the fragment: preview crawlers never receive it.
    location.replace('./patient-assist.html#'+expandToken(location.hash.slice(1)));
  }catch{
    document.querySelector('#message').textContent='This private link is incomplete or invalid. Please ask clinic staff for a new link.';
  }
}
