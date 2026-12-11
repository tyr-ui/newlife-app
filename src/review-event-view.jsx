import {useState} from 'react';
import {eventDeadline,eventCompletionPatch} from './event-deadlines.js';
import {summarizeEventBudget} from './event-budget.js';
import {makeReviewEvent,appendReviewTask,appendReviewCost} from './event-review-records.js';
import {shiftCalendarDay,validDay} from './model.js';
import './review-event-view.css';

const yen=n=>n===null?'未設定':n.toLocaleString('ja-JP')+'円';
const seed=today=>[
 {id:'ceremony',name:'架空の式典準備',budgetGoal:20000,anchors:[{id:'a',name:'申込日',day:shiftCalendarDay(today,14),confirmed:true},{id:'b',name:'実施日',day:'',confirmed:false}],
 tasks:[{id:'t1',name:'申込書を確認',anchorId:'a',offsetDays:-3,completed:false},{id:'t2',name:'予約内容を確認',anchorId:'b',offsetDays:-7,completed:false},{id:'t3',name:'任意の記念品を検討',anchorId:'b',offsetDays:-14,completed:false}],
 costs:[{id:'c1',eventId:'ceremony',name:'架空の会場サービス',included:true,referenceLow:3000,referenceHigh:6000,budget:5000,quote:4500,contract:null},{id:'c2',eventId:'ceremony',name:'架空の記念品',included:true,referenceLow:1000,referenceHigh:3000,budget:null,quote:null,contract:null}]},
 {id:'outing',name:'架空の旅行準備',budgetGoal:10000,anchors:[{id:'a',name:'出発日',day:shiftCalendarDay(today,30),confirmed:true}],tasks:[{id:'t1',name:'持ち物を確認',anchorId:'a',offsetDays:-2,completed:false}],costs:[{id:'c1',eventId:'outing',name:'架空の移動費',included:true,budget:7000,quote:null,contract:null}]}
];
const dueLabel={relative:'基準日から計算',manual:'手動設定',unresolved:'基準日未確定・期限なし','invalid-manual':'日付を確認',completed:'完了時点',excluded:'対象外'};
function MoneyInput({label,value,onChange}){
 return <label>{label}<input aria-label={label} type="number" inputMode="numeric" min="0" max="100000000" step="1" value={value??''} onChange={e=>{const raw=e.target.value,n=Number(raw);if(raw==='')onChange(null);else if(Number.isSafeInteger(n)&&n>=0&&n<=100000000)onChange(n);}}/></label>;
}
function AddReviewRecord({label,add}){
 const [error,setError]=useState('');
 return <details className="event-add"><summary>{label}</summary><form aria-label={label} onSubmit={e=>{
  e.preventDefault();const form=e.currentTarget;
  try{add(new FormData(form).get('name'));form.reset();setError('')}catch(issue){setError(issue instanceof Error?issue.message:'登録内容を確認してください。')}
 }}><label>名称<input name="name" maxLength={80} required onChange={()=>setError('')}/></label><button type="submit" className="button secondary">{label}</button>{error&&<p role="alert">{error}</p>}</form></details>;
}
export function ReviewEventView({today,close}){
 const [events,setEvents]=useState(()=>seed(today)),[eventId,setEventId]=useState('ceremony');
 const [taskFilter,setTaskFilter]=useState('all');
 const event=events.find(e=>e.id===eventId),summary=summarizeEventBudget(event,event.costs);
 const update=fn=>setEvents(prev=>prev.map(e=>e.id===eventId?fn(e):e));
 const changeAnchor=(id,patch)=>update(e=>({...e,anchors:e.anchors.map(a=>a.id===id?{...a,...patch}:a)}));
 const changeTask=(id,patch)=>update(e=>({...e,tasks:e.tasks.map(t=>t.id===id?{...t,...patch}:t)}));
 const changeCost=(id,patch)=>update(e=>({...e,costs:e.costs.map(c=>c.id===id?{...c,...patch}:c)}));
 const pending=event.tasks.filter(t=>!t.completed&&!t.excluded);
 const filtered=event.tasks.filter(t=>taskFilter==='all'||taskFilter==='pending'&&!t.completed&&!t.excluded||taskFilter==='unset'&&!t.completed&&!t.excluded&&!eventDeadline(t,event.anchors).day||taskFilter==='completed'&&t.completed||taskFilter==='excluded'&&t.excluded);
 return <section className="portal-planned review-event" aria-label="ライフイベント管理試作">
 <div className="concept-heading"><h3>ライフイベント管理</h3><button type="button" onClick={close}>閉じる</button></div>
 <p>架空データの操作試作です。変更はこの画面を閉じると失われます。本番への保存・個人／共用権限・家計簿連携は未実装です。</p>
 <label>イベントを選択<select aria-label="イベントを選択" value={eventId} onChange={e=>{setEventId(e.target.value);setTaskFilter('all')}}>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
 <AddReviewRecord label="架空イベントを追加" add={name=>{const next=makeReviewEvent(events,crypto.randomUUID(),name);setEvents(prev=>[...prev,next]);setEventId(next.id);setTaskFilter('all')}}/>
 <h3>{event.name}</h3><p>未完了 {pending.length}件 ／ 期限未設定 {pending.filter(t=>!eventDeadline(t,event.anchors).day).length}件</p>
 <details open><summary>基準日</summary>{event.anchors.map(a=><div className="event-record" key={a.id}>
 <label>{a.name}<input aria-label={a.name} type="date" value={a.day} onChange={e=>changeAnchor(a.id,{day:e.target.value,confirmed:false})}/></label>
 <label className="event-check"><input type="checkbox" checked={a.confirmed} disabled={!validDay(a.day)} onChange={e=>changeAnchor(a.id,{confirmed:e.target.checked})}/>{a.name}を確定</label>
 </div>)}<p>日付の変更時は未確定に戻ります。確定後に相対期限を再計算します。</p></details>
 <details open><summary>やること（イベント内）</summary><AddReviewRecord key={event.id+'-task'} label="やることを追加" add={name=>{const next=appendReviewTask(event,crypto.randomUUID(),name);update(()=>next);setTaskFilter('all')}}/><label>表示するやること<select aria-label="表示するやること" value={taskFilter} onChange={e=>setTaskFilter(e.target.value)}>{[['all','全件'],['pending','未完了'],['unset','期限未設定'],['completed','完了'],['excluded','対象外']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>{!filtered.length&&<p>該当するやることはありません。</p>}{filtered.map(t=>{const due=eventDeadline(t,event.anchors);return <article className="event-record" key={t.id} aria-label={t.name}>
 <h4>{t.name}</h4><p>{due.day||'期限未設定'} ／ {dueLabel[due.source]}</p>
 <label className="event-check"><input type="checkbox" checked={Boolean(t.excluded)} disabled={t.completed} onChange={e=>changeTask(t.id,{excluded:e.target.checked})}/>対象外にする</label>
 <label className="event-check"><input type="checkbox" checked={t.completed} disabled={t.excluded} onChange={e=>update(current=>({...current,tasks:current.tasks.map(row=>row.id===t.id?{...row,...eventCompletionPatch(row,current.anchors,e.target.checked)}:row)}))}/>完了</label>
 {!t.completed&&!t.excluded&&<details><summary>期限を設定</summary><label>基準日<select aria-label="期限の基準日" value={t.anchorId} onChange={e=>changeTask(t.id,{anchorId:e.target.value})}>{event.anchors.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>相対日数（前はマイナス）<input type="number" aria-label="相対日数" min="-3650" max="3650" step="1" value={t.offsetDays??''} onChange={e=>{const raw=e.target.value,n=Number(raw);if(raw==='')changeTask(t.id,{offsetDays:null});else if(Number.isSafeInteger(n)&&Math.abs(n)<=3650)changeTask(t.id,{offsetDays:n})}}/></label><label>手動期限<input aria-label="手動期限" type="date" value={t.manualDue??''} onChange={e=>changeTask(t.id,{manualDue:e.target.value})}/></label>{t.manualDue&&<button type="button" className="button secondary" onClick={()=>changeTask(t.id,{manualDue:''})}>相対期限に戻す</button>}</details>}
 </article>})}</details>
 <details open><summary>費用（イベント内）</summary><AddReviewRecord key={event.id+'-cost'} label="費用項目を追加" add={name=>{const next=appendReviewCost(event,crypto.randomUUID(),name);update(()=>next)}}/><MoneyInput label="予算目標" value={event.budgetGoal} onChange={budgetGoal=>update(e=>({...e,budgetGoal}))}/>
 <div className="event-record" aria-label="イベント予算集計"><p>支払見込み（入力済み分） <strong>{yen(summary.totals.forecast)}</strong></p><p>見込み未入力 {summary.missingForecast}件 ／ 対象外 {summary.excluded}件</p><p>予算との差額 {summary.remaining===null?'算出できません':yen(summary.remaining)}</p><p>実支払額：家計簿未連携</p><p>採用予算 {yen(summary.totals.budget)} ／ 見積 {yen(summary.totals.quote)} ／ 契約 {yen(summary.totals.contract)}（それぞれ入力済み分、合算しません）</p></div>
 {event.costs.map(c=><article className="event-record" key={c.id} aria-label={c.name}><h4>{c.name}</h4><label className="event-check"><input type="checkbox" checked={c.included} onChange={e=>changeCost(c.id,{included:e.target.checked})}/>費用の集計対象</label>{c.referenceLow!=null&&<p>参考価格 {yen(c.referenceLow)}〜{yen(c.referenceHigh)}（集計外）</p>}{c.included&&<><MoneyInput label="採用予算" value={c.budget} onChange={budget=>changeCost(c.id,{budget})}/><MoneyInput label="見積額" value={c.quote} onChange={quote=>changeCost(c.id,{quote})}/><MoneyInput label="契約額" value={c.contract} onChange={contract=>changeCost(c.id,{contract})}/></>}</article>)}</details>
 <p>入居費用と混ぜず、選択イベントだけを集計しています。既存のタスク・購入品への正式な紐付け、一括取り込み、予約・画像・支払参照は次段階です。</p>
 </section>;
}
