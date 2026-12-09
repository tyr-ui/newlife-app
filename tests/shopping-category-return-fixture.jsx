import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {List} from '../src/lists.jsx';
import '../src/style.css';
const rows=['家具','家具','家電'].map((category,i)=>({key:'items~demo-'+i,kind:'items',revision:1,deleted:false,data:{id:'demo-'+i,name:'架空品'+i,category,status:'検討中',estimatedPrice:100,qty:1,purchasePlanned:true,owned:false,completed:false}}));
function Fixture(){
 const failure=new URLSearchParams(location.search).has('failure');
 const kind=new URLSearchParams(location.search).has('tasks')?'tasks':'items';
 const cleanup=new URLSearchParams(location.search).has('cleanup');
 const bulk=new URLSearchParams(location.search).has('bulk');
 const [meta,setMeta]=useState({});
 const [view,setView]=useState({group:cleanup?'':kind==='items'?'家具':'',status:kind==='items'?'consider':'',layout:cleanup?'categories':'auto'});
 const [current,setCurrent]=useState(()=>cleanup?['調理・食器','食器・キッチン収納用品','独自分類'].map((category,i)=>({...rows[i],data:{...rows[i].data,category}})):kind==='items'?rows:[{key:'tasks~demo',kind:'tasks',revision:1,deleted:false,data:{id:'demo',title:'架空の手続き',completed:false}}]);
 const attempts=useRef(0);
 async function change(row,patch){
  if(++attempts.current===1)return false;
  setCurrent(old=>old.map(r=>r.key===row.key?{...r,revision:r.revision+1,data:{...r.data,...patch}}:r));return true;
 }
 return <main className="content"><List kind={kind} rows={current} meta={meta} saveCategoryLayout={async next=>{if(++attempts.current===1)return false;setMeta(next);return true}} view={view} patchView={patch=>setView(old=>({...old,...patch}))} enabled={failure||cleanup||bulk} change={change} saveBatch={async changes=>{
   if(++attempts.current===1)throw Error('通信が切れました。');
   setCurrent(old=>old.map(row=>{const found=changes.find(x=>x.record.key===row.key);return found?{...found.record,revision:row.revision+1}:row}));
   return true;
 }}/></main>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
