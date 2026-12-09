import {createRoot} from 'react-dom/client';
import {SharedFixedCosts} from '../src/shared-fixed-costs.jsx';
import '../src/style.css';
let data=[{id:'rent',name:'架空家賃',amount:100000,day:25,category:'housing',active:true}],fail=false,committedError=false,invalidated;
const report=()=>{const monthly=data.filter(r=>r.active&&r.cycle!=='annual').reduce((s,r)=>s+r.amount,0),annualFees=data.filter(r=>r.active&&r.cycle==='annual').reduce((s,r)=>s+r.amount,0);return {rows:data.map(r=>({...r})),monthly,annualFees,monthlyAverage:Math.round((monthly*12+annualFees)/12)}};
window.fixedTest={fail:()=>{fail=true},commitThenFail:()=>{committedError=true},invalidate:()=>invalidated?.(),edit:amount=>{data=[{...data[0],amount}]}};
let connectionError=new URLSearchParams(location.search).get('connectionError');
async function connect({onInvalidated}){if(connectionError){const code=connectionError;connectionError=null;throw Object.assign(Error('fixture connection failure'),{code})}invalidated=onInvalidated;return {close:async()=>{},store:{load:async()=>report(),save:async(id,value)=>{if(fail){fail=false;throw Error('test failure')}data=[...data.filter(r=>r.id!==id),{id,...value}];if(committedError){committedError=false;throw Error('lost response')}}}}}
const rows=[{kind:'guides',key:'rent',data:{title:'架空家賃',amount:100000,costBasis:'月額固定費（確定）'}},{kind:'guides',key:'insurance',data:{title:'架空年会費',amount:12000,costBasis:'年額固定費（確定）'}}];
createRoot(document.getElementById('root')).render(<main className="content"><SharedFixedCosts connect={connect} rows={rows} email="demo@example.invalid"/></main>);
