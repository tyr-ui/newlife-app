import {useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Editor} from '../src/editor.jsx';
import '../src/style.css';
const row={kind:'tasks',key:'tasks~fixture',revision:1,data:{id:'fixture',title:'架空の元の項目',dailyTask:true,status:'未着手',completed:false}};
function Fixture(){
 const [open,setOpen]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 const attempts=useRef(0);
 return <main>{open?<Editor kind="tasks" row={row} stores={[]} actor="fixture" live reviewDemo online busy={busy} error={error} close={()=>setOpen(false)} save={async(record)=>{
  setBusy(true);setError('');
  await new Promise(resolve=>setTimeout(resolve,30));
  const attempt=attempts.current++;
  if(attempt<2){setError(attempt===0?'架空の通信エラー':'別の編集が先に保存されました。');setBusy(false);return false;}
  setSaved(record.data.title);setBusy(false);setOpen(false);return true;
 }}/>:<p>{saved}を保存しました。</p>}</main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
