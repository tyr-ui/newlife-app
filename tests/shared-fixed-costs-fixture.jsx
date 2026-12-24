import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SharedFixedCosts} from '../src/shared-fixed-costs.jsx';
import {sharedFixedCostMode} from '../src/shared-fixed-cost-mode.js';
import {boundedLedgerRead} from '../src/shared-fixed-cost-timeout.js';
import {LivingCostSummary} from '../src/list-organize.jsx';
import '../src/style.css';
let data=[{id:'rent',name:'架空家賃',amount:100000,day:25,category:'housing',active:true}],fail=false,committedError=false,invalidated;
if(new URLSearchParams(location.search).has('paymentDetails'))data.push({id:'annual',name:'架空年会費',amount:12000,day:31,category:'communication',active:false,cycle:'annual',paymentMonth:2});
if(new URLSearchParams(location.search).has('annualTotals'))data.push({id:'annual-active',name:'架空保険年払い',amount:12012,day:10,category:'other',active:true,cycle:'annual',paymentMonth:6},{id:'annual-stopped',name:'架空停止済み年会費',amount:24000,day:15,category:'communication',active:false,cycle:'annual',paymentMonth:9});
// In this fixture only, preserve one version across an external edit to test the
// same-timestamp content conflict and keep other existing fixture paths unchanged.
if(new URLSearchParams(location.search).has('versionConflict')){
 const stamp={isEqual:other=>other===stamp};
 data=data.map(r=>({...r,createdBy:'demo-a',updatedBy:'demo-a',createdAt:stamp,updatedAt:stamp}));
}
const report=()=>{const monthly=data.filter(r=>r.active&&r.cycle!=='annual').reduce((s,r)=>s+r.amount,0),annualFees=data.filter(r=>r.active&&r.cycle==='annual').reduce((s,r)=>s+r.amount,0);return {rows:data.map(r=>({...r})),monthly,annualFees,annualTotal:monthly*12+annualFees,monthlyAverage:Math.round((monthly*12+annualFees)/12)}};
window.fixedTest={fail:()=>{fail=true},commitThenFail:()=>{committedError=true},invalidate:()=>invalidated?.(),edit:amount=>{data=[{...data[0],amount}]}};
let connectCalls=0,redirectCalls=0,saveCalls=0,loadCalls=0,failLoad=false;
window.fixedTest.loadCount=()=>loadCalls;
window.fixedTest.failLoad=()=>{failLoad=true};
window.fixedTest.saveCount=()=>saveCalls;
window.fixedTest.counts=()=>({connect:connectCalls,redirect:redirectCalls});
const redirectFixture=new URLSearchParams(location.search).has('redirect');
let connectionError=new URLSearchParams(location.search).get('connectionError'),hang=new URLSearchParams(location.search).has('hangAuth');
async function connect({onInvalidated,onProgress}){connectCalls++;if(hang){hang=false;onProgress('auth');await boundedLedgerRead(()=>new Promise(()=>{}),500,'ledger/auth-timeout')}if(connectionError){const code=connectionError;connectionError=null;throw Object.assign(Error('fixture connection failure'),{code})}invalidated=onInvalidated;return {close:async()=>{},store:{load:async()=>{loadCalls++;if(failLoad){failLoad=false;throw Error('fixture read failure')}return report()},save:async(id,value)=>{saveCalls++;if(fail){fail=false;throw Error('test failure')}data=[...data.filter(r=>r.id!==id),{id,...value}];if(committedError){committedError=false;throw Error('lost response')}}}}}
const rows=[{kind:'guides',key:'rent',revision:1,data:{title:'架空家賃',amount:100000,costBasis:'月額固定費（確定）'}},{kind:'guides',key:'insurance',revision:1,data:{title:'架空年会費',amount:12000,costBasis:'年額固定費（確定）'}}];
function Fixture(){const [records,setRecords]=useState(rows),[resume,setResume]=useState(new URLSearchParams(location.search).has('resume'));const leaveGuard=useRef(null),[screen,setScreen]=useState('cost');return <main className="content">{new URLSearchParams(location.search).has('navigation')&&<nav aria-label="架空の画面切替"><button onClick={()=>{if(leaveGuard.current?.()!==false)setScreen('memo')}}>生活メモへ移動</button><button onClick={()=>{if(leaveGuard.current?.()!==false)setScreen('home')}}>ホームへ移動</button><button onClick={()=>setScreen('cost')}>固定費へ移動</button></nav>}{screen==='cost'&&<SharedFixedCosts leaveGuard={leaveGuard} connect={connect} beginRedirect={redirectFixture?async()=>{redirectCalls++;throw Object.assign(Error('fake redirect timeout'),{code:'ledger/redirect-start-timeout'})}:undefined} resumeRedirect={resume} onResume={()=>setResume(false)} rows={records} email="demo@example.invalid" readOnly={new URLSearchParams(location.search).has('productionMode')?sharedFixedCostMode!=='edit':new URLSearchParams(location.search).has('readOnly')} saveLinks={async changes=>{setRecords(old=>old.map(r=>changes.find(c=>c.record.key===r.key)?.record??r));return true}}/>}<LivingCostSummary rows={records}/></main>}
createRoot(document.getElementById('root')).render(<Fixture/>);
