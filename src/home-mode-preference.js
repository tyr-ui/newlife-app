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
 try{const raw=(storage??globalThis.localStorage).getItem(themeKey(uid));return raw===null||raw==='system'?'system':raw==='dark'?'dark':'light'}catch{return 'light'}
}
export function writeLiveTheme(uid,theme,storage){
 if(!validUid(uid)||!['light','dark','system'].includes(theme))return false;
 try{const target=storage??globalThis.localStorage;target.setItem(themeKey(uid),theme);return target.getItem(themeKey(uid))===theme}catch{return false}
}

// Only an explicit manual selection overrides the local OS setting.
export const resolveLiveTheme=(preference,systemDark)=>preference==='dark'||preference==='system'&&systemDark?'dark':'light';
const systemQuery='(prefers-color-scheme: dark)';
export function readSystemDark(matchMedia=globalThis.matchMedia?.bind(globalThis)){
 try{return Boolean(matchMedia?.(systemQuery)?.matches)}catch{return false}
}
export function watchSystemTheme(onChange,matchMedia=globalThis.matchMedia?.bind(globalThis)){
 let media;
 try{media=matchMedia?.(systemQuery)}catch{}
 if(!media)return ()=>{};
 const update=()=>onChange(Boolean(media.matches));
 if(typeof media.addEventListener==='function'&&typeof media.removeEventListener==='function'){
  media.addEventListener('change',update);update();return ()=>media.removeEventListener('change',update);
 }
 // Older Safari exposes MediaQueryList.addListener instead.
 if(typeof media.addListener==='function'&&typeof media.removeListener==='function'){
  media.addListener(update);update();return ()=>media.removeListener(update);
 }
 update();return ()=>{};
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
