// Detect updates without activating or reloading. Activation requires an explicit safe UI action.
export function watchAppUpdates(serviceWorkers,onAvailable,documentRef=document){
 let stopped=false,registration,worker,notified=false,lastCheck=0,timer;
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
  // Best-effort cache cleanup signal; the worker verifies that this document
  // was served its current HTML before acting. Never block an update check.
  try { serviceWorkers.controller?.postMessage?.({type:'newlife-shell-ready-v1'}); } catch {}
  if(Date.now()-lastCheck<60*1000)return;
  lastCheck=Date.now();
  void registration.update().catch(()=>{});
 }
 void serviceWorkers.register('/sw.js').then(reg=>{
  if(stopped)return;
  registration=reg;
  registration.addEventListener('updatefound',onFound);
  onFound();
  documentRef.addEventListener('visibilitychange',check);
  // A home-screen app resumed from suspension may miss visibilitychange, and
  // a long-open screen otherwise never re-checks. Poll once a minute; the
  // network check itself stays throttled inside check().
  documentRef.addEventListener?.('pageshow',check);
  timer=setInterval(check,60*1000);timer?.unref?.();
  check();
 }).catch(()=>{});
 return ()=>{
  stopped=true;
  registration?.removeEventListener('updatefound',onFound);
  worker?.removeEventListener('statechange',onState);
  documentRef.removeEventListener('visibilitychange',check);
  documentRef.removeEventListener?.('pageshow',check);
  clearInterval(timer);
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
   else if(event.data?.type==='newlife-update-blocked')finish(Object.assign(Error('別の新生活ノートの画面が開いています。'),{code:'other-clients'}));
   else if(event.data?.type==='newlife-update-capacity')finish(Error('旧版を使用中の画面を保護するため、更新を保留しました。入力を保存し、新生活ノートの画面をすべて閉じてから開き直してください。'));
   else if(event.data?.type==='newlife-update-failed')finish(Error('更新を開始できませんでした。再試行してください。'));
  };
  timer=setTimeout(()=>finish(Error('更新の切替を確認できませんでした。保存済みの状態で再試行してください。')),timeout);
  try{if(registration.waiting!==waiting)throw Error('更新版が変わりました。再試行してください。');waiting.postMessage({type:'newlife-activate-update-v1'},[channel.port2]);}catch(error){channel.port2.close();finish(error);}
 });
}

// Keep the worker's authoritative refusal. Retrying requires a fresh explicit click,
// but never asks the same native confirmation again after a known multi-window refusal.
export function appUpdateFailure(error){
 if(error?.code==='other-clients')return {blocked:true,message:'別の新生活ノートの画面が開いています。Safariのタブやホーム画面から開いたアプリを確認し、別の画面の入力を保存してから閉じてください。この画面は開いたままで大丈夫です。'};
 return {blocked:false,message:error instanceof Error?error.message:'更新できませんでした。'};
}
export function appUpdateAction(failure){
 return failure?.blocked?{label:'別の画面を閉じたので再試行',needsConfirmation:false}:{label:'今すぐ更新',needsConfirmation:true};
}
