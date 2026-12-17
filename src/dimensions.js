// Exact single lengths only. No inference from ranges, compound sizes or notes.
export function lengthMm(value,unit,{allowZero=false}={}) {
  const raw=String(value??'').normalize('NFKC').trim();
  const u=String(unit??'').normalize('NFKC').trim().toLowerCase();
  const multiplier=({mm:1,cm:10,m:1000})[u];
  if(!multiplier||!/^(?:\d{1,7}(?:\.\d{1,3})?|\.\d{1,3})$/.test(raw))return null;
  const length=Math.round(Number(raw)*multiplier*1000)/1000;
  return Number.isFinite(length)&&length<=1000000&&(allowZero?length>=0:length>0)?length:null;
}
export function measurementLength(row) {
  if(!row||row.kind!=='measurements'||row.deleted||row.data?.checked!==true)return null;
  return lengthMm(row.data.answer,row.data.unit);
}
export function clearance(row,product,unit,extra) {
  const available=measurementLength(row);
  const size=lengthMm(product,unit);
  const margin=lengthMm(extra,unit,{allowZero:true});
  if(available===null||size===null||margin===null)return null;
  const required=Math.round((size+margin)*1000)/1000;
  const difference=Math.round((available-required)*1000)/1000;
  return {available,required,difference};
}
