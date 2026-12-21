import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {boundedLedgerRead} from './shared-fixed-cost-timeout.js';
import {sameSharedFixedCostRecord} from '../experiments/shared-fixed-cost-edit.js';
import {previewSharedFixedCostMigration,planSharedFixedCostLink,planSharedFixedCostUnlink} from '../experiments/shared-fixed-cost-migration.js';
const autoRefreshInterval=60_000;
const checkedTime=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const yen=n=>Number(n).toLocaleString('ja-JP')+'円';
const categories=[['housing','住居'],['food','食費'],['daily','日用品'],['utilities','光熱費'],['communication','通信'],['dining','外食'],['furniture','家具・家電'],['moving','引越し'],['transport','交通'],['leisure','娯楽'],['other','その他'],['unknown','未分類']];
const paymentDetails=r=>{
 const annual=r.cycle==='annual';
 const monthEnd=annual&&r.day>[31,28,31,30,31,30,31,31,30,31,30,31][r.paymentMonth-1];
 const date=monthEnd?`毎年${r.paymentMonth}月末（${r.day}日設定）`:`${annual?`毎年${r.paymentMonth}月`:'毎月'}${r.day}日${!annual&&r.day>28?'（短い月は月末）':''}`;
 return `${date} ・ ${categories.find(([key])=>key===r.category)?.[1]??'未分類'}`;
};
const blank=()=>({name:'',amount:'',day:'',category:'',active:true,cycle:'monthly',paymentMonth:''});
const editValue=r=>({...blank(),name:r.name,amount:String(r.amount),day:String(r.day),category:r.category,active:r.active,cycle:r.cycle??'monthly',paymentMonth:r.paymentMonth?String(r.paymentMonth):''});
const labels={invalid:'入力要確認',ambiguous:'複数候補・要確認','not-found':'家計簿に同名なし','possible-match':'対応付け候補','needs-review':'金額・周期・停止状態を確認',linked:'家計簿で管理中','linked-missing':'対応先が見つかりません','linked-duplicate':'対応付けが重複しています','already-linked':'別の記録と対応付け済み'};

