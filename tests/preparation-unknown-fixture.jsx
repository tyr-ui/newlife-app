import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Preparation} from '../src/preparation.jsx';
import '../src/style.css';

const rows=[
  {kind:'measurements',key:'entry',data:{title:'玄関の通路幅',area:'玄関',when:'鍵を受け取ったら'}},
  {kind:'measurements',key:'depth',data:{title:'玄関の通路奥行き',area:'玄関',when:'鍵を受け取ったら',checked:true}},
  {kind:'measurements',key:'room',data:{title:'居室の通路幅',area:'居室',when:'鍵を受け取ったら'}},
  {kind:'measurements',key:'day',data:{title:'玄関の通路高さ',area:'玄関',when:'入居当日'}},
];
const meta={timezone:'Asia/Tokyo',moveInDate:'2028-03-01',moveInConfirmed:false};
function Fixture(){
  const [view,setView]=useState({});
  return <main className="content"><Preparation rows={rows} meta={meta} view={view} patchView={patch=>setView(old=>({...old,...patch}))} enabled={false}/></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
