import {sharedFixedCostMode} from '../src/shared-fixed-cost-mode.js';
const project='futarikakeibo-f281b',number='934078784519';
export function ledgerBuildEnv(config){
 if(config?.projectId!==project||config.authDomain!==project+'.firebaseapp.com'||config.messagingSenderId!==number||typeof config.appId!=='string'||!new RegExp('^1:'+number+':web:[a-f0-9]+$','i').test(config.appId)||typeof config.apiKey!=='string'||!config.apiKey.trim())throw Error('Published ledger web configuration mismatch');
 return {VITE_LEDGER_API_KEY:config.apiKey,VITE_LEDGER_APP_ID:config.appId};
}
export async function loadLedgerBuildEnv(fetcher=globalThis.fetch,mode=sharedFixedCostMode){
 if(mode==='disabled')return {VITE_LEDGER_API_KEY:'',VITE_LEDGER_APP_ID:''};
 if(!['read-only','edit'].includes(mode))throw Error('Invalid shared fixed cost mode');
 const response=await fetcher('https://futarikakeibo-f281b.web.app/__/firebase/init.json',{redirect:'error',signal:AbortSignal.timeout(20000),cache:'no-store'});
 if(!response.ok)throw Error('Published ledger web configuration unavailable');
 return ledgerBuildEnv(await response.json());
}
