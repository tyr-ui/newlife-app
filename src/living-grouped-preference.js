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
