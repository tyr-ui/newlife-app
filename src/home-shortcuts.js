// Home shortcut tiles: per-device, per-user display preference only.
// No shared records are created or changed by editing these.
export const homeShortcutIds=['housing','goods','chores','fixed','contracts','contacts','notebook','counters','memo','preparation','money'];
const defaultVisible=['housing','goods','chores','fixed','contracts','contacts'];
const key=uid=>'newlife-home-shortcuts-v1:'+uid;
export function normalizeHomeShortcuts(value){
 const unique=values=>Array.isArray(values)?[...new Set(values.filter(id=>homeShortcutIds.includes(id)))]:[];
 const order=unique(value?.order);
 const visible=Array.isArray(value?.visible)?unique(value.visible):[...defaultVisible];
 return {order:[...order,...homeShortcutIds.filter(id=>!order.includes(id))],visible};
}
export function readHomeShortcuts(uid,storage){
 if(typeof uid!=='string'||!uid.trim())return normalizeHomeShortcuts(null);
 try{const saved=JSON.parse((storage??globalThis.localStorage).getItem(key(uid)));return normalizeHomeShortcuts(saved)}catch{return normalizeHomeShortcuts(null)}
}
export function writeHomeShortcuts(uid,value,storage){
 if(typeof uid!=='string'||!uid.trim())return false;
 try{const s=storage??globalThis.localStorage,v=JSON.stringify(normalizeHomeShortcuts(value));s.setItem(key(uid),v);return s.getItem(key(uid))===v}catch{return false}
}
