import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {List} from '../src/lists.jsx';
import '../src/style.css';
const rows=['家具','家具','家電'].map((category,i)=>({key:'items~demo-'+i,kind:'items',revision:1,deleted:false,data:{id:'demo-'+i,name:'架空品'+i,category,status:'検討中',estimatedPrice:100,qty:1,purchasePlanned:true,owned:false,completed:false}}));
function Fixture(){
 const [view,setView]=useState({group:'家具',status:'consider'});
 return <main className="content"><List kind="items" rows={rows} meta={{}} view={view} patchView={patch=>setView(old=>({...old,...patch}))} enabled={false}/></main>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
