import {useState} from 'react';
import {tables} from './schema.js';
import {buildLiveConsultation,liveConsultPurposes,liveConsultTypes} from './live-ai-consult.js';
export function LiveAIConsult({rows,meta,initialOpen=false}){
 const [purpose,setPurpose]=useState(''),[question,setQuestion]=useState(''),[selected,setSelected]=useState([]),[includeNames,setIncludeNames]=useState(false),[preview,setPreview]=useState(''),[approved,setApproved]=useState(false),[notice,setNotice]=useState('');
 const candidates=rows.filter(r=>!r.deleted&&Object.hasOwn(liveConsultTypes,r.kind));
 const invalidate=()=>{setPreview('');setApproved(false);setNotice('')};
 const draft=buildLiveConsultation({purpose,scope:'live-selected',rows,selected,meta,includeNames,question});
 const current=Boolean(preview)&&preview===draft;
 // Say why the preview is unavailable instead of leaving a dead disabled button:
 // plan/budget need selected records; other purposes need records or a question.
 const previewHint=draft?'':!purpose?'相談目的を選んでください。':['plan','budget'].includes(purpose)&&!selected.length?'この目的では、対象の記録を1件以上選んでください。':!selected.length&&!question.trim()?'相談したいことを入力するか、対象の記録を選んでください。':'';
 async function copy(){
  if(!current||!approved)return;
  try{await navigator.clipboard.writeText(preview);setNotice('コピーしました。外部AIへ貼り付けるかはご自身で判断してください。')}
  catch{setNotice('自動コピーできません。端末のコピー機能を使用してください。')}
 }
 return <section className="concept-card portal-ai portal-ai-compact" aria-label="AIに相談する">
 <details open={initialOpen||undefined}><summary>AIに相談する</summary>
 <p>選んだ記録から相談文を作成します。自動送信・自動登録なし。相手の情報は了承を得てから共有してください。</p>
 <label>相談目的<select aria-label="相談目的" value={purpose} onChange={e=>{setPurpose(e.target.value);invalidate()}}><option value="">選択してください</option>{Object.entries(liveConsultPurposes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <label>相談したいこと（自由入力）<textarea aria-label="相談したいこと" value={question} maxLength={2000} rows={3} onChange={e=>{setQuestion(e.target.value);invalidate()}} placeholder="個人情報を含めず、相談したい内容を入力"/></label><p className="concept-muted">献立・家計など他アプリのデータは自動取得しません。自由入力と選んだ記録だけを使います。</p><details><summary>対象の記録を選ぶ（{selected.length}件）</summary><p>対象 {selected.length}/20件。期限・完了・購入対象・仮予算を含めます。連絡先、メモ、画像、リンク、IDは含めません。</p>
 <label><input type="checkbox" checked={includeNames} onChange={e=>{setIncludeNames(e.target.checked);invalidate()}}/>項目名も含める（氏名などが含まれないか確認）</label>
 <div className="portal-ai-list">{candidates.map(r=><label key={r.key}><input type="checkbox" checked={selected.includes(r.key)} disabled={!selected.includes(r.key)&&selected.length>=20} onChange={e=>{setSelected(old=>e.target.checked?[...old,r.key]:old.filter(k=>k!==r.key));invalidate()}}/>{liveConsultTypes[r.kind]}：{r.data[tables[r.kind].title]}</label>)}</div>
 {!candidates.length&&<p>選択できる記録がありません。</p>}
 <button type="button" className="button secondary" onClick={()=>{setSelected([]);invalidate()}}>選択を解除</button></details>
 {previewHint&&<p className="concept-muted" id="ai-preview-hint" role="status">{previewHint}</p>}<button type="button" className="button secondary" disabled={!draft} aria-describedby={previewHint?'ai-preview-hint':undefined} onClick={()=>{setPreview(draft);setApproved(false);setNotice('')}}>内容をプレビュー</button>
 {current&&<><label>相談用テキスト<textarea aria-label="相談用テキスト" readOnly value={preview} rows={8}/></label><label><input type="checkbox" checked={approved} onChange={e=>{setApproved(e.target.checked);setNotice('')}}/>内容と外部共有の可否を確認した</label><button type="button" className="button secondary" disabled={!approved} onClick={copy}>相談用テキストをコピー</button></>}
 {notice&&<p role="status">{notice}</p>}
 </details><p className="concept-muted">例：献立・家計・旅行・契約・自由相談</p></section>;
}
