import {useState} from 'react';
import {tables} from './schema.js';
import {effectiveDay,hasEstimate,includesPurchase} from './model.js';

// Review-only prototype. No network, API key, persistent draft, or write access.
// Explicit allowlist: never export notes, contact details, URLs, images, owner IDs,
// whole records, account data, or another app's data.
const types={tasks:'手続き',items:'購入品'};
const purposes={'plan':'準備の優先順位を整理','budget':'予算・購入候補を見直す'};
export function buildConsultation({purpose,scope,rows,selected,meta}){
 if(!Object.hasOwn(purposes,purpose)||scope!=='review-demo'||!Array.isArray(selected)||!selected.length)return '';
 const chosen=rows.filter(r=>!r.deleted&&Object.hasOwn(types,r.kind)&&selected.includes(r.key)).slice(0,20);
 if(!chosen.length)return '';
 const records=chosen.map(r=>{
  const d=r.data,record={種類:types[r.kind],名称:String(d[tables[r.kind].title]??'').slice(0,100)};
  if(r.kind==='tasks'){record.期限=effectiveDay('tasks',d,meta)||'未確定';record.完了=d.completed===true;}
  if(r.kind==='items'){record.購入対象=includesPurchase(d);record.仮予算=hasEstimate(d)?d.estimatedPrice:null;}
  return record;
 });
 return '以下は架空のレビュー用データです。実在の個人情報ではありません。\n相談目的：'+purposes[purpose]+'\n未確定値を推測せず、提案と事実を区別してください。登録は利用者が確認して行います。\n'+JSON.stringify(records,null,2);
}
export function ReviewAIConsult({rows,meta,compact=false}){
 const [purpose,setPurpose]=useState(''),[scope,setScope]=useState(''),[selected,setSelected]=useState([]),[preview,setPreview]=useState(''),[notice,setNotice]=useState('');
 const candidates=rows.filter(r=>!r.deleted&&Object.hasOwn(types,r.kind));
 const invalidate=()=>{setPreview('');setNotice('')};
 const draft=buildConsultation({purpose,scope,rows,selected,meta});
 const current=preview&&preview===draft;
 async function copy(){
  if(!current)return;
  try{await navigator.clipboard.writeText(preview);setNotice('コピーしました。ChatGPT・Museへの貼り付けはご自身で行ってください。')}
  catch{setNotice('自動コピーできませんでした。下のテキストを選択してコピーしてください。')}
 }
 return <section className={'concept-card portal-ai'+(compact?' portal-ai-compact':'')} aria-label="AIに相談する">{!compact&&<><h2>AIに相談する</h2><p>選んだ架空の記録だけを相談用テキストにします。自動送信・自動登録は行いません。</p></>}
 <details><summary>{compact?'AIに相談する':'相談内容を作成'}</summary>{compact&&<p>選んだ架空の記録だけを相談用テキストにします。自動送信・自動登録は行いません。</p>}
 <label>相談目的<select aria-label="相談目的" value={purpose} onChange={e=>{setPurpose(e.target.value);invalidate()}}><option value="">選択してください</option>{Object.entries(purposes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <label>対象範囲<select aria-label="対象範囲" value={scope} onChange={e=>{setScope(e.target.value);invalidate()}}><option value="">選択してください</option><option value="review-demo">架空デモの選択した記録のみ</option></select></label>
 <p>対象 {selected.length}/20件。名称・期限・完了・購入対象・仮予算のみ。個人情報やメモは含めません。</p>
 <div className="portal-ai-list">{candidates.map(r=><label key={r.key}><input type="checkbox" checked={selected.includes(r.key)} disabled={!selected.includes(r.key)&&selected.length>=20} onChange={e=>{setSelected(old=>e.target.checked?[...old,r.key]:old.filter(k=>k!==r.key));invalidate()}}/>{types[r.kind]}：{r.data[tables[r.kind].title]}</label>)}</div>
 {!candidates.length&&<p>選択できる記録がありません。</p>}
 <button className="button secondary" disabled={!draft} onClick={()=>{setPreview(draft);setNotice('')}}>内容をプレビュー</button>
 {current&&<><label>相談用テキスト<textarea aria-label="相談用テキスト" readOnly value={preview} rows={8} onFocus={e=>e.target.select()}/></label><button className="button secondary" onClick={copy}>相談用テキストをコピー</button></>}
 {notice&&<p role="status">{notice}</p>}
 </details></section>;
}
