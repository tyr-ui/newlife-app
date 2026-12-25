// Each entry maps to an already implemented screen. No new shared records.
export const liveNavEntries=[['home','⌂','ホーム'],['actions','☷','ToDo'],['quick-add','＋','記録'],['other','▦','メモ'],['items','▤','購入品'],['money','¥','購入予算'],['guides','▧','固定費'],['chores','✓','家事'],['contacts','☎','連絡先'],['preparation','☷','引っ越し準備']];
export const fixedNavKeys=['home','other'];
const defaultKeys=['home','actions','quick-add','other'];
const key=uid=>'newlife-live-nav-v1:'+uid;
export function normalizeLiveNav(value,entries=liveNavEntries){
 const keys=entries.map(e=>e[0]),unique=values=>Array.isArray(values)?[...new Set(values.filter(k=>keys.includes(k)))]:[];
 const order=unique(value?.order),visible=Array.isArray(value?.visible)?unique(value.visible):defaultKeys.filter(k=>keys.includes(k));
 return {order:[...order,...keys.filter(k=>!order.includes(k))],visible:[...new Set([...visible,...fixedNavKeys.filter(k=>keys.includes(k))])]};
}
export function visibleLiveNav(value,entries=liveNavEntries){const n=normalizeLiveNav(value,entries);return n.order.filter(k=>n.visible.includes(k)).map(k=>entries.find(e=>e[0]===k));}
export function defaultLiveNav(splitHome=false){return normalizeLiveNav(splitHome?{order:['home','other','actions','quick-add']}:null)}
export function readLiveNav(uid,storage,splitHome=false){if(typeof uid!=='string'||!uid.trim())return defaultLiveNav(splitHome);try{const saved=JSON.parse((storage??globalThis.localStorage).getItem(key(uid)));return saved?normalizeLiveNav(saved):defaultLiveNav(splitHome)}catch{return defaultLiveNav(splitHome)}}
export function writeLiveNav(uid,value,storage){if(typeof uid!=='string'||!uid.trim())return false;try{const s=storage??globalThis.localStorage,v=JSON.stringify(normalizeLiveNav(value));s.setItem(key(uid),v);return s.getItem(key(uid))===v}catch{return false}}

// Standard screen ownership. Retired screens and unknown screens have no selected tab.
const standardScreenOwners=Object.freeze({home:'home',menu:'other',items:'other',money:'other',guides:'other',contacts:'other',floorplan:'other',measurements:'other',preparation:'other',chores:'other',counters:'other',notebook:'other',actions:'actions',tasks:'actions',questions:'actions',settings:null,feedback:null,delivery:null,network:null});
export function standardNavForScreen(screen){return Object.hasOwn(standardScreenOwners,screen)?standardScreenOwners[screen]:null;}

// A stale direct request for a retired screen has an explicit safe destination.
export function retiredStandardDestination(screen){return ['delivery','network'].includes(screen)?{screen:'settings',notice:'この機能は廃止されました。設定の「廃止した記録の整理」で旧記録を確認できます。'}:null;}
