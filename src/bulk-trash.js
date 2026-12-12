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
