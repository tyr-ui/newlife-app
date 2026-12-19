// A presentation-only check. Never infer a memo from an old unclassified price
// or a contract/link field. Those records keep the full living-info editor.
export function isPlainGuideMemo(data){
 return Boolean(data&&data.costBasis==='集計対象外'&&
  [undefined,null,''].includes(data.amount)&&
  !Object.hasOwn(data,'contractInfo')&&!Object.hasOwn(data,'ledgerFixedCostLink'));
}
