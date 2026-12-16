import {normalizeLivingPreference} from './living-layout-preference.js';

// A projection for a separate grouped layout, never a rewrite of saved v1 preferences.
const aliases={wedding:'life-events',family:'life-events',floorplan:'housing',wishlist:'goods',budget:'goods'};
export function projectGroupedLivingPreference(value,previousEntries,groupedEntries){
 const defaults=normalizeLivingPreference(null,groupedEntries);
 const valid=typeof value?.enabled==='boolean'&&Array.isArray(value.order)&&Array.isArray(value.visible);
 if(!valid)return defaults;
 const previous=normalizeLivingPreference(value,previousEntries);
 const keys=new Set(groupedEntries.map(c=>c.id));
 const map=id=>!keys.has(id)&&Object.hasOwn(aliases,id)&&keys.has(aliases[id])?aliases[id]:id;
 // Earliest constituent determines position; any visible constituent keeps its merged entry reachable.
 const order=[...new Set(previous.order.map(map).filter(id=>keys.has(id)))];
 const visible=[...new Set(previous.visible.map(map).filter(id=>keys.has(id)))];
 return normalizeLivingPreference({enabled:previous.enabled,order,visible},groupedEntries);
}

const validUid=uid=>typeof uid==='string'&&uid.trim().length>0;
const groupedKey=uid=>'newlife-living-grouped-v1:'+uid;
const validPreference=value=>typeof value?.enabled==='boolean'&&Array.isArray(value.order)&&Array.isArray(value.visible);
const validState=value=>typeof value?.active==='boolean'&&validPreference(value.preference);

// Turning off the trial does not discard either layout.
export function readGroupedLivingState(uid,previousEntries,groupedEntries,storage,defaultVisible){
 const fallback=(legacy,active=false)=>({active,preference:validPreference(legacy)||!Array.isArray(defaultVisible)?projectGroupedLivingPreference(legacy,previousEntries,groupedEntries):normalizeLivingPreference({enabled:false,order:groupedEntries.map(c=>c.id),visible:defaultVisible},groupedEntries)});
 if(!validUid(uid))return fallback(null);
 try{
  const target=storage??globalThis.localStorage;
  let legacy=null;
  try{legacy=JSON.parse(target.getItem('newlife-living-layout-v1:'+uid))}catch{}
  const raw=target.getItem(groupedKey(uid));
  if(raw===null)return fallback(legacy,true);
  let stored=null;try{stored=JSON.parse(raw)}catch{}
  return validState(stored)?{active:stored.active,preference:normalizeLivingPreference(stored.preference,groupedEntries)}:fallback(legacy);
 }catch{return fallback(null)}
}
export function writeGroupedLivingState(uid,value,groupedEntries,storage){
 if(!validUid(uid)||!validState(value))return false;
 try{
  const target=storage??globalThis.localStorage,key=groupedKey(uid);
  const serialized=JSON.stringify({active:value.active,preference:normalizeLivingPreference(value.preference,groupedEntries)});
  target.setItem(key,serialized);
  return target.getItem(key)===serialized;
 }catch{return false}
}
