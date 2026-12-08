import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PurchaseReview} from '../src/purchase-review.jsx';
import '../src/style.css';

const item=id=>({kind:'items',key:id,revision:1,data:{id,name:'架空品目'+id,category:'家具',product:'候補',store:'',estimatedPrice:100,status:'検討中',purchasePlanned:true}});
function Fixture(){
  const [rows,setRows]=useState([item('A'),item('B')]);
  const [attempts,setAttempts]=useState(0);
  useEffect(()=>{
    const update=()=>setRows(old=>old.map(r=>r.key==='A'?{...r,revision:2,data:{...r.data,estimatedPrice:120}}:r));
    window.addEventListener('purchase-fixture-peer-update',update);
    return ()=>window.removeEventListener('purchase-fixture-peer-update',update);
  },[]);
  return <main className="content"><PurchaseReview rows={rows} enabled busy={false} saveBatch={async()=>{
    setAttempts(attempts+1);
    return attempts>0;
  }}/><span data-testid="attempts">{attempts}</span></main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
