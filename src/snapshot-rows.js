// One reader per live subscription. The server snapshot still controls
// ordering and whether rows disappeared; nothing is persisted across sessions.
export function createSnapshotRowsReader(decode){
  let rows=null,byKey=new Map();
  return snapshot=>{
    try{
      const changed=rows===null?null:new Set(snapshot.docChanges({includeMetadataChanges:false}).map(({doc})=>doc.id));
      if(changed?.size===0)return rows;
      const nextByKey=new Map();
      const nextRows=snapshot.docs.map(entry=>{
        const row=changed&&!changed.has(entry.id)&&byKey.has(entry.id)?byKey.get(entry.id):decode(entry.id,entry.data());
        nextByKey.set(entry.id,row);
        return row;
      });
      rows=nextRows;byKey=nextByKey;return rows;
    }catch(issue){
      // An invalid document must not leave a partially trusted cache. The next
      // event must be checked against its full content, even if metadata-only.
      rows=null;byKey=new Map();throw issue;
    }
  };
}
