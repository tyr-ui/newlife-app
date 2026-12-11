import {useState} from 'react';
import {eventDeadline,eventCompletionPatch} from './event-deadlines.js';
import {summarizeEventBudget} from './event-budget.js';
import {makeReviewEvent,appendReviewTask,appendReviewCost} from './event-review-records.js';
import {shiftCalendarDay,validDay,recordKey} from './model.js';
import {projectEventLinks} from './event-record-links.js';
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
function AddReviewRecord({label,add,kind,anchors=[]}){
 const [error,setError]=useState(''),[mode,setMode]=useState(kind==='task'?'none':'blank'),[amountType,setAmountType]=useState('');
 const clearError=()=>setError('');
 const anchorLabel=a=>a.name+'（'+(a.confirmed?a.day:(a.day?a.day+'・未確定':'未確定'))+'）';
 return <details className="event-add"><summary>{label}</summary><form aria-label={label} onSubmit={e=>{
  e.preventDefault();const form=e.currentTarget;
  try{const values=Object.fromEntries(new FormData(form));add(values.name,{...values,deadline:mode,amountState:mode,amountType});form.reset();setMode(kind==='task'?'none':'blank');setAmountType('');setError('')}catch(issue){setError(issue instanceof Error?issue.message:'登録内容を確認してください。')}
 }}><label>名称<input name="name" maxLength={80} required onChange={clearError}/></label>
 {kind==='task'&&<><label>期限の設定方法<select name="deadline" value={mode} onChange={e=>{setMode(e.target.value);clearError()}}><option value="none">期限なし</option><option value="manual">手動期限</option><option value="relative">基準日から計算</option></select></label>
 {mode==='manual'&&<label>追加時の手動期限<input name="day" type="date" required onChange={clearError}/></label>}
 {mode==='relative'&&<><label>追加時の基準日<select name="anchorId" required defaultValue="" onChange={clearError}><option value="">選択してください</option>{anchors.map(a=><option value={a.id} key={a.id}>{anchorLabel(a)}</option>)}</select></label><label>追加時の相対日数（前はマイナス）<input name="offset" type="number" min="-3650" max="3650" step="1" required onChange={clearError}/></label></>}</>}
 {kind==='cost'&&<><label>追加時の金額状態<select value={mode} onChange={e=>{setMode(e.target.value);clearError()}}><option value="blank">未入力</option><option value="undecided">金額未定</option><option value="known">金額を入力</option></select></label>
 {mode==='known'&&<><label>金額の種別<select value={amountType} required onChange={e=>{setAmountType(e.target.value);clearError()}}><option value="">選択してください</option><option value="budget">採用予算</option><option value="quote">見積額</option><option value="contract">契約額</option></select></label><label>追加時の金額（円）<input name="amount" type="number" inputMode="numeric" min="0" max="100000000" step="1" required onChange={clearError}/></label></>}</>}
 <button type="submit" className="button secondary">{label}</button>{error&&<p role="alert">{error}</p>}</form></details>;
}
export function ReviewEventView({today,close,rows=[],meta={}}){
 const [events,setEvents]=useState(()=>seed(today)),[eventId,setEventId]=useState('ceremony');
 const [taskFilter,setTaskFilter]=useState('all');
 const [links,setLinks]=useState([]),[linkKind,setLinkKind]=useState('tasks'),[linkKey,setLinkKey]=useState('');
 const [primary,setPrimary]=useState(()=>new Map());
 const assigned=new Set(links.filter(l=>l.eventId===eventId).map(l=>recordKey(l.kind,l.recordId)));
 const options=rows.filter(r=>r.kind===linkKind&&!r.deleted&&!assigned.has(r.key));
 const linked=projectEventLinks(eventId,links,rows,meta,primary,events);
 const allocate=(key,target)=>setPrimary(prev=>{const next=new Map(prev);next.set(key,target);return next});
 const attach=()=>{
  const row=options.find(r=>r.key===linkKey);
  if(!row)return;
  const next=[...links,{eventId,kind:row.kind,recordId:row.data.id}];
  projectEventLinks(eventId,next,rows,meta,primary,events);
  setLinks(next);setLinkKey('');
 };
 const detach=key=>{
  setLinks(prev=>prev.filter(l=>l.eventId!==eventId||recordKey(l.kind,l.recordId)!==key));
  setPrimary(prev=>{if(prev.get(key)!==eventId)return prev;const next=new Map(prev);next.delete(key);return next});
 };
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
 <label>イベントを選択<select aria-label="イベントを選択" value={eventId} onChange={e=>{setEventId(e.target.value);setTaskFilter('all');setLinkKey('')}}>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
 <AddReviewRecord label="架空イベントを追加" add={name=>{const next=makeReviewEvent(events,crypto.randomUUID(),name);setEvents(prev=>[...prev,next]);setEventId(next.id);setTaskFilter('all');setLinkKey('')}}/>
 <h3>{event.name}</h3><p>未完了 {pending.length}件 ／ 期限未設定 {pending.filter(t=>!eventDeadline(t,event.anchors).day).length}件</p>
 <details open><summary>基準日</summary>{event.anchors.map(a=><div className="event-record" key={a.id}>
 <label>{a.name}<input aria-label={a.name} type="date" value={a.day} onChange={e=>changeAnchor(a.id,{day:e.target.value,confirmed:false})}/></label>
 <label className="event-check"><input type="checkbox" checked={a.confirmed} disabled={!validDay(a.day)} onChange={e=>changeAnchor(a.id,{confirmed:e.target.checked})}/>{a.name}を確定</label>
 </div>)}<p>日付の変更時は未確定に戻ります。確定後に相対期限を再計算します。</p></details>
 <details open><summary>やること（イベント内）</summary><AddReviewRecord key={event.id+'-task'} label="やることを追加" kind="task" anchors={event.anchors} add={(name,options)=>{const next=appendReviewTask(event,crypto.randomUUID(),name,options);update(()=>next);setTaskFilter('all')}}/><label>表示するやること<select aria-label="表示するやること" value={taskFilter} onChange={e=>setTaskFilter(e.target.value)}>{[['all','全件'],['pending','未完了'],['unset','期限未設定'],['completed','完了'],['excluded','対象外']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>{!filtered.length&&<p>該当するやることはありません。</p>}{filtered.map(t=>{const due=eventDeadline(t,event.anchors);return <article className="event-record" key={t.id} aria-label={t.name}>
 <h4>{t.name}</h4><p>{due.day||'期限未設定'} ／ {dueLabel[due.source]}</p>
 <label className="event-check"><input type="checkbox" checked={Boolean(t.excluded)} disabled={t.completed} onChange={e=>changeTask(t.id,{excluded:e.target.checked})}/>対象外にする</label>
 <label className="event-check"><input type="checkbox" checked={t.completed} disabled={t.excluded} onChange={e=>update(current=>({...current,tasks:current.tasks.map(row=>row.id===t.id?{...row,...eventCompletionPatch(row,current.anchors,e.target.checked)}:row)}))}/>完了</label>
 {!t.completed&&!t.excluded&&<details><summary>期限を設定</summary><label>基準日<select aria-label="期限の基準日" value={t.anchorId} onChange={e=>changeTask(t.id,{anchorId:e.target.value})}>{event.anchors.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>相対日数（前はマイナス）<input type="number" aria-label="相対日数" min="-3650" max="3650" step="1" value={t.offsetDays??''} onChange={e=>{const raw=e.target.value,n=Number(raw);if(raw==='')changeTask(t.id,{offsetDays:null});else if(Number.isSafeInteger(n)&&Math.abs(n)<=3650)changeTask(t.id,{offsetDays:n})}}/></label><label>手動期限<input aria-label="手動期限" type="date" value={t.manualDue??''} onChange={e=>changeTask(t.id,{manualDue:e.target.value})}/></label>{t.manualDue&&<button type="button" className="button secondary" onClick={()=>changeTask(t.id,{manualDue:''})}>相対期限に戻す</button>}</details>}
 </article>})}</details>
 <details open><summary>費用（イベント内）</summary><AddReviewRecord key={event.id+'-cost'} label="費用項目を追加" kind="cost" add={(name,options)=>{const next=appendReviewCost(event,crypto.randomUUID(),name,options);update(()=>next)}}/><MoneyInput label="予算目標" value={event.budgetGoal} onChange={budgetGoal=>update(e=>({...e,budgetGoal}))}/>
 <div className="event-record" aria-label="イベント予算集計"><p>支払見込み（入力済み分） <strong>{yen(summary.totals.forecast)}</strong></p><p>見込み未入力 {summary.missingForecast-summary.undecidedForecast}件 ／ 金額未定 {summary.undecidedForecast}件 ／ 対象外 {summary.excluded}件</p><p>予算との差額 {summary.remaining===null?'算出できません':yen(summary.remaining)}</p><p>実支払額：家計簿未連携</p><p>採用予算 {yen(summary.totals.budget)} ／ 見積 {yen(summary.totals.quote)} ／ 契約 {yen(summary.totals.contract)}（それぞれ入力済み分、合算しません）</p></div>
 {event.costs.map(c=><article className="event-record" key={c.id} aria-label={c.name}><h4>{c.name}</h4><label className="event-check"><input type="checkbox" checked={c.included} onChange={e=>changeCost(c.id,{included:e.target.checked})}/>費用の集計対象</label>{c.referenceLow!=null&&<p>参考価格 {yen(c.referenceLow)}〜{yen(c.referenceHigh)}（集計外）</p>}{!c.included&&<p>保存済み金額（集計外）：採用予算 {yen(c.budget??null)} ／ 見積 {yen(c.quote??null)} ／ 契約 {yen(c.contract??null)}{c.undecided?' ／ 金額未定':''}</p>}{c.included&&<><label className="event-check"><input type="checkbox" checked={c.undecided===true} disabled={[c.budget,c.quote,c.contract].some(v=>v!=null)} onChange={e=>changeCost(c.id,{undecided:e.target.checked})}/>金額未定</label>{c.undecided&&<p>金額は集計せず、予算との差額は確定しません。入力すると未定を解除します。</p>}<MoneyInput label="採用予算" value={c.budget} onChange={budget=>changeCost(c.id,{budget,...(budget!==null?{undecided:false}:{})})}/><MoneyInput label="見積額" value={c.quote} onChange={quote=>changeCost(c.id,{quote,...(quote!==null?{undecided:false}:{})})}/><MoneyInput label="契約額" value={c.contract} onChange={contract=>changeCost(c.id,{contract,...(contract!==null?{undecided:false}:{})})}/></>}</article>)}</details>
 <details open><summary>既存の手続き・購入品を参照</summary>
 <section aria-label="既存記録の参照">
 <p>既存の架空記録を複製せず参照します。元の項目は変更しません。複数イベントから参照できます。費用を計上する先は1つだけ選びます。参照解除で元の記録は削除しません。</p>
 <label>記録の種類<select aria-label="参照する記録の種類" value={linkKind} onChange={e=>{setLinkKind(e.target.value);setLinkKey('')}}><option value="tasks">手続き</option><option value="items">購入品</option></select></label>
 <label>既存の記録<select aria-label="参照する既存記録" value={linkKey} onChange={e=>setLinkKey(e.target.value)}><option value="">選択してください</option>{options.map(row=><option key={row.key} value={row.key}>{row.data.title??row.data.name}</option>)}</select></label>
 <button type="button" className="button secondary" disabled={!options.some(row=>row.key===linkKey)} onClick={attach}>イベントに紐付ける</button>
 {linked.tasks.map(t=><article className="event-record" key={t.key} aria-label={t.title}><h4>{t.title}</h4><p>{t.completed?'完了':'未完了'} ／ {t.due||'期限未設定'}</p><button type="button" className="button secondary" onClick={()=>detach(t.key)}>紐付けを解除</button></article>)}
 {linked.costs.map(c=><article className="event-record" key={c.key} aria-label={c.name}><h4>{c.name}</h4><p>{c.included?'見込み '+yen(c.forecast):'購入対象外（集計外）'}</p><p>記録済み購入実額 {yen(c.recordedActual)}</p>
 <p>{c.allocation==='here'?'このイベントで計上中':c.allocation==='elsewhere'?'計上先：'+events.find(e=>e.id===c.primaryEventId)?.name:c.allocation==='review'?'計上先を確認':'計上対象外'}</p>
 {c.included&&c.allocation!=='here'&&<button type="button" className="button secondary" onClick={()=>{if(c.allocation==='elsewhere'&&!window.confirm('このイベントへ計上先を変更しますか？'))return;allocate(c.key,eventId)}}>このイベントに計上</button>}
 <button type="button" className="button secondary" onClick={()=>detach(c.key)}>紐付けを解除</button></article>)}
 {linked.unavailable.map(r=><article className="event-record" key={r.key}><p>参照先が確認できません。集計に含めていません。</p><button type="button" className="button secondary" onClick={()=>detach(r.key)}>紐付けを解除</button></article>)}
 <p aria-label="参照購入品の集計">このイベントに計上する購入品の見込み（入力済み分） {yen(linked.forecast)} ／ 未入力 {linked.missingForecast}件 ／ 計上先要確認 {linked.unassigned}件 ／ 参照先未確認 {linked.unavailable.length}件</p>
 <p>全イベントの参照した未完了手続き（重複除外） {linked.uniquePending}件</p>
 <p>この参照集計は試作のため、上のイベント費用や既存の入居予算には加算しません。購入実額は支払済み額ではありません。</p>
 </section></details>
 <p>入居費用と混ぜず、選択イベントだけを集計しています。参照の保存、一括取り込み、予約・画像・支払参照は次段階です。</p>
 </section>;
}
