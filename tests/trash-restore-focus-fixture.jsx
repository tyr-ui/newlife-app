import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Settings} from '../src/settings.jsx';
import '../src/style.css';

const entry={key:'tasks~sample-1',kind:'tasks',data:{id:'sample-1',title:'架空の手続き'},deleted:true,revision:1};
function Fixture(){
 const [rows,setRows]=useState([entry]);
 return <main className="content"><Settings online rows={rows} actor="fixture" restore={row=>new Promise(resolve=>{
  window.finishFixtureRestore=(success=true)=>{
   if(!success){resolve(false);return;}
   setRows(current=>current.filter(item=>item.key!==row.key));
   resolve(true);
  };
 })}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
