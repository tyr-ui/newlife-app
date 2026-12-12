// Read-only estimate: updatedAt is the last server-confirmed record update, not an independent deletion timestamp.
export const TRASH_RETENTION_MS=30*24*60*60*1000;
export function trashUpdatedMillis(row){
 try{const value=row.updatedAt?.toMillis?.();return Number.isFinite(value)?value:null}catch{return null}
}
export function trashRetentionPreview(rows,now,timestamps){
 if(!Number.isFinite(now))throw Error('現在時刻を確認できません。');
 const result={eligible:0,retained:0,unknown:0};
 for(const row of rows){
  if(row.deleted!==true||['meta','floorplan'].includes(row.kind))continue;
  const updated=timestamps?.has(row)?timestamps.get(row):trashUpdatedMillis(row);
  if(!Number.isFinite(updated)||updated<=0||updated>now){result.unknown++;continue}
  if(now-updated>=TRASH_RETENTION_MS)result.eligible++;else result.retained++;
 }
 return result;
}
