import {pack,validDay,wishlistDraft} from './model.js';
const ids=['housing','goods','finance','food','chores','actions','contracts','wedding','health','learning','travel','family'];
export const typesFor=id=>!ids.includes(id)?[]:id==='goods'?['wish','purchase','task','memo']:['finance','contracts'].includes(id)?['memo','task','fixed']:['task','memo'];
export const typeLabels={task:'ToDo',memo:'共有メモ',wish:'ほしい物',purchase:'購入予定',fixed:'固定費の見積もり'};
// Accept pasted amounts in Japanese notation without treating ambiguous grouping as a number.
export function normalizeQuickAmount(value){
 const text=String(value??'').normalize('NFKC').trim().replace(/円$/,'').trim();
 if(!text)return '';
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text))throw Error('金額は整数で入力してください（例：12,000円）。');
 const digits=text.replaceAll(',',''),n=Number(digits);
 if(!Number.isSafeInteger(n)||n>1_000_000_000)throw Error('金額は0〜10億円で入力してください。');
 return String(n);
}
export function quickRecord({category,categoryName,title,type,day='',amount='',cycle='monthly',id}){
 const name=String(title??'').trim();
 if(!name||name.length>200)throw Error('タイトルを1〜200文字で入力してください。');
 if(!typesFor(category).includes(type)||typeof categoryName!=='string'||!categoryName.trim()||categoryName.length>80)throw Error('カテゴリと種別を選択してください。');
 if(typeof id!=='string'||!id)throw Error('識別子がありません。');
 if(type==='task'&&day&&!validDay(day))throw Error('期限の日付を確認してください。');
 const priced=['wish','purchase','fixed'].includes(type);
 const normalized=priced?normalizeQuickAmount(amount):'';
 const price=normalized===''?null:Number(normalized);
 let record;
 if(type==='task')record={kind:'tasks',data:{id,title:name,stage:categoryName,dailyTask:true,status:'未着手',completed:false,...(day?{due:day}:{})}};
 else if(type==='memo')record={kind:'guides',data:{id,title:name,topic:categoryName,costBasis:'集計対象外'}};
 else if(type==='fixed'){
  if(!['monthly','annual'].includes(cycle))throw Error('繰り返しを選択してください。');
  record={kind:'guides',data:{id,title:name,topic:categoryName,amount:price,costBasis:cycle==='monthly'?'月額固定費（見込み）':'年額固定費（見込み）'}};
 }else{
  const data={id,name,category:categoryName,qty:1,estimatedPrice:price};
  record={kind:'items',data:type==='wish'?wishlistDraft(data):{...data,status:'検討中',purchasePlanned:true,owned:false,completed:false}};
 }
 pack(record);return record;
}
