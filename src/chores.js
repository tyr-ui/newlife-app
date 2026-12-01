
export const choreModes={fixed:'予定日を基準',done:'実施日を基準'};
export const choreTemplates=[
 {title:'キッチンの排水口掃除',category:'キッチン',interval:7},
 {title:'浴室・排水口の掃除',category:'浴室',interval:7},
 {title:'洗濯槽の洗浄',category:'洗濯',interval:30},
 {title:'シーツの洗濯',category:'寝具',interval:7},
 {title:'冷蔵庫の整理',category:'キッチン',interval:7},
 {title:'掃除機のフィルター確認',category:'掃除',interval:30},
 {title:'エアコンのフィルター確認',category:'家電',interval:14},
 {title:'換気扇のフィルター確認',category:'キッチン',interval:30},
];
export const consumableCategory='消耗品';
export const consumableTemplates=[
 {title:'トイレットペーパーの残量確認',category:consumableCategory,interval:7},
 {title:'ティッシュの残量確認',category:consumableCategory,interval:7},
 {title:'ゴミ袋の残量確認',category:consumableCategory,interval:7},
 {title:'洗濯用洗剤の残量確認',category:consumableCategory,interval:14},
 {title:'食器用洗剤の残量確認',category:consumableCategory,interval:14},
 {title:'ハンドソープの残量確認',category:consumableCategory,interval:14},
 {title:'シャンプーの残量確認',category:consumableCategory,interval:14},
];
const titleKey=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,'');
export function templateMatches(rows,template){
 return rows.filter(r=>r.kind==='chores'&&!r.deleted&&titleKey(r.data.title)===titleKey(template.title));
}
export function restockNeededRows(rows){
 return rows.filter(r=>r.kind==='chores'&&!r.deleted&&r.data.active&&r.data.category===consumableCategory&&r.data.restockNeeded===true);
}
export function setRestockNeeded(data,needed){
 validateChore(data);
 if(data.category!==consumableCategory||!data.active||typeof needed!=='boolean')throw Error('有効な消耗品の買い足し状態を確認してください。');
 return {...data,restockNeeded:needed};
}
const dayOK=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const dayNumber=s=>Date.parse(s+'T00:00:00Z')/86400000;
const dayString=n=>new Date(n*86400000).toISOString().slice(0,10);
export function validateChore(d){
 if(typeof d.title!=='string'||!d.title.trim()||d.title.length>120||typeof d.category!=='string'||d.category.length>80||!Object.hasOwn(choreModes,d.mode)||!Number.isInteger(d.interval)||d.interval<1||d.interval>3650||!dayOK(d.nextDue)||typeof d.active!=='boolean'||typeof d.assignee!=='string'||d.assignee.length>80||typeof d.notes!=='string'||d.notes.length>2000||typeof d.url!=='string'||d.url.length>2000)throw Error('家事の名称・周期・次回予定日・入力内容を確認してください。');
 if(d.restockNeeded!==undefined&&(typeof d.restockNeeded!=='boolean'||(d.restockNeeded&&d.category!==consumableCategory)))throw Error('消耗品の買い足し状態が正しくありません。');
 if(d.url){let u;try{u=new URL(d.url)}catch{throw Error('説明書URLを確認してください。')}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('説明書URLはhttpまたはhttpsにしてください。')}
 if(!Array.isArray(d.history)||d.history.length>365||d.history.some((h,i)=>!Array.isArray(h)||h.length!==3||!dayOK(h[0])||!dayOK(h[1])||typeof h[2]!=='string'||!h[2]||h[2].length>128||(i>0&&h[0]<=d.history[i-1][0])))throw Error('完了履歴の形式または上限（365件）を確認してください。');
}
export function completeChore(d,today,actor){
 validateChore(d);
 if(!dayOK(today)||!d.active)throw Error('停止中の家事は完了できません。');
 if(d.history.at(-1)?.[0]>=today)throw Error('今日は完了済みです。');
 if(d.history.length>=365)throw Error('履歴が365件に達しました。旧項目を停止して、新規項目を作成してください。');
 const scheduled=dayNumber(d.nextDue),actual=dayNumber(today);
 const next=d.mode==='done'?actual+d.interval:scheduled+Math.max(1,Math.floor((actual-scheduled)/d.interval)+1)*d.interval;
 const result={...d,nextDue:dayString(next),history:[...d.history,[today,d.nextDue,actor]]};
 validateChore(result);return result;
}
export function choreStatus(d,today){return !d.active?'停止中':d.nextDue<today?'期限超過':d.nextDue===today?'今日が期限':'予定'}

// Active chores only. Overdue records remain visible; the horizon includes today.
export function choreOverview(rows,today){
 if(!dayOK(today))throw Error('日付を確認してください。');
 const end=dayNumber(today)+7;
 const active=rows.filter(row=>row.kind==='chores'&&!row.deleted&&row.data.active&&dayOK(row.data.nextDue));
 const due=active.filter(row=>dayNumber(row.data.nextDue)<=end).sort((a,b)=>a.data.nextDue.localeCompare(b.data.nextDue)||a.data.title.localeCompare(b.data.title,'ja'));
 return {due,overdue:due.filter(row=>row.data.nextDue<today).length,today:due.filter(row=>row.data.nextDue===today).length};
}
