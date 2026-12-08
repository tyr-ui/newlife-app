import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Feedback} from '../src/feedback.jsx';
import '../src/style.css';

const actor='fixture-user';
const entry={kind:'questions',key:'sample',revision:1,updatedBy:actor,data:{title:'架空の改善要望',current:'共有保存時の動作確認',checked:false}};
function Fixture(){
  const [rows,setRows]=useState([entry]);
  const [attempts,setAttempts]=useState(0);
  return <main className="content"><Feedback rows={rows} enabled actor={actor} edit={()=>{}} add={()=>{}} change={async(row,patch)=>{
    setAttempts(attempts+1);
    if(attempts%2===0)return false;
    setRows([{...row,updatedBy:actor,revision:row.revision+1,data:{...row.data,...patch}}]);return true;
  }}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
