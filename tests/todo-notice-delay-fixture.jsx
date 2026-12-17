import {useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ConceptActions} from '../src/review-concept.jsx';
import {taskProgressPatch} from '../src/model.js';
import '../src/style.css';
function Fixture(){
 const [rows,setRows]=useState([]),[view,setView]=useState({period:'all'}),pending=useRef(null),sequence=useRef(0);
 return <main><button type="button" onClick={()=>setRows(pending.current?[pending.current]:[])}>架空の同期結果を反映</button><button type="button" onClick={()=>{const row=pending.current;if(row)setRows([{...row,revision:row.revision+1,data:{...row.data,...taskProgressPatch(row.data,'completed',true)}}])}}>架空の完了済み同期結果を反映</button><button type="button" onClick={()=>setRows([])}>架空の共有相手が削除</button><ConceptActions live rows={rows} meta={{timezone:'Asia/Tokyo'}} view={view} patch={next=>setView(old=>({...old,...next}))} quickTask={async title=>{const id='fixture-'+(++sequence.current);pending.current={key:'tasks~'+id,kind:'tasks',revision:1,data:{id,title,dailyTask:true,status:'未着手',completed:false}};return id}} toggleTask={async(row,value)=>{setRows(old=>old.map(r=>r.key===row.key?{...r,revision:r.revision+1,data:{...r.data,...taskProgressPatch(r.data,'completed',value)}}:r));return true}} open={()=>{}} add={()=>{}}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
