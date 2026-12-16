import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AppUpdateNotice} from '../src/app-update-notice.jsx';
import {activateAppUpdate} from '../src/app-update.js';
import '../src/style.css';
function Fixture(){
 const [safe,setSafe]=useState(true),[updating,setUpdating]=useState(false),[error,setError]=useState(''),[blocked,setBlocked]=useState(true),[complete,setComplete]=useState(false);
 async function update(){
  if(!safe||updating)return;
  setUpdating(true);setError('');
  const workers=new EventTarget(),waiting={};workers.controller={};workers.getRegistration=async()=>({waiting});
  waiting.postMessage=(_,ports)=>{setTimeout(()=>{ports[0].postMessage({type:blocked?'newlife-update-blocked':'newlife-update-accepted'});ports[0].close();if(!blocked){workers.controller=waiting;workers.dispatchEvent(new Event('controllerchange'))}},0)};
  try{await activateAppUpdate(workers);setComplete(true)}catch(e){setError(e.message)}finally{setUpdating(false)}
 }
 return <><button onClick={()=>setSafe(s=>!s)}>同期状態を切替</button><button onClick={()=>setBlocked(false)}>別画面を閉じた状態にする</button><AppUpdateNotice safe={safe} updating={updating} error={error} onUpdate={update}/>{complete&&<p role="status">更新許可済み</p>}</>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
