export const defaultTabs=[['home','⌂','ホーム'],['items','▤','買い物'],['chores','✓','家事'],['guides','▤','生活情報'],['other','⋯','その他']];
export const homeSections=[['move','入居日'],['upcoming','期限のある予定'],['budget','買い物予算'],['purchase','買い物の確認'],['progress','準備の進み具合'],['chores','定期家事・メンテナンス'],['living','毎月の生活固定費']];
export function normalizeOrder(value,entries){
 const keys=entries.map(([key])=>key);
 const known=Array.isArray(value)?[...new Set(value.filter(key=>keys.includes(key)))]:[];
 return [...known,...keys.filter(key=>!known.includes(key))];
}
export function normalizeLayout(value){
 return {tabs:normalizeOrder(value?.tabs,defaultTabs),home:normalizeOrder(value?.home,homeSections)};
}
export function moveItem(order,key,direction){
 const index=order.indexOf(key),next=index+direction;
 if(index<0||next<0||next>=order.length||Math.abs(direction)!==1)return order;
 const result=[...order];
 [result[index],result[next]]=[result[next],result[index]];
 return result;
}
const storageKey=uid=>'newlife-layout-v1:'+uid;
export function readLayout(uid){
 try{return normalizeLayout(JSON.parse(localStorage.getItem(storageKey(uid))))}catch{return normalizeLayout(null)}
}
export function writeLayout(uid,layout){
 try{localStorage.setItem(storageKey(uid),JSON.stringify(normalizeLayout(layout)));return true}catch{return false}
}
