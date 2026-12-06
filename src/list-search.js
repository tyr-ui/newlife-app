export const normalizeSearch=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ja');
export const searchTerms=normalized=>normalized.split(/\s+/).filter(Boolean);

// Cache normalized fields only for the lifetime of this list. New data
// objects or a renamed category get fresh search keys; unused rows are weakly held.
export function createListSearchMatcher(){
  const fieldsByData=new WeakMap();
  return (data,category,terms)=>{
    if(!terms.length)return true;
    let entry=fieldsByData.get(data);
    if(!entry||entry.category!==category){
      const fields=[category,...Object.values(data)]
        .filter(value=>typeof value==='string'||Array.isArray(value))
        .map(value=>normalizeSearch(typeof value==='string'?value:JSON.stringify(value)));
      entry={category,fields};fieldsByData.set(data,entry);
    }
    return terms.every(term=>entry.fields.some(value=>value.includes(term)));
  };
}
