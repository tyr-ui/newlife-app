// Device-local defaults for the signed-in notebook; explicit choices remain authoritative. Never modifies layout order,
// shared records, or a demo's URL parameters. Unknown values fail closed to legacy.
const key=uid=>'newlife-home-mode-v1:'+uid;
const themeKey=uid=>'newlife-live-theme-v1:'+uid;
const validUid=uid=>typeof uid==='string'&&uid.trim().length>0;
const validMode=mode=>['legacy','portal','split'].includes(mode);

export function readHomeMode(uid,storage){
 if(!validUid(uid))return 'legacy';
 try{
  const mode=(storage??globalThis.localStorage).getItem(key(uid));
  return mode===null?'split':validMode(mode)?mode:'legacy';
 }catch{return 'legacy'}
}

export function writeHomeMode(uid,mode,storage){
 if(!validUid(uid)||!validMode(mode))return false;
 try{
  const target=storage??globalThis.localStorage;
  target.setItem(key(uid),mode);
  return target.getItem(key(uid))===mode;
 }catch{return false}
}

export function readLiveTheme(uid,storage){
 if(!validUid(uid))return 'light';
 try{return (storage??globalThis.localStorage).getItem(themeKey(uid))==='dark'?'dark':'light'}catch{return 'light'}
}
export function writeLiveTheme(uid,theme,storage){
 if(!validUid(uid)||!['light','dark'].includes(theme))return false;
 try{const target=storage??globalThis.localStorage;target.setItem(themeKey(uid),theme);return target.getItem(themeKey(uid))===theme}catch{return false}
}

// Independent preference inside split mode; only a missing key defaults to daily.
const dailyHomeKey=uid=>'newlife-daily-home-v1:'+uid;
export function readDailyHome(uid,storage){
 if(!validUid(uid))return false;
 try{const value=(storage??globalThis.localStorage).getItem(dailyHomeKey(uid));return value===null||value==='daily'}catch{return false}
}
export function writeDailyHome(uid,enabled,storage){
 if(!validUid(uid)||typeof enabled!=='boolean')return false;
 try{const target=storage??globalThis.localStorage,value=enabled?'daily':'standard';target.setItem(dailyHomeKey(uid),value);return target.getItem(dailyHomeKey(uid))===value}catch{return false}
}
