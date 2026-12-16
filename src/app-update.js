// Detect updates without activating or reloading. Activation requires an explicit safe UI action.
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

// Only the initiating document may reload, after the exact waiting worker controls it.
export async function activateAppUpdate(serviceWorkers,{timeout=15000,createChannel=()=>new MessageChannel()}={}){
 const registration=await serviceWorkers.getRegistration('/');
 const waiting=registration?.waiting,previous=serviceWorkers.controller;
 if(!waiting||!previous)throw Error('待機中の更新を確認できません。再度確認してください。');
 return new Promise((resolve,reject)=>{
  const channel=createChannel();let accepted=false,finished=false,timer;
  const finish=error=>{if(finished)return;finished=true;clearTimeout(timer);serviceWorkers.removeEventListener('controllerchange',changed);channel.port1.close();if(error)reject(error);else resolve();};
  const changed=()=>{if(accepted&&serviceWorkers.controller===waiting)finish();};
  serviceWorkers.addEventListener('controllerchange',changed);
  channel.port1.onmessage=event=>{
   if(event.data?.type==='newlife-update-accepted'){accepted=true;changed();}
   else if(event.data?.type==='newlife-update-blocked')finish(Error('別の新生活ノートの画面が開いています。Safariの同じアプリのタブや別の起動画面を確認し、編集中なら保存してから、今使っている画面以外を閉じて「更新を再試行」を押してください。'));
   else if(event.data?.type==='newlife-update-failed')finish(Error('更新を開始できませんでした。再試行してください。'));
  };
  timer=setTimeout(()=>finish(Error('更新の切替を確認できませんでした。保存済みの状態で再試行してください。')),timeout);
  try{if(registration.waiting!==waiting)throw Error('更新版が変わりました。再試行してください。');waiting.postMessage({type:'newlife-activate-update-v1'},[channel.port2]);}catch(error){channel.port2.close();finish(error);}
 });
}
