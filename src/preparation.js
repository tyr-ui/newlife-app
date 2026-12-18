import {effectiveDay,listComplete,validDay,taskProgressPatch} from './model.js';
import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import {todoClassification,todoClassificationLabel} from './todo-classification.js';
import {normalizeSearch,searchTerms} from './list-search.js';
import {allowsDeliveryRouteMatch} from './entry-measurement-subject.js';

export const preparationKinds=['tasks','measurements','delivery','questions','network'];
export const preparationStages=[['purchase','購入・手配前'],['before','入居前'],['day','入居当日'],['after','入居後'],['unknown','時期未整理']];
export function preparationStage(row,meta={},day=''){
  const {kind,data}=row;
  const raw=String(kind==='tasks'?data.phase??'':['measurements','questions'].includes(kind)?data.when??'':'').normalize('NFKC').trim();
  const aliases={
    '購入前':'purchase','注文前':'purchase','手配前':'purchase','引越し前':'before','引っ越し前':'before','入居日':'day','引越し当日':'day','引っ越し当日':'day','引越し後':'after','引っ越し後':'after'
  };
  const stated=preparationStages.find(([key,label])=>key!=='unknown'&&raw===label)?.[0]??(Object.hasOwn(aliases,raw)?aliases[raw]:undefined);
  if(stated)return stated;
  if(raw&&!(['measurements','questions'].includes(kind)&&validDay(raw)))return 'unknown'; // Do not guess from ambiguous free-text timing.
  if(day&&meta.moveInConfirmed&&validDay(meta.moveInDate))return day<meta.moveInDate?'before':day===meta.moveInDate?'day':'after';
  return 'unknown';
}
// Use only the existing explicit location field; never infer a room from a title or contact.
export function preparationArea(row){
  const {kind,data}=row;
  const raw=kind==='delivery'?data.location:['measurements','network'].includes(kind)?data.area:'';
  return typeof raw==='string'?raw.normalize('NFKC').trim().replace(/\s+/g,' '):'';
}
export function preparationAreas(entries){
  const names=new Set(entries.map(entry=>entry.area).filter(Boolean));
  return [...names].sort((a,b)=>a.localeCompare(b,'ja'));
}
// Only tasks have an existing assignee field. Other kinds are not unassigned tasks.
export function preparationAssignee(row){
 const value=row.kind==='tasks'?row.data.assignee:'';
 return typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' '):'';
}
export function preparationAssignees(entries){
 return [...new Set(entries.map(e=>preparationAssignee(e.row)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
}
export function preparationRows(rows,meta={},includeDaily=false,byClassification=false){
  return rows.filter(row=>!row.deleted&&(includeDaily||(byClassification?todoClassification(row)!=='todo':row.kind!=='tasks'||row.data.dailyTask!==true))&&preparationKinds.includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker))
    .map(row=>({row,done:listComplete(row.kind,row.data),day:['tasks','delivery'].includes(row.kind)?effectiveDay(row.kind,row.data,meta):['measurements','questions'].includes(row.kind)&&validDay(row.data.when)?row.data.when:''}))
    .map(entry=>({...entry,stage:preparationStage(entry.row,meta,entry.day),area:preparationArea(entry.row)}))
    .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day)||preparationKinds.indexOf(a.row.kind)-preparationKinds.indexOf(b.row.kind));
}
// Same-name candidates are only an inspection aid; different rooms, dates,
 // kinds, or completion states may be intentional. No writes or merging.
export function preparationDuplicateNames(entries){
  const groups=new Map();
  for(const entry of entries){
    const raw=entry.row.data[tables[entry.row.kind].title];
    const key=typeof raw==='string'?raw.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
    if(!key)continue;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(entry);
  }
  return [...groups.values()].filter(group=>group.length>1);
}

