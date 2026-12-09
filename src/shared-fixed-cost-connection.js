// Separate ledger session; never copy tokens/UIDs from the notebook project.
import {initializeApp,deleteApp} from 'firebase/app';
import {GoogleAuthProvider,initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,signInWithPopup,signOut,onAuthStateChanged} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,collection,doc,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {sharedFixedCostStore} from '../experiments/shared-fixed-cost-edit.js';

import {boundedLedgerRead} from './shared-fixed-cost-timeout.js';
import {sharedFixedCostMode} from './shared-fixed-cost-mode.js';
// The fixture may exercise editing; the production connection exposes only reads at this stage.
export const sharedCostsEnabled=sharedFixedCostMode!=='disabled'&&Boolean(import.meta.env.VITE_LEDGER_API_KEY&&import.meta.env.VITE_LEDGER_APP_ID);
export const sharedCostsReadOnly=sharedFixedCostMode!=='edit';
export async function connectSharedFixedCosts({email,onInvalidated,onProgress=()=>{}}){
 const config={apiKey:import.meta.env.VITE_LEDGER_API_KEY,appId:import.meta.env.VITE_LEDGER_APP_ID,projectId:'futarikakeibo-f281b',authDomain:'futarikakeibo-f281b.firebaseapp.com'};
 if(!sharedCostsEnabled||!config.apiKey||!/^1:934078784519:web:[a-zA-Z0-9]+$/.test(config.appId??'')||!email||typeof onInvalidated!=='function')throw Error('家計簿との接続設定を確認してください。');
 const app=initializeApp(config,'newlife-shared-fixed-costs-'+crypto.randomUUID());
 let auth,stop,closed=false;
 async function close(){
  if(closed)return;closed=true;stop?.();
  try{if(auth)await signOut(auth)}finally{await deleteApp(app)}
 }
 try{
  auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({login_hint:email});
  onProgress('auth');
  const {user}=await boundedLedgerRead(()=>signInWithPopup(auth,provider),45000,'ledger/auth-timeout');
  const matches=u=>u?.uid===user.uid&&u.emailVerified&&u.email?.toLowerCase()===email.toLowerCase()&&u.providerData.some(p=>p.providerId==='google.com');
  if(!matches(user))throw Error('新生活ノートと同じGoogleアカウントで接続してください。');
  const db=initializeFirestore(app,{localCache:memoryLocalCache()});
  // Confirm the existing ledger membership before exposing a session or fixed costs.
  onProgress('member');
  const membership=await boundedLedgerRead(()=>getDocFromServer(doc(db,'members',user.uid)),15000,'ledger/member-timeout');
  if(closed||!matches(auth.currentUser)||membership.metadata.fromCache||membership.metadata.hasPendingWrites||!membership.exists()||membership.data()?.enabled!==true)throw Object.assign(Error('家計簿で利用が承認されていません。'),{code:'ledger/not-member'});
  stop=onAuthStateChanged(auth,u=>{if(!closed&&!matches(u)){onInvalidated();void close().catch(()=>{})}});
  const store=sharedFixedCostStore({db,auth,collection,doc,getDocsFromServer,runTransaction,serverTimestamp,isCurrent:()=>!closed&&matches(auth.currentUser),annualEnabled:true});
  return {store:sharedCostsReadOnly?{load:store.load}:store,close};
 }catch(error){void close().catch(()=>{});throw error}
}
