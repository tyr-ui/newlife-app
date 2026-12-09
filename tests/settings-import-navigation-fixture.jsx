import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Floorplan,Settings} from '../src/settings.jsx';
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
function FloorplanFixture(){
  const [revision,setRevision]=useState(1);
  const subscribeImage=useState(()=> (update)=>{
    window.fixtureImageUpdate=update;
    update({data:{value:window.fixtureImage},revision:1},false);
    return ()=>{};
  })[0];
  const fixtureStore=useState(()=>({subscribeImage}))[0];
  async function save({data},expected){
    window.fixtureSaves++;
    if(window.fixtureFailFloorplan){window.fixtureFailFloorplan=false;return false}
    if(expected!==revision)return false;
    setRevision(revision+1);
    window.fixtureImageUpdate({data:{value:data.value},revision:revision+1},false);
    return true;
  }
  return <Floorplan store={fixtureStore} canWrite={true} save={save}/>;
}
const root=createRoot(document.getElementById('root'));
if(new URLSearchParams(location.search).has('floorplan')){
  const canvas=document.createElement('canvas');
  canvas.width=2;canvas.height=2;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#803020';ctx.fillRect(0,0,2,2);
  window.fixtureImage=canvas.toDataURL('image/png');
  root.render(<FloorplanFixture/>);
}else root.render(<Fixture/>);
