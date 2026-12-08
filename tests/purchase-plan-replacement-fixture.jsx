import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {PurchaseReview} from '../src/purchase-review.jsx';
import '../src/style.css';
const row=(id,name,extra={})=>({kind:'items',key:'items~'+id,revision:1,deleted:false,data:{id,name,category:'既存分類',qty:1,estimatedPrice:1000,status:'検討中',owned:false,purchasePlanned:true,completed:false,actualPrice:null,...extra}});
function Fixture(){
 const [rows,setRows]=useState([row('a','架空更新品'),row('b','架空所有品',{owned:true,status:'所有',actualPrice:400})]);
 return <main className="content"><PurchaseReview rows={rows} enabled busy={false} saveBatch={async changes=>{setRows(old=>{const next=new Map(old.map(r=>[r.data.id,r]));for(const {record,revision} of changes)next.set(record.data.id,{...record,key:'items~'+record.data.id,revision:revision+1,deleted:false});return [...next.values()]});return true}}/><p data-testid="summary">{JSON.stringify(rows.map(r=>[r.data.id,r.data.qty,r.data.estimatedPrice,r.data.purchasePlanned,r.data.actualPrice]))}</p></main>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
