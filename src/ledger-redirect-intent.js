// Only an intent marker crosses the redirect. Never persist the provider credential.
const key='newlife-ledger-reauth-v1';
const invalid=()=>Object.assign(Error('Ledger reauthentication did not complete'),{code:'ledger/redirect-invalid'});
export function ledgerRedirectIntent(storage,now=()=>Date.now()){
 let pending=null;
 function clear(){pending=null;try{storage.removeItem(key)}catch{}}
 function begin(uid){clear();if(typeof uid!=='string'||!uid)throw invalid();storage.setItem(key,JSON.stringify({uid,at:now()}))}
 function takeIntent(){
  let raw;try{raw=storage.getItem(key);storage.removeItem(key)}catch{return null}
  if(!raw)return null;
  try{const v=JSON.parse(raw);const age=now()-v.at;return typeof v.uid==='string'&&v.uid&&Number.isFinite(age)&&age>=0&&age<=600000?v:null}catch{return null}
 }
 function complete(intent,result,credential,currentUid){
  pending=null;
  if(!intent||result?.operationType!=='reauthenticate'||!result.user?.emailVerified||result.user.uid!==intent.uid||currentUid!==intent.uid||credential?.providerId!=='google.com'||typeof credential.idToken!=='string'||!credential.idToken)throw invalid();
  pending={uid:intent.uid,idToken:credential.idToken,at:now()};return intent.uid;
 }
 function discardUnless(uid){if(pending&&pending.uid!==uid)pending=null}
 function takeCredential(uid){
  const p=pending;pending=null;
  const age=p?now()-p.at:Infinity;
  if(!p||p.uid!==uid||age<0||age>120000)throw invalid();
  return p.idToken;
 }
 return {begin,takeIntent,complete,takeCredential,clear,discardUnless};
}
