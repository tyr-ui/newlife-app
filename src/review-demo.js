import {pack,unpack,todayIn,wishlistDraft,safeThumbnail} from './model.js';

// No Firebase, authentication, storage or network dependencies.
// Synthetic desk lamp illustration, 64px JPEG; no real product or personal image.
const demoLampPhoto="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABAAEADASIAAhEBAxEB/8QAGgABAAMBAQEAAAAAAAAAAAAAAAUGBwMEAv/EADcQAAECBAMBDgQHAAAAAAAAAAEAAgMEBREGEiExExQWIiM2QVFUYXSjstIHMlKBFSRCcXKh8P/EABkBAAMBAQEAAAAAAAAAAAAAAAABAgMEBf/EABsRAQEBAQADAQAAAAAAAAAAAAEAAhEDEiEx/9oADAMBAAIRAxEAPwDbkRFlVEVfxbW4lHprBLPyzUd1obrXygWLjqCD0C3f3KlcMa92/wAlntVGFO2O/PnDxtVRZVwxr3b/ACWe1WrB2IZiq74lZ6LukyzlGOygXZoCLAAaG375u5DhDssefOnhWtERTbxEUViOHPxqNGl6dB3WNG5N3Ga3Kw/MeNodNPvfoQSXh2zfEdV/F6zGmGm8FvJwf4Dp2A6m5167KKU7wOr3YPOZ7lxmcL1mTlI01Hk8kGCx0SI7dWGzQLk2BvsC6BD5ebrG16jRC9dMn4lMqUCchi7oTrlv1DYR3XBIuvqkUierso6apsDd4LHmG52drbOABtZxB2EKQ4HV7sHnM9yFJGNn0G1GBGhzECHHhOzQ4jQ9jrWuCLhdFX8JStTkKa+TqMvuTYbrwXZ2uuDckcXqOtz9XcrAudON6WXoLEREVRReJeatY8DG9BUoovEvNWseBjegoJVW+EvNWa8c/wBDFfVQvhLzVmvHP9DFfU9fsH5EREpxcJrfGT8vlv032/boXdERZXiinY2mavFiU+NPbyLG5Gwpkww0W1BFxc3ub66Ea9Ar0Sh41iw3Q4jpx7Hgtc106CCDtBGdbqiZpJcsGlsOYwk4ZhyrJmAwnMWwptrQT12Du5TVDpePIVUlIkWPPtlGxAYmeazsLf1DKHG9xcbNvVtWvoj2ZepeWT31l5e2W2l/m/39r1Iimq//2Q==";
const shift=(day,offset)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
function fixtures(today,live){
 const item=(id,name,category,estimatedPrice,status='検討中',actualPrice=null)=>({kind:'items',data:{id,name,category,estimatedPrice,status,actualPrice,qty:1,purchasePlanned:status!=='見送り',owned:status==='所有',completed:false,notes:'レビュー用の架空データ'}});
 return [
  {kind:'meta',data:{settings:{title:live?'新生活ノート':'新生活ノート（デモ）',moveInDate:shift(today,30),moveInConfirmed:false,timezone:'Asia/Tokyo'},extras:{}}},
  item('review-table','架空のダイニングテーブル','家具',29800),
  item('review-fridge','架空の冷蔵庫','家電',68000,'注文済み'),
  item('review-washer','架空の洗濯機','家電',55000,'受取済み',52000),
  item('review-bed','架空のベッド','家具',42000),
  item('review-chair','架空の椅子','家具',9000,'見送り'),
  item('review-unknown','架空の照明','家電',null),
  ...Array.from({length:22},(_,i)=>item('review-list-'+i,'架空の家具 '+(i+1),'家具',1000*(i+1))),
  {kind:'tasks',data:{id:'review-task-overdue',title:'架空の手続き（期限超過）',stage:'契約',due:shift(today,-2),status:'未着手',completed:false}},
  {kind:'tasks',data:{id:'review-task-next',title:'架空の電気契約',stage:'契約',due:shift(today,2),status:'対応中',completed:false}},
  {kind:'tasks',data:{id:'review-task-relative',title:'架空の住所変更',stage:'入居準備',dueOffsetDays:-7,status:'未着手',completed:false}},
  {kind:'measurements',data:{id:'review-measure',title:'架空の洗濯機置場',area:'洗面所',answer:'',unit:'cm',checked:false}},
  {kind:'delivery',data:{id:'review-delivery',target:'架空の冷蔵庫',date:shift(today,5),status:'手配済み'}},
  {kind:'questions',data:{id:'review-question',title:'架空の搬入経路の確認',to:'配送担当',checked:false}},
  {kind:'network',data:{id:'review-network',title:'架空の通信環境確認',area:'リビング',checked:false}},
  {kind:'guides',data:{id:'review-guide',title:'架空の通信費見積もり',topic:'固定費',amount:4500,costBasis:'月額固定費（見込み）'}},
  {kind:'chores',data:{id:'review-chore',title:'架空の定期掃除',category:'キッチン',interval:7,mode:'fixed',nextDue:today,active:true,assignee:'',notes:'',url:'',history:[]}},
 ];
}
export function createReviewStore(today=todayIn('Asia/Tokyo'),concept=false,empty=false,live=false,photoFixture=demoLampPhoto,standardPurpose=false){
 // Packed snapshots avoid accidental mutation and use the production schema validation.
 const examples=concept?[{kind:'guides',data:{id:'review-guide-ac',title:'架空のエアコン説明書',topic:'設備',detail:'型番 REVIEW-AC、説明書は入居書類ファイルに保管。保証期限は原本を確認。',costBasis:'集計対象外'}},{kind:'guides',data:{id:'review-guide-insurance',title:'架空の火災保険',topic:'契約',detail:'契約条件と更新日は保険証券を参照。',costBasis:'集計対象外'}}]:[];
 const wishes=live?[{kind:'items',data:wishlistDraft({id:'review-wish-lamp',name:'架空のデスクライト',category:'家具',estimatedPrice:4800,qty:1,thumbnail:safeThumbnail(photoFixture)})},{kind:'items',data:wishlistDraft({id:'review-wish-kettle',name:'架空の電気ケトル',category:'家電',estimatedPrice:6900,qty:1})}]:[];
 const sample=empty?[]:[...fixtures(today,live),...examples,...wishes];
 // Only the populated standard demo gets purpose examples; old comparison fixtures are unchanged.
 const purposes=[{id:'demo-move',name:'引っ越し'},{id:'demo-marriage',name:'結婚'}];
 const assigned=new Map([['review-table','demo-move'],['review-fridge','demo-move'],['review-washer','demo-move'],['review-list-0','demo-marriage'],['review-task-next','demo-move'],['review-task-relative','demo-move'],['review-task-overdue','demo-marriage']]);
 const records=standardPurpose?sample.map(record=>record.kind==='meta'?{...record,data:{...record.data,settings:{...record.data.settings,purposeCatalog:purposes}}}:assigned.has(record.data.id)?{...record,data:{...record.data,purposeId:assigned.get(record.data.id)}}:record):sample;
 let rows=new Map(records.map(record=>{const {key,...payload}=pack(record);return [key,{...payload,revision:1}]}));
 const subscribers=new Set(),images=new Set();
 const read=(key,value)=>unpack(key,value);
 const list=()=>[...rows].map(([key,value])=>read(key,value));
 const image=()=>rows.has('floorplan')?read('floorplan',rows.get('floorplan')):null;
 return {
  subscribeRows(callback){subscribers.add(callback);callback(list().filter(r=>r.kind!=='floorplan'),false);return ()=>subscribers.delete(callback)},
  subscribeImage(callback){images.add(callback);callback(image(),false);return ()=>images.delete(callback)},
  async readAll(){return list()},
  async save(changes){
   const next=new Map(rows),seen=new Set();
   for(const {record,revision} of changes){
    const {key,...payload}=pack(record);
    if(seen.has(key))throw Error('同じ項目が複数あります。');
    seen.add(key);
    const old=rows.get(key);
    if((old?.revision??0)!==revision)throw Error('別の編集が先に保存されました。項目を開き直してください。');
    if(old?.json===payload.json&&old.deleted===payload.deleted)continue;
    next.set(key,{...payload,revision:revision+1});
   }
   rows=next;
   for(const callback of subscribers)callback(list().filter(r=>r.kind!=='floorplan'),false);
   for(const callback of images)callback(image(),false);
  }
 };
}
