import {effectiveDay,listComplete,validDay,taskProgressPatch} from './model.js';
import {tables} from './schema.js';
import {feedbackMarker} from './offers.js';
import {normalizeSearch,searchTerms} from './list-search.js';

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
  if(raw)return 'unknown'; // Do not guess from ambiguous free-text timing.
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
export function preparationRows(rows,meta={},includeDaily=false){
  return rows.filter(row=>!row.deleted&&(includeDaily||row.kind!=='tasks'||row.data.dailyTask!==true)&&preparationKinds.includes(row.kind)&&!(row.kind==='questions'&&row.data.to===feedbackMarker))
    .map(row=>({row,done:listComplete(row.kind,row.data),day:['tasks','delivery'].includes(row.kind)?effectiveDay(row.kind,row.data,meta):''}))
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
export function filterPreparation(entries,{kind='',status='open',search='',stage='',area='',assignee='',deadline='',today=''}={}){

  const terms=searchTerms(normalizeSearch(search));
  return entries.filter(entry=>{
    const {row,done,stage:rowStage,area:rowArea}=entry;
    if(!preparationDeadlineMatches(entry,deadline,today))return false;
    if(assignee&&(row.kind!=='tasks'||(assignee==='unset'?Boolean(preparationAssignee(row)):assignee!=='person:'+preparationAssignee(row))))return false;
    if(area==='unset'?rowArea:area&&area!==('place:'+rowArea))return false;
    if(stage&&rowStage!==stage)return false;
    if(kind&&row.kind!==kind)return false;
    if(status==='open'&&done||status==='done'&&!done)return false;
    if(!terms.length)return true;
    const haystack=normalizeSearch(tables[row.kind].label+' '+Object.values(row.data).filter(value=>typeof value==='string'||typeof value==='number').join(' '));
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
 ['搬入経路',/搬入経路|玄関|廊下|エレベーター/],
 ['ベッド設置場所',/ベッド|寝室/],
 ['家具設置場所',/家具|収納家具/]
];
const measurementWords=/採寸|寸法|測定|測る|内寸|幅|奥行|高さ|防水パン/;
export function preparationOverlapGroups(entries){
 const groups=preparationDuplicateNames(entries).map(items=>({label:'同名',items}));
 for(const [label,subject] of measurementSubjects){
  const tasks=entries.filter(({row})=>row.kind==='tasks'&&subject.test(templateName(row.data.title))&&measurementWords.test(templateName(row.data.title)));
  const measurements=entries.filter(({row})=>row.kind==='measurements'&&subject.test(templateName(row.data.title)+' '+templateName(row.data.area)));
  if(tasks.length&&measurements.length)groups.push({label:label+'の採寸関連',items:[...tasks,...measurements]});
 }
 return groups;
}
