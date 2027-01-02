import {useState} from 'react';
import {contractKinds,contractDeadlineRows,contractCandidates,emptyContract} from './contract-deadlines.js';

export function ContractFields({value,set,invalid,items=[],startOpen=false,suggestedKind=''}){
 const [expanded,setExpanded]=useState(startOpen||Boolean(value.kind));
 if(invalid)return <p role="status" className="muted">以前の契約分類を読み取れません。元の情報は変更しません。</p>;
 const selected=items.find(r=>r.data.id===value.itemId);
 return <details className="data-card" open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)}><summary>保険・契約・保証の設定</summary>
 <label>契約の種類<select aria-label="契約の種類" value={value.kind} onChange={event=>{const kind=event.target.value;if(value.kind&&kind!==value.kind&&(value.endDate||value.cancelBy||value.itemId)&&!window.confirm('種類を変更すると入力済みの期限・対象備品をリセットしますか？'))return;set(kind?{...emptyContract(),kind}:emptyContract())}}><option value="">指定しない（通常のメモ）</option>{contractKinds.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 {suggestedKind&&value.kind===suggestedKind&&<p className="muted">種類を候補から仮選択しました。確認して保存すると登録されます。期限は自分で入力してください。</p>}
 {startOpen&&!value.kind&&<p className="muted">先に契約の種類を選ぶと期限の入力欄が表示されます。</p>}
 {value.kind&&<><label>{value.kind==='insurance'?'保険満了日':value.kind==='warranty'?'保証終了日':'契約満了日'}<input type="date" value={value.endDate} onChange={event=>set({...value,endDate:event.target.value})}/></label>
 {value.kind!=='warranty'&&<label>解約申出期限<input type="date" value={value.cancelBy} onChange={event=>set({...value,cancelBy:event.target.value})}/></label>}
 {value.kind==='warranty'&&<label>対象の備品<select aria-label="対象の備品" value={value.itemId} onChange={event=>set({...value,itemId:event.target.value})}><option value="">指定しない</option>{value.itemId&&!selected&&<option value={value.itemId}>以前の備品（見つかりません）</option>}{items.map(r=><option key={r.key} value={r.data.id}>{r.data.name}</option>)}</select></label>}
 {value.cancelBy&&value.endDate&&value.cancelBy>value.endDate&&<p role="alert">解約申出期限は満了日以前に設定してください。</p>}<p className="muted">期限は明示入力した日付のみ。通知や家計簿の支出登録は行いません。終了済みの契約も現在は一覧に残ります。種類を指定しない場合、期限情報は削除されますがメモは残ります。</p></>}
 </details>;
}

export function ContractDeadlineList({rows,today,open,add,disabled}){
 const [filter,setFilter]=useState('');
 const {entries,invalidRows}=contractDeadlineRows(rows);
 const candidates=contractCandidates(rows);
 const shown=entries.filter(e=>!filter||filter===e.kind);
 return <div className="contract-review"><p className="muted">期限・更新日はここで管理します。保険料などの定期支払いは家計簿の固定費へ。補償額・契約条件とは別です。PDF原本の保管・構造化要約は未対応です（現在は詳細・URLに参照先を記録できます）。</p>
 <div className="concept-chips" role="group" aria-label="期限の種類">{[['','すべて'],...contractKinds].map(([id,name])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{name}</button>)}</div>
 <p role="status">期限 {shown.length}件（近い順）</p>
 {shown.map(e=><article className="data-card" key={e.key}><h3>{e.label} <wbr/>{e.day?<time dateTime={e.day}>{e.day<today?'期限超過 ':e.day===today?'今日 ':''}{e.day.replaceAll('-','/')}</time>:'期限未定'}</h3><p>{e.row.data.title}</p>{e.item&&<p>対象：{e.item.data.name}</p>}{e.itemMissing&&<p className="muted">対象の備品が見つかりません。</p>}<button type="button" className="button secondary" onClick={()=>open(e.row)}>契約情報を開く ›</button></article>)}
 {!shown.length&&<p>該当する期限はありません。</p>}
 {candidates.length>0&&<section aria-label="期限が未登録の候補"><h3>期限が未登録の候補 {candidates.length}件</h3><p className="muted">メモ・固定費に契約らしい記録がありますが、期限が未登録のため上の期限一覧には出ません。開いて種類と期限を設定すると、ここが正本になります。元の記録はそのまま残ります。</p>{candidates.map(row=><article className="data-card" key={row.key}><p>{row.data.title||'無題'}{row.data.topic?'（'+row.data.topic+'）':''}</p><button type="button" className="button secondary" onClick={()=>open(row)}>開いて期限を設定 ›</button></article>)}</section>}
 {invalidRows.length>0&&<p role="status">読み取れない契約分類 {invalidRows.length}件。元のメモを保持しています。</p>}
 <button type="button" className="button secondary" disabled={disabled} onClick={add}>保険・契約・保証を追加 ›</button>
 </div>;
}
