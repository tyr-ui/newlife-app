import {tables} from './schema.js';
// Restore the exact selected revisions in a single existing store transaction.
export function bulkRestoreChanges(rows,selection){
 if(!Array.isArray(selection)||selection.length<1||selection.length>50)throw Error('一度に1〜50件を選択してください。');
 const seen=new Set(),byKey=new Map(rows.map(row=>[row.key,row]));
 return selection.map(({key,revision})=>{
  const row=byKey.get(key);
  if(seen.has(key)||!row||row.deleted!==true||!Object.hasOwn(tables,row.kind)||!Number.isSafeInteger(revision)||revision<1||row.revision!==revision)throw Error('選択した項目が更新されています。選択し直してください。');
  seen.add(key);return {record:{...row,deleted:false},revision};
 });
}
