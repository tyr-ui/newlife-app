import React,{useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Counters} from '../src/counters.jsx';
import '../src/style.css';

const initial={kind:'counters',key:'counters~fixture',revision:1,data:{id:'fixture',title:'架空の記録',active:true,days:[]}};
function Fixture(){
 const [row,setRow]=useState(initial);
 const latest=useRef(initial);
 const update=next=>{latest.current=next;setRow(next)};
 const peer=()=>{const current=latest.current;update({...current,revision:current.revision+1,data:{...current.data,title:'相手が変更した記録'}})};
 const save=async(record,revision)=>{
  if(latest.current.revision!==revision)return false;
  update({...record,revision:revision+1});return true;
 };
 return <main><button type="button" onClick={peer}>別端末更新を再現</button>
  <Counters rows={[row]} today="2027-01-31" actor="fixture-user" enabled busy={false} save={save} remove={()=>{}}/>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
