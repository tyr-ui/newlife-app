import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Settings} from '../src/settings.jsx';
import '../src/style.css';

window.fixtureReads=0;
window.fixtureSaves=0;
const store={readAll:async()=>{
  window.fixtureReads++;
  if(window.fixtureWaitOnSharedRead)await new Promise(resolve=>{window.fixtureReturnRows=resolve});
  return [];
}};
const saveBatch=async()=>{window.fixtureSaves++;return true};

function Fixture(){
  const [settings,setSettings]=useState(true);
  return <><button type="button" onClick={()=>setSettings(old=>!old)}>{settings?'別の画面へ':'設定へ戻る'}</button>
    {settings&&<Settings online={true} busy={false} saveBatch={saveBatch} store={store} rows={[]}/>}</>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
