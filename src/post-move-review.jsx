import {useLayoutEffect,useRef,useState} from 'react';
import {remainingMoveInBudget} from './post-move-mode.js';
import {postMoveUiState,beginPostMoveConfirmation,confirmPostMoveWrite} from './post-move-ui-state.js';

const scenarios={
 past:{moveInDate:'2028-02-29',moveInConfirmed:true},
 today:{moveInDate:'2028-03-03',moveInConfirmed:true},
 changed:{moveInDate:'2028-03-02',moveInConfirmed:true},
 unconfirmed:{moveInDate:'2028-02-29',moveInConfirmed:false},
};
const today='2028-03-03',yen=n=>n.toLocaleString('ja-JP')+'円';
const item=data=>({kind:'items',data:{status:'検討中',...data}});
const samples={
 mixed:[item({actualPrice:7000}),item({estimatedPrice:50000}),item({estimatedPrice:null}),item({estimatedPrice:null}),item({estimatedPrice:null})],
 missing:[item({actualPrice:7000}),item({estimatedPrice:null})],
 zero:[item({actualPrice:7000}),item({estimatedPrice:0})],
};

// Isolated comparison only. Two simulated people share an in-memory mode.
// No real UID, localStorage, Firestore, records or timestamps are written.
export function PostMoveReview(){
 const [actor,setActor]=useState('A'),[deferred,setDeferred]=useState({}),[scenario,setScenario]=useState('past'),[sample,setSample]=useState('mixed');
 const [shared,setShared]=useState({mode:'preparing',switchedForDate:'',by:'',at:'',revision:0}),[confirmation,setConfirmation]=useState(null),[metaRevision,setMetaRevision]=useState(1);
 const confirmMode=confirmation?.target??null;
 const [failNext,setFailNext]=useState(false),[failure,setFailure]=useState(false),[undo,setUndo]=useState(null);
 const sectionRef=useRef(null),origin=useRef(null),focusTarget=useRef(null);
 const [focusVersion,setFocusVersion]=useState(0);
 const requestFocus=target=>{focusTarget.current=target;setFocusVersion(v=>v+1)};
 useLayoutEffect(()=>{
  const target=focusTarget.current;focusTarget.current=null;
  if(!target)return;
  const section=sectionRef.current;
  const node=target==='origin'&&origin.current?.isConnected?origin.current:section?.querySelector('[data-move-focus="'+(target==='origin'?'status':target)+'"]');
  if(node){node.focus({preventScroll:true});node.scrollIntoView({block:'nearest'})}
 },[focusVersion]);
 const meta=scenarios[scenario],metaRow={revision:metaRevision,data:{settings:meta}};
 const observation={state:'verified',value:shared.revision===0?null:{
  mode:shared.mode,switchedForDate:shared.switchedForDate,revision:shared.revision,
  updatedBy:shared.by,updatedAt:{toMillis:()=>shared.revision+1},
 }};
 const context={uid:actor,metaRow,metaVerified:true,observation,today,deferredForDate:deferred[actor],canWrite:true};
 const transition=postMoveUiState(context).transition;
 const totals=remainingMoveInBudget(samples[sample]);
 const clearConfirm=()=>{setConfirmation(null);setFailure(false)};
 const chooseActor=value=>{setActor(value);clearConfirm();setUndo(null)};
 const chooseScenario=value=>{setScenario(value);setMetaRevision(v=>v+1);clearConfirm();setUndo(null)};
 const begin=(event,mode)=>{origin.current=event.currentTarget;setConfirmation(beginPostMoveConfirmation(context,mode));setFailure(false);requestFocus('confirm')};
 const cancel=()=>{clearConfirm();requestFocus('origin')};
 const apply=()=>{
  if(!confirmation)return;
  let planned;
  try{({planned}=confirmPostMoveWrite(context,confirmation))}catch{clearConfirm();setUndo(null);requestFocus('status');return}
  if(failNext){setFailNext(false);setFailure(true);requestFocus('failure');return}
  const next={mode:planned.mode,switchedForDate:planned.switchedForDate,by:planned.updatedBy,at:'2028/03/03 10:00（架空）',revision:planned.revision};
  setUndo(['daily','preparing'].includes(shared.mode)?{beforeMode:shared.mode,revision:next.revision,actor,metaRevision}:null);
  setShared(next);clearConfirm();requestFocus('status');
 };
 const undoSwitch=()=>{
  if(!undo||undo.actor!==actor||undo.revision!==shared.revision)return;
  let planned;
  try{({planned}=confirmPostMoveWrite(context,beginPostMoveConfirmation(context,undo.beforeMode,undo)))}catch{setUndo(null);requestFocus('status');return}
  setShared({mode:planned.mode,switchedForDate:planned.switchedForDate,by:planned.updatedBy,at:'2028/03/03 10:00（架空・取り消し）',revision:planned.revision});
  setUndo(null);clearConfirm();requestFocus('status');
 };
 return <section ref={sectionRef} className="concept-card post-move-review" aria-label="入居後モード比較">
  <h2>入居後モード（架空比較）</h2>
  <p className="concept-muted">A・Bは架空の2人です。切替だけ共用、保留は本人・端末ごと。再読み込みで初期状態に戻り、実データや設定は変更しません。</p>
  <label>操作する人<select value={actor} onChange={e=>chooseActor(e.target.value)}><option value="A">A（架空端末）</option><option value="B">B（架空端末）</option></select></label>
  <label>入居日の状態<select value={scenario} onChange={e=>chooseScenario(e.target.value)}><option value="past">確定・入居後</option><option value="today">入居日当日</option><option value="changed">確定日を変更</option><option value="unconfirmed">日付未確定</option></select></label>
  <p>比較上の日付：{today.replaceAll('-','/')} ／ 入居日：{meta.moveInDate.replaceAll('-','/')}</p>
  <p role="status" tabIndex={-1} data-move-focus="status">共用モード：{transition.invalidMode?'設定を確認してください':shared.mode==='daily'?'日常生活':'引っ越し準備'}{shared.by&&' ／ 最終切替：'+shared.by+' '+shared.at}</p>
  <label><input type="checkbox" checked={failNext} onChange={e=>setFailNext(e.target.checked)}/>次の切替保存を失敗させる（架空）</label>
  <button type="button" className="button secondary" onClick={()=>{setShared(s=>({...s,mode:'invalid',revision:s.revision+1,by:actor,at:'2028/03/03 10:00（架空）'}));clearConfirm();setUndo(null);requestFocus('status')}}>不正なモード値を再現</button>
  {transition.invalidMode?<><p role="alert">モードを選び直してください。自動で上書きしません。</p><button type="button" className="button secondary" onClick={e=>begin(e,'preparing')}>引っ越し準備に戻す</button>{transition.eligible&&<button type="button" className="button secondary" onClick={e=>begin(e,'daily')}>日常生活を選ぶ</button>}</>:shared.mode==='daily'?<>{transition.needsDateReview&&<p role="alert">入居日の設定を確認してください。現在の日常モードは維持します。</p>}<button type="button" className="button secondary" onClick={e=>begin(e,'preparing')}>引っ越し準備に戻す</button></>:transition.showProposal?<><p>入居日を過ぎました。日常生活モードに切り替えますか？</p><button type="button" className="button secondary" data-move-focus="propose" onClick={e=>begin(e,'daily')}>日常生活に切り替える</button><button type="button" className="button secondary" onClick={()=>{setDeferred(d=>({...d,[actor]:meta.moveInDate}));clearConfirm();requestFocus('show')}}>この端末では後で</button></>:transition.eligible?<><p>この端末では提案を保留しています。</p><button type="button" className="button secondary" data-move-focus="show" onClick={()=>{setDeferred(d=>({...d,[actor]:''}));requestFocus('propose')}}>切替提案を再表示</button></>:<p>確定した入居日の翌日以降に提案します。</p>}
  {confirmMode&&<div role="group" tabIndex={-1} data-move-focus="confirm" aria-label="共用モードの切替確認"><p>2人の共用モードを{confirmMode==='daily'?'日常生活':'引っ越し準備'}に変更します。記録の削除や完了は行いません。</p>{failure&&<p role="alert" tabIndex={-1} data-move-focus="failure">保存できませんでした（架空）。変更していません。再試行するか取り消してください。</p>}<button type="button" className="button secondary" onClick={cancel}>取り消す</button><button type="button" className="button primary" onClick={apply}>{failure?'切替を再試行':'共用モードを変更'}</button></div>}
  {undo&&!confirmMode&&<button type="button" className="button secondary" onClick={undoSwitch}>直前の切替を元に戻す</button>}
  <h3>引っ越し予算（架空例）</h3>
  <label>金額の状態<select value={sample} onChange={e=>setSample(e.target.value)}><option value="mixed">判明分と未入力</option><option value="missing">未入力のみ</option><option value="zero">明示0円</option></select></label>
  <p>確定実額：{yen(totals.actual)}</p>
  <p aria-label="残り見込み">残り見込み：{totals.knownRemaining===null?'未入力'+totals.missingEstimateCount+'件':totals.missingEstimateCount?'判明分'+yen(totals.knownRemaining)+'＋未入力'+totals.missingEstimateCount+'件':yen(totals.knownRemaining)}</p>
 </section>;
}
