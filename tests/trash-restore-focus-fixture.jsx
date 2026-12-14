import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Settings} from '../src/settings.jsx';
import '../src/style.css';

const entry={key:'tasks~sample-1',kind:'tasks',data:{id:'sample-1',title:'架空の手続き'},deleted:true,revision:1};
function Fixture(){
 const multi=new URLSearchParams(location.search).has('multi');
 const [rows,setRows]=useState(()=>multi?[entry,{...entry,key:'tasks~sample-2',data:{id:'sample-2',title:'架空の確認作業'}}]:[entry]);
 return <main className="content"><Settings online rows={rows} actor="fixture" saveBatch={multi?changes=>new Promise(resolve=>{
  window.finishFixtureBatch=(success=true)=>{
   if(success){const keys=new Set(changes.map(change=>change.record.key));setRows(current=>current.filter(item=>!keys.has(item.key)));}
   resolve(success);
  };
 }):undefined} restore={row=>new Promise(resolve=>{
  window.finishFixtureRestore=(success=true)=>{
   if(!success){resolve(false);return;}
   setRows(current=>current.filter(item=>item.key!==row.key));
   resolve(true);
  };
 })}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