// Suggestions are opt-in drafts, not seed records or a mandatory checklist.
const preparationTemplates=[
 {id:'electric',kind:'tasks',data:{title:'電気の使用開始手続き',stage:'ライフライン',phase:'入居前',detail:'契約先、開始日、設備の使用条件を確認。'},aliases:['電気の開通','電気の使用開始','電気開始','電気契約']},
 {id:'gas',kind:'tasks',data:{title:'ガスの開栓手続き',stage:'ライフライン',phase:'入居前',detail:'ガスの種類、開栓予約、立会いの要否を確認。'},aliases:['ガス開栓','ガスの開栓','ガスの使用開始','ガス契約']},
 {id:'water',kind:'tasks',data:{title:'水道の使用開始手続き',stage:'ライフライン',phase:'入居前',detail:'使用開始日と申込先を確認。'},aliases:['水道の使用開始','水道開栓','水道開始','水道契約']},
 {id:'address',kind:'tasks',data:{title:'住所変更手続き',stage:'住所変更',phase:'入居後',detail:'住民票、郵便転送、勤務先、金融機関など必要な変更先と期限を確認。'},aliases:['住所変更','転入届','転居届','転出届']},
 {id:'key',kind:'tasks',data:{title:'鍵の受取・本数確認',stage:'入居',phase:'入居当日',detail:'受取日時・場所、鍵の本数、返却条件を確認。'},aliases:['鍵の受取','鍵受け取り','鍵の受け取り','鍵引き渡し']},
 {id:'damage',kind:'tasks',data:{title:'入居時の傷・汚れの記録',stage:'入居',phase:'入居当日',detail:'家具搬入前に写真を撮り、既存の傷や不具合を管理会社の指定方法で記録・連絡。'},aliases:['入居時の傷確認','傷・汚れの確認','入居時チェック','現状確認']},
 {id:'route',kind:'measurements',data:{title:'家具家電の搬入経路',area:'玄関・搬入経路',when:'購入前',impact:'共用部、エレベーター、玄関、廊下、曲がり角、室内入口を商品寸法と比較。'},aliases:['搬入経路','搬入経路の確認','玄関・廊下の採寸','搬入経路の採寸']},
 {id:'washer',kind:'measurements',data:{title:'洗濯機置き場の寸法',area:'洗濯機置き場',when:'購入前',impact:'防水パン内寸、蛇口高さ、排水口位置、扉や搬入経路を確認。'},aliases:['洗濯機置き場','防水パン','洗濯機の採寸','洗濯機置き場の採寸']},
 {id:'curtain',kind:'measurements',data:{title:'カーテンレールの寸法',area:'窓',when:'購入前',impact:'窓ごとにレールの幅・ランナーから床までの高さを確認。'},aliases:['カーテン採寸','カーテンレール','カーテンの採寸','窓の採寸']},
 {id:'internet',kind:'tasks',data:{title:'新居の通信回線の手配',stage:'ライフライン',phase:'入居前',detail:'備付回線、利用可能な方式、工事の要否、開通希望日と旧契約の扱いを確認。'},aliases:['インターネット開通','ネット開通','インターネットの手続き','ネット回線の手配']},
 {id:'postal',kind:'tasks',data:{title:'郵便物の転送手続き',stage:'住所変更',phase:'入居前',detail:'転居する人ごとに必要な転送手続きを確認。旧住所の郵便物を取りこぼさないようにする。'},aliases:['郵便転送','郵便物転送','郵便物の転送','転居届（郵便局）']},
 {id:'fridge',kind:'measurements',data:{title:'冷蔵庫の設置スペース',area:'キッチン',when:'購入前',impact:'幅・奥行・高さと扉の開閉余地を確認し、候補機種の指定放熱寸法や搬入条件と比較。'},aliases:['冷蔵庫置き場','冷蔵庫の採寸','冷蔵庫置き場の寸法','冷蔵庫設置場所','冷蔵庫の設置場所']},
 {id:'kitchen',kind:'measurements',data:{title:'調理台とキッチン収納の寸法',area:'キッチン',when:'購入前',impact:'作業面・収納の有効寸法、扉の開閉余地を確認し、必要な追加収納だけ検討。'},aliases:['キッチン収納の採寸','キッチン収納の寸法','シンク・作業台の採寸']},
 {id:'outlets',kind:'questions',data:{title:'照明・電源の設備確認',when:'購入前',impact:'備付照明、取付器具、コンセントの位置と数を確認。家電の配置と必要な電源用品を判断。'},aliases:['照明とコンセントの確認','照明・コンセント確認','照明・電源確認']},
 {id:'laundry-space',kind:'measurements',data:{title:'物干しスペースの寸法',area:'洗濯・物干し',when:'購入前',impact:'屋内外の利用条件と幅・高さを確認し、干す量に合う物干し用品を選ぶ。'},aliases:['物干しの採寸','物干しスペース','物干し場の採寸']},
 {id:'delivery-arrangement',kind:'tasks',data:{title:'大型荷物の受取・搬入予定を確認',stage:'配送',phase:'入居前',detail:'鍵受領、受取可能時間、搬入経路、共用部の使用条件、立会いの要否を照合。個別の配送状況は家具・家電の品目に記録。'},aliases:['大型家具家電の配送日確認','大型荷物の搬入日確認','配送立会いの確認']},
 {id:'first-day',kind:'tasks',data:{title:'入居初日に使う物の準備状況を確認',stage:'入居',phase:'入居前',detail:'就寝、洗面、衛生、照明、食事に必要な品が当日使えるか確認。持参・所有・購入済み・見送りは購入品一覧で確認し、必要な不足分だけ購入候補にする。'},aliases:['初日の生活必需品確認','入居初日の持ち物確認','初日用品の確認']},
 {id:'room-layout',kind:'measurements',data:{title:'居室の家具配置スペース',area:'居室',when:'購入前',impact:'ベッド・机・椅子などの設置可能な幅・奥行と、扉や収納の開閉、通路の余地を確認。既存の間取り・採寸結果を先に参照。部屋ごとに分け、採寸箇所に部屋名と対象を記載。採寸結果は代表の1寸法、他の寸法・開閉余地はメモに記録。'},aliases:['居室の家具配置の採寸','居室の家具配置の寸法']},
 {id:'entry-storage',kind:'measurements',data:{title:'玄関収納の有効寸法',area:'玄関',when:'購入前',impact:'既存収納の内寸、棚間隔、扉の開閉と通路を確認。搬入経路の採寸とは区別し、必要な場合だけ追加収納を検討。採寸結果は代表の1寸法、棚間隔・他の寸法・開閉余地はメモに記録。'},aliases:['玄関収納の採寸','玄関収納の寸法']},
 {id:'washroom-storage',kind:'measurements',data:{title:'洗面所収納の有効寸法',area:'洗面所',when:'購入前',impact:'洗面台周囲・既存収納の幅、奥行、高さ、扉の開閉を確認。洗濯機置き場の採寸とは分け、必要な収納用品だけ検討。採寸結果は代表の1寸法、他の寸法・開閉余地はメモに記録。'},aliases:['洗面収納の採寸','洗面所収納の採寸','洗面所収納の寸法']},

];
const templateName=value=>typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
export function preparationSuggestions(entries){
 const names=new Set(entries.map(e=>templateName(e.row.data[tables[e.row.kind].title])).filter(Boolean));
 return preparationTemplates.map(template=>({
  id:template.id,kind:template.kind,data:{...template.data},
  registered:[template.data.title,...template.aliases].some(name=>names.has(templateName(name)))
 }));
}

