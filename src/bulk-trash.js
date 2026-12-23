// Trash is reversible; never remove physical documents. Require exact revisions
// for every selected record and apply through the existing atomic save transaction.
export function bulkTrashChanges(rows,selected){
 if(!Array.isArray(selected)||!selected.length||selected.length>50)throw Error('一度に1〜50件を選択してください。');
 const keys=new Set(),byKey=new Map(rows.map(row=>[row.key,row]));
 return selected.map(({key,revision})=>{
  const row=byKey.get(key);
  if(keys.has(key)||!row||row.deleted||row.revision!==revision||['meta','floorplan'].includes(row.kind))throw Error('選択した項目が更新されています。選択し直してください。');
  keys.add(key);return {record:{...row,deleted:true},revision};
 });
}
// Immediate undo of a bulk trash move. `receipt` holds the pre-move revision of
// every moved record; only records still deleted at exactly revision+1 (nobody
// touched them since the move) may come back. Anything else — edited, restored
// elsewhere, or missing — stays as it is and is only counted, so a concurrent
// edit by the other person is never overwritten by the undo. The caller applies
// `changes` through the same atomic saveBatch transaction, which re-checks every
// revision server-side; a race after this plan aborts the whole undo instead of
// restoring a stale subset.
export function bulkTrashUndoPlan(rows,receipt){
 const byKey=new Map(rows.map(row=>[row.key,row])),changes=[];
 let stale=0;
 for(const {key,revision} of receipt){
  const row=byKey.get(key);
  if(row&&row.deleted===true&&row.revision===revision+1&&!['meta','floorplan'].includes(row.kind))changes.push({record:{...row,deleted:false},revision:row.revision});
  else stale++;
 }
 return {changes,ready:changes.length,stale};
}
