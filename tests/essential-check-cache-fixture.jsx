import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {EssentialCheck} from '../src/essentials.jsx';
import '../src/style.css';

const starter=Array.from({length:200},(_,i)=>({
 key:'items~fixture-'+i,kind:'items',data:{name:'架空照合品'+i,status:'検討中'},
}));
let calls=0;
const normalize=String.prototype.normalize;
String.prototype.normalize=function(...args){
 if(/^架空照合品\d+$/.test(String(this)))calls++;
 return normalize.apply(this,args);
};

function Fixture(){
 const [rows,setRows]=useState(starter),[filter,setFilter]=useState(''),[picked,setPicked]=useState('');
 return <main className="content">
  <label>買い物の検索<input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
  <button onClick={()=>setRows(old=>old.map((row,i)=>i===0?{...row,data:{...row.data,name:'冷蔵庫'}}:row))}>同期で冷蔵庫に更新</button>
  <button onClick={()=>setRows(old=>old.map((row,i)=>i===0?{...row,deleted:true}:row))}>同期でゴミ箱に移動</button>
  <button onClick={e=>{e.currentTarget.textContent=String(calls)}} data-testid="read-count">照合回数を確認</button>
  <EssentialCheck rows={rows} enabled={filter!=='閲覧のみ'} add={draft=>setPicked(draft.name)} edit={row=>setPicked(row.data.name)}/>
  <output data-testid="picked">{picked}</output>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
