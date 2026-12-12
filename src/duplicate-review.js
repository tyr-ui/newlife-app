import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';

const nameOf=row=>String(row.data[tables[row.kind].title]??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
const fingerprint=row=>JSON.stringify(stable(Object.fromEntries(Object.entries(row.data).filter(([key])=>key!=='id'))));
// These are related subjects, not assertions that any record is redundant.
const subjects=[
 ['洗濯機の設置・給排水',/洗濯機|洗濯パン|防水パン/,/置[き]?場|設置|内寸|寸法|採寸|蛇口|給水|給排水|排水|高さ|室内|屋外|アース|開[き閉]|ふた|かさ上げ|マット/],
 ['冷蔵庫の設置',/冷蔵庫/,/置[き]?場|設置|幅|奥行|高さ|寸法|採寸|放熱|扉/],
 ['窓・カーテン',/窓|カーテン/,/幅|丈|寸法|採寸|サイズ|レール|枚数/],
 ['搬入経路・駐停車',/搬入|玄関|廊下|共用部|エレベーター|駐停車/,/搬入|開口|幅|採寸|寸法|駐停車|養生|制限/],
 ['通信回線・接続設備',/ネット|wi-fi|wifi|lan|回線|配線|ルーター|onu|モデム/i,/方式|接続|配線|回線|契約|機器|端子|貸与|費用|速度|開通|ルーター/i],
 ['照明・エアコン',/照明|エアコン/,/備付|有無|設置|故障|動作|シーリング|確認/],
 ['コンロ・調理設備',/コンロ/,/種類|口数|ガス|備付|確認/],
 ['鍵の受領・引渡し',/鍵/,/受領|受取|受け取|引渡|引き渡|日時|日・時間/],
 ['入居時の傷・汚れ',/傷|汚れ|不具合/,/入居|既設|写真|記録|清掃|クリーニング/],
 ['住所変更・郵便転送',/住所変更|転出届|転入届|転居届|郵便|転送/,/変更|転出|転入|転居|転送/],
 ['ごみ出し・袋',/ゴミ|ごみ/,/袋|出し|分別|収集/],
];
export function duplicateReview(rows){
 const eligible=rows.filter(row=>!row.deleted&&row.kind!=='meta'&&Object.hasOwn(tables,row.kind)&&row.data&&nameOf(row)&&!(row.kind==='questions'&&row.data.to===feedbackMarker));
 const groups=[],used=new Set(),byExact=new Map(),byName=new Map();
 const add=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row)};
 for(const row of eligible){add(byExact,row.kind+'\\0'+fingerprint(row),row);add(byName,nameOf(row),row)}
 function group(type,label,items){groups.push({type,label,items});for(const row of items)used.add(row.key)}
 for(const items of byExact.values())if(items.length>1)group('exact','同一内容：'+String(items[0].data[tables[items[0].kind].title]),items);
 // An exact candidate is displayed only in its strongest group.
 for(const items of byName.values()){
  const rest=items.filter(row=>!used.has(row.key));
  if(rest.length>1)group('related','同名：'+String(rest[0].data[tables[rest[0].kind].title]),rest);
 }
 for(const [label,subject,detail] of subjects){
  const items=eligible.filter(row=>!used.has(row.key)&&subject.test(nameOf(row))&&detail.test(nameOf(row)));
  if(items.length>1&&new Set(items.map(row=>row.kind)).size>1)group('related',label,items);
 }
 return {scanned:eligible.length,groups,matched:used.size};
}
