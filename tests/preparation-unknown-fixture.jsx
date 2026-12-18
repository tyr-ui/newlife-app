import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Preparation} from '../src/preparation.jsx';
import '../src/style.css';

const rows=[
  {kind:'measurements',key:'entry',data:{title:'玄関の通路幅',area:'玄関',when:'鍵を受け取ったら'}},
  {kind:'measurements',key:'depth',data:{title:'玄関の通路奥行き',area:'玄関',when:'鍵を受け取ったら',checked:true}},
  {kind:'measurements',key:'room',data:{title:'居室の通路幅',area:'居室',when:'鍵を受け取ったら'}},
  {kind:'measurements',key:'day',data:{title:'玄関の通路高さ',area:'玄関',when:'入居当日'}},
];
const entryRouteRows=[
  {kind:'tasks',key:'route-task',data:{title:'玄関・廊下の採寸'}},
  {kind:'measurements',key:'door',data:{title:'玄関の開口幅',area:'玄関',when:'購入前'}},
  {kind:'measurements',key:'cabinet',data:{title:'玄関収納の有効寸法',area:'玄関',when:'購入前'}},
  {kind:'measurements',key:'shelf',data:{title:'棚の開口幅',area:'玄関収納',when:'購入前'}},
];
const meta={timezone:'Asia/Tokyo',moveInDate:'2028-03-01',moveInConfirmed:false};
function Fixture(){
  const [view,setView]=useState({});
  const [moveConfirmed,setMoveConfirmed]=useState(false);
  const overlap=new URLSearchParams(location.search).has('overlap');
  const [records,setRecords]=useState(()=>new URLSearchParams(location.search).has('entry-route')?entryRouteRows:new URLSearchParams(location.search).has('deadlines')?[{kind:'tasks',key:'late',data:{title:'架空期限超過',assignee:'架空担当A',due:'2028-02-28'}},{kind:'delivery',key:'today',data:{target:'架空当日',date:'2028-02-29'}},{kind:'tasks',key:'week',data:{title:'架空7日後',assignee:'架空担当B',due:'2028-03-07'}},{kind:'tasks',key:'later',data:{title:'架空8日後',assignee:'架空担当A',due:'2028-03-08'}},{kind:'tasks',key:'relative',data:{title:'架空未確定',dueOffsetDays:-1}}]:new URLSearchParams(location.search).has('pages')?Array.from({length:25},(_,i)=>({kind:'measurements',key:'sample-'+i,data:{title:'架空準備 '+String(i+1).padStart(2,'0'),area:'玄関',when:'購入前'}})):overlap?[{kind:'tasks',key:'washer-task',data:{title:'洗濯機パン/蛇口・排水・設置高さ測定'}},{kind:'measurements',key:'washer-measure',data:{title:'防水パン内寸',area:'洗濯機置き場',when:'購入前',answer:'64',unit:'cm'}},{kind:'tasks',key:'gas',data:{title:'ガス使用開始と立会い予約'}}]:rows),[attempts,setAttempts]=useState(0);
  const interactive=new URLSearchParams(location.search).has('retry');
  const peerUpdate=new URLSearchParams(location.search).has('peer');
  async function change(row,patch){setAttempts(n=>n+1);
    if(peerUpdate){setRecords(old=>old.map(r=>r.key===row.key?{...r,data:{...r.data,...patch}}:r));return false;}
    if(attempts===0)return false;setRecords(old=>old.map(r=>r.key===row.key?{...r,data:{...r.data,...patch}}:r));return true;}
  return <main className="content">{new URLSearchParams(location.search).has('confirmMove')&&<button type="button" onClick={()=>setMoveConfirmed(true)}>架空の入居日を確定</button>}<Preparation rows={records} meta={moveConfirmed?{...meta,moveInConfirmed:true}:meta} view={view} patchView={patch=>setView(old=>({...old,...patch}))} enabled={interactive||overlap} change={change} edit={()=>{}} remove={row=>{if(window.confirm('ゴミ箱へ移動しますか？'))setRecords(old=>old.map(r=>r.key===row.key?{...r,deleted:true}:r))}}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
