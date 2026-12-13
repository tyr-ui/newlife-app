import {pack} from './model.js';

// The original remains recoverable in the trash. Both writes use the existing
// transaction and revision checks; a destination collision rejects the move.
export function measurementTransfer(row){
 if(row?.kind!=='measurements'||row.deleted||!Number.isSafeInteger(row.revision)||row.revision<1)throw Error('最新の採寸項目を開き直してください。');
 const data=row.data;
 if(!data?.title?.trim())throw Error('採寸箇所を入力して保存してください。');
 const original=pack(row);
 if(row.key!==original.key)throw Error('採寸項目のIDが一致しません。');
 const context=[['場所',data.area],['搬入判定',data.carryIn],['メモ',data.notes]].filter(([,v])=>typeof v==='string'&&v.trim()).map(([label,v])=>label+'：'+v).join(' ／ ');
 const answer=[data.answer,data.unit].filter((v,i)=>typeof v==='string'&&v.trim()&&(i===0||data.answer?.trim())).join(' ');
 // Preserve source-specific and unknown fields, while mapping visible question fields.
 // A pre-existing question-only field is ambiguous: never overwrite it silently.
 if(['to','current'].some(k=>Object.hasOwn(data,k)&&data[k]!=null&&data[k]!==''))throw Error('確認事項の追加情報が既にあります。内容を確認してください。');
 const target={kind:'questions',data:{...data,to:'',current:context,answer,checked:data.checked===true}};
 pack(target);
 return [{record:target,revision:0},{record:{...row,deleted:true},revision:row.revision}];
}