// Deadline filters use only a resolved calendar date, never an inferred deadline.
export function preparationDeadlineMatches(entry,deadline='',today=''){
  if(!deadline)return true;
  if(deadline==='unset')return !entry.day;
  if(!validDay(entry.day)||!validDay(today))return false;
  if(deadline==='overdue')return entry.day<today;
  if(deadline==='soon'){
    const delta=(Date.parse(entry.day)-Date.parse(today))/86400000;
    return delta<=7;
  }
  return false;
}
export function filterPreparation(entries,{kind='',status='open',search='',stage='',area='',assignee='',deadline='',today='',byClassification=false}={}){

  const terms=searchTerms(normalizeSearch(search));
  return entries.filter(entry=>{
    const {row,done,stage:rowStage,area:rowArea}=entry;
    if(!preparationDeadlineMatches(entry,deadline,today))return false;
    if(assignee&&(row.kind!=='tasks'||(assignee==='unset'?Boolean(preparationAssignee(row)):assignee!=='person:'+preparationAssignee(row))))return false;
    if(area==='unset'?rowArea:area&&area!==('place:'+rowArea))return false;
    if(stage&&rowStage!==stage)return false;
    if(kind&&(byClassification?todoClassification(row):row.kind)!==kind)return false;
    if(status==='open'&&done||status==='done'&&!done)return false;
    if(!terms.length)return true;
    const haystack=normalizeSearch((byClassification?todoClassificationLabel(row)??tables[row.kind].label:tables[row.kind].label)+' '+Object.values(row.data).filter(value=>typeof value==='string'||typeof value==='number').join(' '));
    return terms.every(term=>haystack.includes(term));
  });
}
export function preparationPatch(kind,data){
  if(!preparationKinds.includes(kind)||kind==='delivery')return null;
  if(kind==='tasks')return taskProgressPatch(data,'completed',!listComplete(kind,data));
  return {[tables[kind].completion]:!listComplete(kind,data)};
}

// Only flag cross-kind measurement subjects with explicit measurement wording.
// A related task can contain a distinct deadline, responsibility or instruction;
// the candidate is never evidence that it is safe to delete.
const measurementSubjects=[
 ['洗濯機置き場',/洗濯機|防水パン/],
 ['冷蔵庫置き場',/冷蔵庫/],
 ['窓・カーテン',/カーテン|窓/],
 ['搬入経路',/搬入[\s・の]*(?:経路|ルート)|玄関|廊下|エレベーター/,allowsDeliveryRouteMatch],
 ['ベッド設置場所',/ベッド|寝室/],
 ['家具設置場所',/家具|収納家具/]
];
const measurementWords=/採寸|寸法|測定|測る|内寸|幅|奥行|高さ|防水パン/;
export function preparationOverlapGroups(entries){
 const groups=preparationDuplicateNames(entries).map(items=>({label:'同名',items}));
 for(const [label,subject,allowsTitle] of measurementSubjects){
  const tasks=entries.filter(({row})=>row.kind==='tasks'&&(!allowsTitle||allowsTitle(templateName(row.data.title)))&&subject.test(templateName(row.data.title))&&measurementWords.test(templateName(row.data.title)));
  const measurements=entries.filter(({row})=>row.kind==='measurements'&&(!allowsTitle||allowsTitle(templateName(row.data.title),templateName(row.data.area)))&&subject.test(templateName(row.data.title)+' '+templateName(row.data.area)));
  if(tasks.length&&measurements.length)groups.push({label:label+'の採寸関連',items:[...tasks,...measurements]});
 }
 return groups;
}