export function SharedFixedCosts({connect,rows,email,enabled=true,saveLinks,readOnly=false,beginRedirect,resumeRedirect=false,onResume,leaveGuard}){
 const [uncertain,setUncertain]=useState(null),[stage,setStage]=useState('');
 const [session,setSession]=useState(null),[snapshot,setSnapshot]=useState(null),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const editorHeading=useRef(null),draftId=draft?.id;
 useEffect(()=>{if(draftId){const heading=editorHeading.current;heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'center'})}},[draftId]);
 const current=useRef(null),alive=useRef(false),lock=useRef(false),generation=useRef(0),resumed=useRef(false),lastLoadAttempt=useRef(null);
 const dirty=Boolean(uncertain||draft&&JSON.stringify(draft.value)!==JSON.stringify(draft.old?editValue(draft.old):blank()));
 useLayoutEffect(()=>{
  if(!leaveGuard)return;
  const guard=()=>!lock.current&&(!dirty||window.confirm(uncertain?'固定費の保存結果を確認できていません。確認せずに画面を移動しますか？':'未保存の固定費入力があります。破棄して画面を移動しますか？'));
  leaveGuard.current=guard;
  return()=>{if(leaveGuard.current===guard)leaveGuard.current=null};
 },[leaveGuard,dirty,uncertain]);
 useEffect(()=>{
  if(!dirty&&!busy)return;
  const warn=event=>{event.preventDefault();event.returnValue=''};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty,busy]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;const s=current.current;current.current=null;if(s)void s.close().catch(()=>{})}},[]);
 function invalidate(){
  generation.current++;current.current=null;
  if(alive.current){setSession(null);setSnapshot(null);setDraft(null);setUncertain(null);setError('家計簿の認証が切り替わりました。再接続してください。');setNotice('')}
 }
 async function run(action){
  if(lock.current||!enabled)return;
  lock.current=true;setBusy(true);setStage('');setError('');setNotice('');
  try{await action()}catch(cause){if(alive.current)setError(({ 'ledger/redirect-start-timeout':'Google認証画面への移動が完了しませんでした。Safariの通常タブで開き直して再接続してください。','ledger/redirect-unavailable':'この端末で画面を切り替える認証が利用できません。Safariの通常タブで開いてください。','ledger/redirect-invalid':'Google再認証を確認できませんでした。同じアカウントで接続をやり直してください。','ledger/credential-timeout':'家計簿のGoogle認証情報の交換が完了しませんでした。通信を確認してください。','auth/invalid-credential':'家計簿でGoogle認証情報を受理できません。管理者に連携用OAuthクライアントの許可設定を確認してください。','ledger/auth-timeout':'Google認証が45秒以内に完了しませんでした。Safariの通常タブで開き直し、Googleの選択画面を確認して再試行してください。', 'ledger/member-timeout':'家計簿の利用権限確認が時間内に完了しませんでした。通信を確認して再接続してください。', 'ledger/load-timeout':'固定費の取得が時間内に完了しませんでした。最新の固定費を再取得してください。', 'ledger/not-member':'家計簿で利用が承認されていません。管理者に家計簿の利用登録を確認してください。', 'auth/unauthorized-domain':'新生活ノートからの家計簿ログインが未承認です。管理者に認証ドメインを確認してください。', 'auth/popup-blocked':'ログイン画面がブロックされました。Safariで開き直して再試行してください。', 'auth/popup-closed-by-user':'ログイン画面を閉じました。再接続できます。', 'permission-denied':'家計簿のアクセス権限を確認してください。' })[cause?.code]??'家計簿の処理を確認できませんでした。通信・ログイン・権限を確認して再試行してください。')}
  finally{lock.current=false;if(alive.current){setBusy(false);setStage('')}}
 }
 async function reload(s,clear=true){
  const g=generation.current;
  lastLoadAttempt.current=Date.now();
  if(clear)setSnapshot(null);
  let result;
  setStage('load');
  try{result=await boundedLedgerRead(()=>s.store.load(),20000,'ledger/load-timeout')}catch(cause){if(alive.current&&current.current===s&&generation.current===g)setSnapshot(null);throw cause}
  if(!alive.current||current.current!==s||generation.current!==g)return;
  setSnapshot({...result,checkedAt:Date.now()});
  return result;
 }
 async function start(resume=false){
  await run(async()=>{
   const g=generation.current;
   setStage('auth');
   if(beginRedirect&&!resume){await beginRedirect();return}
   const s=await connect({email,onInvalidated:()=>{if(generation.current===g)invalidate()},onProgress:stage=>{if(alive.current&&generation.current===g)setStage(stage)}});
   if(!alive.current||generation.current!==g){await s.close();return}
   current.current=s;setSession(s);
   await reload(s);
  });
 }
 useEffect(()=>{if(resumeRedirect&&enabled&&!resumed.current){resumed.current=true;onResume?.();void start(true)}},[resumeRedirect,enabled]);
 // Refresh on returning to the visible page, never while editing or saving.
 // Rate-limit attempts (including failures); no polling or new subscription.
 useLayoutEffect(()=>{
  if(!session||!enabled||draft||uncertain)return;
  const onVisible=()=>{
   if(document.visibilityState!=='visible'||!alive.current||lock.current||current.current!==session)return;
   const last=lastLoadAttempt.current;
   if(last!==null&&Date.now()-last<autoRefreshInterval)return;
   void run(()=>reload(session,false));
  };
  document.addEventListener('visibilitychange',onVisible);
  return()=>document.removeEventListener('visibilitychange',onVisible);
 },[session,enabled,draft,uncertain]);
 async function disconnect(){
  if(draft&&!window.confirm(uncertain?'固定費の保存結果を確認できていません。確認せずに接続を解除しますか？':'編集中の固定費を破棄して接続を解除しますか？'))return;
  await run(async()=>{const s=current.current;generation.current++;current.current=null;setSession(null);setSnapshot(null);setDraft(null);setUncertain(null);if(s)await s.close()});
 }
 async function refresh(){
  if(draft&&!uncertain&&!window.confirm('編集中の固定費を破棄して再取得しますか？'))return;
  await run(async()=>{
   if(!uncertain)setDraft(null);
   const result=await reload(current.current);
   if(!result||!uncertain)return;
   const fresh=result.rows.find(r=>r.id===uncertain.id);
   const fields=['name','amount','day','category','active','cycle','paymentMonth'];
   if(fresh&&fields.every(k=>fresh[k]===uncertain.value[k])){
    setDraft(null);setUncertain(null);setNotice('最新データに同じ内容が登録されていることを確認しました。再登録は不要です。');return;
   }
   const old=uncertain.old;
   if(!old&&!fresh||sameSharedFixedCostRecord(old,fresh)){
    setUncertain(null);setNotice('保存前の状態を確認しました。保持した入力で再試行できます。');return;
   }
   setError('最新の固定費は入力内容と異なります。入力は保持しています。現在の登録内容を確認し、取消後に開き直してください。');
  });
 }
 function change(key,value){if(uncertain)return;setDraft(d=>({...d,value:{...d.value,[key]:value}}))}
 async function save(event){
  event.preventDefault();if(readOnly||!draft||!snapshot||!current.current||uncertain)return;
  const d=draft,s=current.current,g=generation.current,v=d.value;
  if(!v.name.trim()||!v.category||!v.amount||!v.day||v.cycle==='annual'&&!v.paymentMonth)return;
  const value={name:v.name.trim(),amount:Number(v.amount),day:Number(v.day),category:v.category,active:v.active,...(v.cycle==='annual'?{cycle:'annual',paymentMonth:Number(v.paymentMonth)}:{})};
  if(!window.confirm('家計簿の共用固定費「'+value.name+'」を保存しますか？'))return;
  await run(async()=>{
   try{await s.store.save(d.id,value,d.old)}catch{if(alive.current&&generation.current===g){setUncertain({id:d.id,old:d.old,value});setSnapshot(null);setError('保存結果を確認できませんでした。二重登録防止のため、入力は保持しています。最新の固定費を再取得して確認してください。')}return}
   if(!alive.current||current.current!==s||generation.current!==g)return;
   setDraft(null);setNotice('家計簿の共用固定費を保存しました。');
   try{await reload(s)}catch{if(alive.current&&generation.current===g)setError('保存は成功しましたが、最新データの取得に失敗しました。再取得してください。')}
  });
 }
 async function linkEntry(entry){
  if(readOnly||!saveLinks||!current.current||!snapshot||draft||uncertain)return;
  if(!window.confirm('この費用を家計簿で管理しますか？ 新生活の元の金額・メモは保持し、独立集計から除外します。'))return;
  await run(async()=>{
   const s=current.current,g=generation.current,fresh=await reload(s,false);
   if(!fresh||!alive.current||generation.current!==g||current.current!==s)return;
   const change=planSharedFixedCostLink(rows,fresh.rows,entry.key,entry.candidates[0].id);
   if(!await saveLinks([change]))throw Error('link save failed');
   if(alive.current&&generation.current===g)setNotice('対応付けを保存しました。家計簿の固定費自体は変更していません。');
  });
 }
 async function unlinkEntry(entry){
  if(readOnly||!saveLinks||draft||uncertain)return;
  if(!window.confirm('対応付けを解除して、新生活の元の金額を独立集計に戻しますか？ 家計簿側の固定費は変更しません。'))return;
  await run(async()=>{const g=generation.current;if(!await saveLinks([planSharedFixedCostUnlink(rows,entry.key)]))throw Error('unlink save failed');if(alive.current&&generation.current===g)setNotice('対応付けを解除しました。')});
 }
 const migration=snapshot?previewSharedFixedCostMigration(rows,snapshot.rows):null;
 return <section className="data-card" aria-label="家計簿の共用固定費">
  <h3>家計簿の共用固定費</h3>{readOnly&&<p role="status">接続確認中：閲覧のみ。登録・編集・対応付けはまだできません。</p>}<p className="muted">{readOnly?'家計簿の最新の共用固定費を確認します。':'家計簿と同じ固定費を編集します。'}個人家計・支払明細は対象外です。既存の生活費見積もりは別に保持し、合算しません。</p>{session&&<p className="muted">接続中は画面に戻った際に自動で再取得します（前回の取得開始から1分以上・編集中を除く）。すぐに反映する場合は「最新の固定費を取得」を押してください。</p>}
  {!session?<button type="button" className="button primary" disabled={!enabled||busy} onClick={()=>void start()}>家計簿に接続</button>:<div className="record-actions"><button type="button" className="button secondary" disabled={!enabled||busy} onClick={()=>void refresh()}>最新の固定費を取得</button><button type="button" className="button secondary" disabled={!enabled||busy} onClick={()=>void disconnect()}>接続を解除</button></div>}
  {busy&&<p role="status">{({auth:beginRedirect?'Google再認証・家計簿への接続を確認中…':'Google認証を確認中…（最大45秒）',member:'家計簿の利用権限を確認中…',load:'家計簿の固定費を取得中…'})[stage]??'処理中…'}</p>}{error&&<p role="alert" className="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {session&&!snapshot&&<p className="muted">最新の固定費は未取得です。</p>}
  {snapshot&&<><p className="muted">{busy&&stage==='load'?'再取得中・表示は前回取得時点：':'最終取得：'}{checkedTime.format(snapshot.checkedAt)}（日本時間）</p><dl><dt>月払い合計</dt><dd>{yen(snapshot.monthly)}/月</dd><dt>年払い合計</dt><dd>{yen(snapshot.annualFees)}/年</dd><dt>年間合計（月払い×12＋年払い）</dt><dd>{yen(snapshot.annualTotal)}/年</dd><dt>月平均</dt><dd>{yen(snapshot.monthlyAverage)}/月</dd></dl><p className="muted">年間合計は有効な固定費の予定額です。実際の支払額や新生活の見積もりは含みません。</p>
    {!readOnly&&<button type="button" className="button primary" disabled={!enabled||busy||Boolean(draft)} onClick={()=>setDraft({id:crypto.randomUUID(),old:null,value:blank()})}>共用固定費を追加</button>}
    <ul className="upcoming">{snapshot.rows.map(r=><li key={r.id}>{readOnly?<p>{r.name}{!r.active?'（停止中）':''} {yen(r.amount)}{r.cycle==='annual'?'/年':'/月'}</p>:<button type="button" disabled={!enabled||busy||Boolean(draft)} onClick={()=>setDraft({id:r.id,old:r,value:editValue(r)})}><span>{r.name}{!r.active?'（停止中）':''}</span><span>{yen(r.amount)}{r.cycle==='annual'?'/年':'/月'} 編集</span></button>}<p className="muted">{paymentDetails(r)}</p></li>)}</ul>
    {migration?.requiresReview&&<details><summary>既存の確定費の照合候補 {migration.entries.length}件</summary><p className="muted">同じ費用を二重登録しないよう比較してください。既存記録の削除・自動対応付け・合算はしません。金額と周期が一致する候補だけ明示的に対応付けできます。</p><ul>{migration.entries.map(e=><li key={e.key}><strong>{e.title}：{labels[e.status]}</strong><p>{e.linked?'新生活（移行前の記録）：':'新生活：'}{yen(e.amount)}{e.cycle==='annual'?'/年':'/月'}</p>{e.candidates.map(c=><p key={c.id}>家計簿：{c.name} {yen(c.amount)}{c.cycle==='annual'?'/年':'/月'}{!c.active?'（停止中）':''}</p>)}{!readOnly&&saveLinks&&e.status==='possible-match'&&<button type="button" className="button secondary" disabled={!enabled||busy||Boolean(draft)} onClick={()=>void linkEntry(e)}>「{e.title}」を家計簿と対応付け</button>}{!readOnly&&saveLinks&&e.linked&&<button type="button" className="button secondary" disabled={!enabled||busy||Boolean(draft)} onClick={()=>void unlinkEntry(e)}>「{e.title}」の対応付けを解除</button>}{!readOnly&&e.status==='not-found'&&<button type="button" className="button secondary" disabled={!enabled||busy||Boolean(draft)} onClick={()=>setDraft({id:crypto.randomUUID(),old:null,value:{...blank(),name:e.title,amount:String(e.amount),cycle:e.cycle}})}>「{e.title}」の登録案を作成</button>}</li>)}</ul></details>}
  </>}
  {uncertain&&<p className="muted">保存結果の確認が必要です。最新の固定費を取得すると、登録済みか再試行可能かを確認します。取得できるまで入力の取消・再編集はできません。</p>}
  {!readOnly&&draft&&<form onSubmit={save}><fieldset disabled={!enabled||busy}><legend ref={editorHeading} tabIndex={-1}>{draft.old?'共用固定費を編集':'共用固定費を追加'}</legend>
    <label>名称<input disabled={Boolean(uncertain)} required maxLength={120} value={draft.value.name} onChange={e=>change('name',e.target.value)}/></label>
    <label>支払周期<select disabled={Boolean(uncertain)} value={draft.value.cycle} onChange={e=>change('cycle',e.target.value)}><option value="monthly">月払い</option><option value="annual">年払い</option></select></label>
    <label>金額（円）<input disabled={Boolean(uncertain)} type="number" min="1" max="100000000" step="1" required value={draft.value.amount} onChange={e=>change('amount',e.target.value)}/></label>
    {draft.value.cycle==='annual'&&<label>支払月<input disabled={Boolean(uncertain)} type="number" min="1" max="12" step="1" required value={draft.value.paymentMonth} onChange={e=>change('paymentMonth',e.target.value)}/></label>}
    <label>支払日<input disabled={Boolean(uncertain)} type="number" min="1" max="31" step="1" required value={draft.value.day} onChange={e=>change('day',e.target.value)}/></label>
    <label>費目<select disabled={Boolean(uncertain)} required value={draft.value.category} onChange={e=>change('category',e.target.value)}><option value="">選択してください</option>{categories.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
    <label><input disabled={Boolean(uncertain)} type="checkbox" checked={draft.value.active} onChange={e=>change('active',e.target.checked)}/>予定に含める</label>
    <div className="record-actions"><button type="submit" className="button primary" disabled={!snapshot||Boolean(uncertain)}>共用固定費を保存</button><button type="button" className="button secondary" disabled={Boolean(uncertain&&!snapshot)} onClick={()=>{if(uncertain&&!window.confirm('取得した固定費と入力内容が異なります。保持した入力を破棄しますか？'))return;setDraft(null);setUncertain(null)}}>取消</button></div>
  </fieldset></form>}
 </section>
}
