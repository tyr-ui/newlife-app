// Home shortcut tiles: per-device, per-user display preference only.
// No shared records are created or changed by editing these.
//
// Default-following rule: the stored entry is written only by an explicit
// edit (toggle/move in the editor), never automatically. So a device with
// no stored entry has not customized anything and follows defaultVisible,
// while a device with a stored entry keeps its own visible/order exactly,
// even if it happens to match a previous default. Changing defaultVisible
// therefore never overwrites an explicit choice.
//
// Default set (6 tiles = 3 columns x 2 rows, so the home height is
// unchanged at 320/390px): the notebook (連絡帳) is in, contacts (連絡先)
// is out. The notebook is the two-person daily channel and the home only
// surfaces it when something is unread/unhandled, so at zero it had no
// home entry to start from. Contacts is low-frequency reference material
// and stays reachable from the living directory, the record dialog, and
// this editor (listed right after the notebook). Memo already has a
// bottom tab and the calendar is in the record dialog/directory, so
// neither needs a default tile; both remain addable here.
export const homeShortcutIds=['housing','goods','chores','fixed','contracts','notebook','contacts','counters','memo','preparation','money'];
const defaultVisible=['housing','goods','chores','fixed','contracts','notebook'];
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
