import {normalizeOrder} from './layout-preferences.js';

// Local, reversible opt-in. No shared records or demo/home/nav settings.
const validUid=uid=>typeof uid==='string'&&uid.trim().length>0;
const key=uid=>'newlife-living-layout-v1:'+uid;
export function normalizeLivingPreference(value,entries){
 const keys=entries.map(c=>c.id),valid=typeof value?.enabled==='boolean'&&Array.isArray(value.order)&&Array.isArray(value.visible);
 if(!valid)return {enabled:false,order:keys,visible:keys};
 const known=new Set(value.order),fresh=entries.filter(c=>!known.has(c.id)&&!c.planned).map(c=>c.id);
 return {enabled:value.enabled,order:normalizeOrder(value.order,entries.map(c=>[c.id,c.name])),visible:[...new Set([...value.visible.filter(k=>keys.includes(k)),...fresh])]};
}
export function readLivingPreference(uid,entries,storage){
 if(!validUid(uid))return normalizeLivingPreference(null,entries);
 try{return normalizeLivingPreference(JSON.parse((storage??globalThis.localStorage).getItem(key(uid))),entries)}
 catch{return normalizeLivingPreference(null,entries)}
}
export function writeLivingPreference(uid,value,entries,storage){
 if(!validUid(uid)||typeof value?.enabled!=='boolean'||!Array.isArray(value.order)||!Array.isArray(value.visible))return false;
 try{
  const target=storage??globalThis.localStorage,serialized=JSON.stringify(normalizeLivingPreference(value,entries));
  target.setItem(key(uid),serialized);
  return target.getItem(key(uid))===serialized;
 }catch{return false}
}
