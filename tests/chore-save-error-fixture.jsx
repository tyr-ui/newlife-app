import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Chores} from '../src/chores.jsx';
import '../src/style.css';

function Fixture(){
 const [rows,setRows]=useState([]),[attempts,setAttempts]=useState(0);
 return <main className="content"><Chores rows={rows} today="2026-12-08" actor="fixture-user"
  enabled busy={false} filter="all" setFilter={()=>{}} remove={()=>{}} save={async record=>{
   setAttempts(attempts+1);
   if(!attempts)return false;
   setRows([{...record,key:'fixture-chore',revision:1}]);return true;
  }}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
