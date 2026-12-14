import {useState} from 'react';
import {shiftCalendarDay} from './model.js';

// Fictional deadlines only. No contract data is inferred from a memo or a fixed cost.
const examples=[
 {id:'cover',kind:'保険',name:'架空の家財保険',dates:[['保険満了日',14]]},
 {id:'network',kind:'契約',name:'架空の通信プラン',dates:[['解約申出期限',0],['契約満了日',30]]},
 {id:'care',kind:'契約',name:'架空の保守契約',dates:[['契約満了日',null]]},
 {id:'warranty',kind:'保証',name:'架空の製品保証',itemId:'review-washer',dates:[['保証終了日',7]]},
];

export function ReviewContractDeadlines({today,rows,empty}){
 const [filter,setFilter]=useState('すべて');
 const deadlines=(empty?[]:examples)
  .filter(entry=>filter==='すべて'||entry.kind===filter)
  .flatMap(entry=>entry.dates.map(([label,offset])=>({
   entry,label,day:offset===null?'':shiftCalendarDay(today,offset)
  })))
  .sort((a,b)=>Number(!a.day)-Number(!b.day)||a.day.localeCompare(b.day));
 return <div className="contract-review">
  <p className="muted">架空例・閲覧のみ（通知なし）</p>
  <div role="group" aria-label="期限の種類" className="concept-chips">
   {['すべて','保険','契約','保証'].map(kind=>
    <button type="button" key={kind} aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>{kind}</button>)}
  </div>
  <p role="status">{deadlines.length?'期限 '+deadlines.length+'件（近い順）':'該当する期限はありません。'}</p>
  {deadlines.map(({entry,label,day})=>{
   const item=entry.itemId&&rows.find(r=>r.kind==='items'&&!r.deleted&&r.data.id===entry.itemId);
   return <article key={entry.id+label} className="data-card">
    <h3>{label} <wbr/>{day?<time dateTime={day}>{day===today?'今日 ':''}{day.replaceAll('-','/')}</time>:'期限未定'}</h3>
    <p>{entry.name}</p>
    {entry.itemId&&(item?<details>
     <summary>対象の備品を見る</summary>
     <p>{item.data.name}（{item.data.status}）</p>
    </details>:<p className="muted">対象の備品が見つかりません。</p>)}
   </article>;
  })}
 </div>;
}
