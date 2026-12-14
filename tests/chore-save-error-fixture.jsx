import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Chores} from '../src/chores.jsx';
import '../src/style.css';
import {consumableCategory} from '../src/chores.js';

const fixture={kind:'chores',key:'supply',revision:1,data:{id:'supply',title:'架空の消耗品',category:consumableCategory,interval:7,mode:'done',nextDue:'2026-12-08',active:true,assignee:'',notes:'',url:'',history:[]}};

function Fixture(){
 const [rows,setRows]=useState([fixture]),[attempts,setAttempts]=useState(0),[filter,setFilter]=useState('all');
 return <main className="content"><button type="button" onClick={()=>setRows(old=>old.map(row=>({...row,revision:row.revision+1,data:{...row.data,notes:'架空の別端末更新'}})))}>別端末の変更を再現</button><Chores rows={rows} today="2026-12-08" actor="fixture-user"
  enabled busy={false} filter={filter} setFilter={setFilter} remove={()=>{}} save={async record=>{
   setAttempts(attempts+1);
   if(!attempts)return false;
   if(attempts===2&&new URLSearchParams(location.search).has('failUndo'))return false;
   setRows(old=>record.key?old.map(row=>row.key===record.key?{...record,revision:row.revision+1}:row):[...old,{...record,key:'fixture-chore',revision:1}]);return true;
  }}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
