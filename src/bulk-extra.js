import {validDay,safeUrl} from './model.js';
import {lengthMm} from './dimensions.js';

export const extraKinds=['tasks','measurements','delivery','guides'];
export const extraFields={
  tasks:['name','stage','phase','assignee','due','contact','detail'],
  measurements:['name','area','answer','unit','when','impact','notes'],
  delivery:['name','method','date','location','condition','cost','notes'],
  guides:['name','topic','detail','url','amount'],
};
const norm=v=>String(v??'').normalize('NFKC').trim();
const one=(values,label)=>{const matches=values(label);return matches.length===1?matches[0]:''};
function dateValue(value){
  const s=norm(value);
  const m=/^(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})日?$/.exec(s);
  if(!m)return '';
  const date=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  return validDay(date)?date:'';
}
function moneyValue(value){
  const s=norm(value);
  const m=/^(?:¥\s*)?(\d+|\d{1,3}(?:,\d{3})+)(?:\s*円)?$/.exec(s);
  if(!m)return '';
  const n=Number(m[1].replaceAll(',',''));
  return Number.isSafeInteger(n)&&n>=0&&n<=1000000000?String(n):'';
}
export function extraData(kind,name,values){
  const take=label=>one(values,label);
  if(kind==='tasks')return {name,stage:take('分類'),phase:take('時期'),assignee:take('担当'),due:dateValue(take('固定の期限|期限')),contact:take('窓口'),detail:take('メモ|備考')};
  if(kind==='delivery')return {name,method:take('受取方法'),date:dateValue(take('配送日|日付')),location:take('場所'),condition:take('受取条件'),cost:moneyValue(take('配送料')),notes:take('メモ|備考')};
  if(kind==='guides')return {name,topic:take('分類'),detail:take('詳細|メモ'),url:take('URL'),amount:moneyValue(take('金額'))};
  let answer=take('採寸結果'),unit=take('単位');
  if(values('採寸結果').length!==1||values('単位').length>1)return {name,area:take('場所'),answer:'',unit:'',when:take('測る時期'),impact:take('搬入・設置の確認事項'),notes:take('メモ|備考')};
  const pair=/^(\d{1,7}(?:\.\d{1,3})?)\s*(mm|cm|m)$/i.exec(norm(answer));
  if(pair&&(!unit||norm(unit).toLowerCase()===pair[2].toLowerCase())){answer=pair[1];unit=pair[2].toLowerCase()}
  if(unit)unit=norm(unit).toLowerCase();
  return {name,area:take('場所'),answer,unit,when:take('測る時期'),impact:take('搬入・設置の確認事項'),notes:take('メモ|備考')};
}
export function validateExtra(kind,data){
  if(kind==='tasks'&&data.due&&!validDay(data.due))throw Error('期限は年月日が確定した YYYY-MM-DD で入力してください。');
  if(kind==='delivery'&&data.date&&!validDay(data.date))throw Error('配送日は年月日が確定した YYYY-MM-DD で入力してください。');
  if(kind==='guides'&&data.url&&!safeUrl(data.url))throw Error('URLを確認してください。');
  const key=kind==='delivery'?'cost':kind==='guides'?'amount':null;
  if(key&&data[key]&&(!/^\d+$/.test(data[key])||Number(data[key])>1000000000))throw Error('金額は0以上10億円以下の整数で入力してください。');
  if(kind==='measurements'&&lengthMm(data.answer,data.unit)===null)throw Error('採寸結果は単一の正の数値と mm・cm・m を入力してください。');
}
// Extra kinds only fill blanks. Never modify completion or existing dimensions.
export function extraPatch(kind,data,row){
  if(row&&(kind==='tasks'&&(row.data.completed===true||row.data.status==='完了')||
    kind==='measurements'&&(row.data.checked===true||['搬入可','要調整'].includes(row.data.carryIn))||
    kind==='delivery'&&!['','未定'].includes(row.data.status??'')))return {blocked:'確認済み・完了済みの項目を保護'};
  const patch={};
  for(const key of extraFields[kind]){
    if(key==='name'||!data[key])continue;
    if(kind==='measurements'&&['answer','unit'].includes(key))continue;
    if(((kind==='tasks'&&key==='due')||(kind==='delivery'&&key==='date'))&&row?.data.dueOffsetDays!=null&&row.data.dueOffsetDays!=='')continue;
    if(!norm(row?.data[key]))patch[key]=['cost','amount'].includes(key)?Number(data[key]):data[key];
  }
  if(kind==='measurements'&&!norm(row?.data.answer)&&!norm(row?.data.unit)){
    patch.answer=data.answer;patch.unit=data.unit;
  }
  // A prefilled unit alone can be kept if it matches the candidate unit.
  else if(kind==='measurements'&&!norm(row?.data.answer)&&norm(row?.data.unit).toLowerCase()===data.unit)patch.answer=data.answer;
  if(row&&!Object.keys(patch).length)return {blocked:'既存の入力を保護（補完できる空欄なし）'};
  return {patch,action:row?'fill':'create',kept:[]};
}
export function newExtra(kind,id,data,patch){
  return {id,[kind==='delivery'?'target':'title']:data.name,...patch,...(kind==='tasks'?{status:'未着手',completed:false}:kind==='measurements'?{checked:false,carryIn:'確認待ち'}:kind==='delivery'?{status:'未定'}:{})};
}
