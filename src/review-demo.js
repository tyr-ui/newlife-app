import {pack,unpack,todayIn,wishlistDraft} from './model.js';

// No Firebase, authentication, storage or network dependencies.
// Synthetic desk lamp illustration, 128px JPEG; no real product or personal image.
const demoLampPhoto="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA4KCw0LCQ4NDA0QDw4RFiQXFhQUFiwgIRokNC43NjMuMjI6QVNGOj1OPjIySGJJTlZYXV5dOEVmbWVabFNbXVn/2wBDAQ8QEBYTFioXFypZOzI7WVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVn/wAARCACAAIADASIAAhEBAxEB/8QAGwABAAIDAQEAAAAAAAAAAAAAAAUGAgMEAQf/xAA2EAACAQMABQgKAQUAAAAAAAAAAQIDBBEFBhIhMSJBRFFhcYGCExQ1U5GSsbLC0RYyUqHB8P/EABcBAQEBAQAAAAAAAAAAAAAAAAABAgP/xAAfEQEBAAEEAwEBAAAAAAAAAAAAAQIDERMxIUFREhT/2gAMAwEAAhEDEQA/AL2ADCgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAR+lNLW+jFBVMzqTaxCPHZ53/ANx+m7SN7DR9nO4qLaxujHOHJ9RQb27rX1zKvXltSfBLhFdS7CybsZZbLlb6xaOr4UqkqMnLCVSOPHKykvEk6dSFamp0pxnB8JReU/E+ZmVOpOjUU6U5QmuEovDXia/LM1L7fTQUnRunruhc0Y3NeVS3UsTUt7w+fOM7uPhguxmzZ0mW4ACKAAAAAAAAGuvWp29GdWtNQpwWXJmw11qNKvDZr0oVIp5xOKaz4gUDSeka2krn0lXkxW6EE90V++04y/V9E6OrbO1Z01s/2cj6YyRy1YtHOblVqpOTcYwwlFcy35z3mefCe2OHOqkC3fxiy97cfNH9D+MWXvbj5o/of0YHDkqJetXb2N3ounHcqlBKnJLqXB/D/KZFy1Vi5PZvGo53J08tL4meiLS70NfJV1GVtXxCU4PKjLPJzuzx3dXKLy4ZeJSYZY3zFmABWwAAAAAAAA5727o2NtKvXlsxXBLjJ9S7ToKvrl0Lz/iWTepldpu1Wd/pXS2kZ+rVPQUnja5KlGnHm4re/r3Ldao08RScnJpYbeMvtI3VqMY6EoNRScnJtpcXtNf6RKmcsMb6MbZO2Owu0bC7TIGOPD43+qx2V1GQBqYydRN7QAGkAAAAAAAACr65dC8/4loKvrl0Lz/iXHtnPpKauew7bzfcyUIvVz2Hbeb7mShL2s6AAFAAAAAAAAAAAAAAq+uXQvP+JaCr65dC8/4lx7Zz6SmrnsO2833MlCL1c9h23m+5koS9rOgABQAAAABWwAcHYPUsvCPAnh5QG1Ulzs5tIuvSt82lNSlne8ZaXYjoVXrRkqkX1o1LIllsVSrXuJOcatSpvfKi20s9xpLjL0dSLjNRlF8VJbjV6tae4ofIjrNSfHC6V+qmddC6vZTapVKtSWOH9e7ueSw+rWnuKHyI3OcVzoXUnwmlZ7YUoylRg60IxqNcpRe5MydJPhlB1I95i6vUvicfDuwlFxeGeHrbbyzwigAAAAAAAAAAAAAAAAAAAAAAAP/Z";
const shift=(day,offset)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
function fixtures(today){
 const item=(id,name,category,estimatedPrice,status='検討中',actualPrice=null)=>({kind:'items',data:{id,name,category,estimatedPrice,status,actualPrice,qty:1,purchasePlanned:status!=='見送り',owned:status==='所有',completed:false,notes:'レビュー用の架空データ'}});
 return [
  {kind:'meta',data:{settings:{title:'新生活ノート（デモ）',moveInDate:shift(today,30),moveInConfirmed:false,timezone:'Asia/Tokyo'},extras:{}}},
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
export function createReviewStore(today=todayIn('Asia/Tokyo'),concept=false,empty=false,live=false){
 // Packed snapshots avoid accidental mutation and use the production schema validation.
 const examples=concept?[{kind:'guides',data:{id:'review-guide-ac',title:'架空のエアコン説明書',topic:'設備',detail:'型番 REVIEW-AC、説明書は入居書類ファイルに保管。保証期限は原本を確認。',costBasis:'集計対象外'}},{kind:'guides',data:{id:'review-guide-insurance',title:'架空の火災保険',topic:'契約',detail:'契約条件と更新日は保険証券を参照。',costBasis:'集計対象外'}}]:[];
 const wishes=live?[{kind:'items',data:wishlistDraft({id:'review-wish-lamp',name:'架空のデスクライト',category:'家具',estimatedPrice:4800,qty:1,thumbnail:demoLampPhoto})},{kind:'items',data:wishlistDraft({id:'review-wish-kettle',name:'架空の電気ケトル',category:'家電',estimatedPrice:6900,qty:1})}]:[];
 let rows=new Map((empty?[]:[...fixtures(today),...examples,...wishes]).map(record=>{const {key,...payload}=pack(record);return [key,{...payload,revision:1}]}));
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
