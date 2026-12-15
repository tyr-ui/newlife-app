// One predicate for both home shortcuts and the ToDo destination.
// 'soon' is the existing all-due-through-seven-days filter.
export function actionPeriodMatches(entry,period){
 const group=entry.group;
 return period==='all'||period===group||period==='soon'&&['overdue','today','soon'].includes(group)||period==='upcoming'&&group==='soon'||period==='due-now'&&['overdue','today'].includes(group)||period==='future'&&['soon','later'].includes(group);
}
export const actionEntries=(entries,separateChores=false)=>separateChores?entries.filter(e=>e.row.kind!=='chores'):entries;
export function dailyActionCounts(entries){
 return Object.fromEntries(['all','due-now','future','unset'].map(period=>[period,entries.filter(e=>actionPeriodMatches(e,period)).length]));
}
