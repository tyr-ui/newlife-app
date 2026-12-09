import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CategoryManager} from '../src/list-organize.jsx';
import '../src/style.css';

const rows=[{kind:'items',key:'item1',data:{name:'架空の品目',category:'旧分類'}}];
function Fixture(){
 const [meta,setMeta]=useState({}),[attempts,setAttempts]=useState(0);
 return <main className="content"><CategoryManager kind="items" rows={rows} meta={meta} enabled afterSave={()=>{}} save={async next=>{
  setAttempts(n=>n+1);
  if(!attempts)return false;
  setMeta(next);
  return true;
 }}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
