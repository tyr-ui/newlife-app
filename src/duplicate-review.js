import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import {allowsDeliveryRouteMatch} from './entry-measurement-subject.js';

const nameOf=row=>String(row.data[tables[row.kind].title]??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
// Firestore revision/updatedAt/updatedBy are envelope metadata (unpack in model.js), not data.
// Retain all data fields, including unknown timestamps that could be event history.
const fingerprint=row=>JSON.stringify(stable(Object.fromEntries(Object.entries(row.data).filter(([key])=>key!=='id'))));
// These are related subjects, not assertions that any record is redundant.
const subjects=[
 ['洗濯機の設置・給排水',/洗濯機|洗濯パン|防水パン/,/置[き]?場|設置|内寸|寸法|採寸|蛇口|給水|給排水|排水|高さ|室内|屋外|アース|開[き閉]|ふた|かさ上げ|マット/],
 ['冷蔵庫の設置',/冷蔵庫/,/置[き]?場|設置|幅|奥行|高さ|寸法|採寸|放熱|扉/],
 ['窓・カーテン',/窓|カーテン/,/幅|丈|寸法|採寸|サイズ|レール|枚数/],
 ['搬入経路・駐停車',/搬入|玄関|廊下|共用部|エレベーター|駐停車/,/搬入|開口|幅|採寸|寸法|駐停車|養生|制限/,allowsDeliveryRouteMatch],
 ['通信回線・接続設備',/ネット|wi-fi|wifi|lan|回線|配線|ルーター|onu|モデム/i,/方式|接続|配線|回線|契約|機器|端子|貸与|費用|速度|開通|ルーター/i],
 ['照明・エアコン',/照明|エアコン/,/備付|有無|設置|故障|動作|シーリング|確認/],
 ['コンロ・調理設備',/コンロ/,/種類|口数|ガス|備付|確認/],
 ['鍵の受領・引渡し',/鍵/,/受領|受取|受け取|引渡|引き渡|日時|日・時間/],
 ['入居時の傷・汚れ',/傷|汚れ|不具合/,/入居|既設|写真|記録|清掃|クリーニング/],
 ['再内見・採寸日時',/再内見|内見|立入/,/日|調整|可否|確認/],
 ['入居日・契約開始',/入居|契約開始|退去|清掃/,/日|確定|条件|終了|予定/],
 ['家賃補助',/家賃補助|住宅手当/,/条件|書類|確認|適用/],
 ['共有生活費',/生活費|共同口座|折半|共用費|共有費/,/支払|振込|運用|折半|分担/],
 ['防犯補助金',/防犯/,/助成|補助金/],
 ['住所変更・郵便転送',/住所変更|転出届|転入届|転居届|郵便|転送/,/変更|転出|転入|転居|転送/],
 ['ごみ出し・袋',/ゴミ|ごみ/,/袋|出し|分別|収集/],
];
export function duplicateReview(rows){
 const eligible=rows.filter(row=>!row.deleted&&row.kind!=='meta'&&Object.hasOwn(tables,row.kind)&&row.data&&nameOf(row)&&!(row.kind==='questions'&&row.data.to===feedbackMarker));
 const groups=[],used=new Set(),byName=new Map();
 const add=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row)};
 for(const row of eligible)add(byName,nameOf(row),row);
 function group(type,label,items,exactSubset=false){groups.push({type,label,items,exactSubset});for(const row of items)used.add(row.key)}
 // Keep a same-name cluster together even when only some rows match exactly.
 for(const items of byName.values()){
  if(items.length<2)continue;
  const fingerprints=items.map(row=>row.kind+'\\0'+fingerprint(row));
  const size=new Set(fingerprints).size;
  const allExact=size===1;
  group(allExact?'exact':'related',(allExact?'同一内容：':'同名：')+String(items[0].data[tables[items[0].kind].title]),items,!allExact&&size<items.length);
 }
 for(const [label,subject,detail,allowsTitle] of subjects){
  const items=eligible.filter(row=>!used.has(row.key)&&(!allowsTitle||allowsTitle(nameOf(row),String(row.data.area??'').normalize('NFKC')))&&subject.test(nameOf(row)+' '+String(row.data.area??'').normalize('NFKC'))&&detail.test(nameOf(row)));
  if(items.length>1&&new Set(items.map(row=>row.kind)).size>1)group('related',label,items);
 }
 return {scanned:eligible.length,groups,matched:used.size};
}
