// Notice only: never skipWaiting, reload, or discard an in-memory draft.
export function watchAppUpdates(serviceWorkers,onAvailable,documentRef=document){
 let stopped=false,registration,worker,notified=false,lastCheck=0;
 function detect(){
  if(!stopped&&!notified&&registration?.waiting&&serviceWorkers.controller){
   notified=true;onAvailable();
  }
 }
 function onState(){detect()}
 function onFound(){
  worker?.removeEventListener('statechange',onState);
  worker=registration.installing;
  worker?.addEventListener('statechange',onState);
  detect();
 }
 function check(){
  if(stopped||!registration||documentRef.visibilityState!=='visible')return;
  // A suspended tab can miss the waiting transition. Only throttle network checks.
  detect();
  if(Date.now()-lastCheck<15*60*1000)return;
  lastCheck=Date.now();
  void registration.update().catch(()=>{});
 }
 void serviceWorkers.register('/sw.js').then(reg=>{
  if(stopped)return;
  registration=reg;
  registration.addEventListener('updatefound',onFound);
  onFound();
  documentRef.addEventListener('visibilitychange',check);
  check();
 }).catch(()=>{});
 return ()=>{
  stopped=true;
  registration?.removeEventListener('updatefound',onFound);
  worker?.removeEventListener('statechange',onState);
  documentRef.removeEventListener('visibilitychange',check);
 };
}

// Vite's existing content-hashed entry script identifies the running app shell.
// Read the current document, not a newly fetched release or service worker.
export function appBuildLabel(source){
 const match=typeof source==='string'?source.match(/^\/assets\/[^/]+-([A-Za-z0-9_-]{6,})\.js$/):null;
 return match?match[1]:'開発・識別子なし';
}
