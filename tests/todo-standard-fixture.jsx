import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ConceptActions} from '../src/review-concept.jsx';
import '../src/style.css';
import '../src/review-dark.css';
const params=new URLSearchParams(location.search);
const row=(id,title,completed)=>({key:'tasks:'+id,kind:'tasks',data:{id,title,completed,purposeId:'move'}});
const rows=[...(params.get('empty')==='1'?[]:[row('pending','架空の未完了',false)]),row('done','架空の完了済み',true)];
function Fixture(){
 const [view,setView]=useState({period:'all'});
 return <main><ConceptActions live separateChores sharedCatalog={params.get('invalid')==='1'?null:[{id:'move',name:'架空の分類'}]} purposeControls={<button type="button">架空の分類管理</button>} rows={rows} meta={{timezone:'Asia/Tokyo'}} view={view} patch={next=>setView(old=>({...old,...next}))} open={()=>{}} add={()=>{}}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
