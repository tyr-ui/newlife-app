import {shiftCalendarDay,validDay} from './model.js';

// Pure prototype contract, not a storage schema. Anchors belong to one event.
// Completed tasks have a frozen deadline; excluded tasks do not count as pending.
// Blank values are not guessed, including an anchor that is merely proposed.
export function eventDeadline(task, anchors) {
  if (task.excluded === true) return {day:'',source:'excluded'};
  if (task.completed === true) return {day:validDay(task.completedDue)?task.completedDue:'',source:'completed'};
  if (task.manualDue !== undefined && task.manualDue !== null && task.manualDue !== '') {
    return validDay(task.manualDue)?{day:task.manualDue,source:'manual'}:{day:'',source:'invalid-manual'};
  }
  if (typeof task.anchorId !== 'string' || !task.anchorId.trim() || !Array.isArray(anchors)) return {day:'',source:'unresolved'};
  const matches = anchors.filter(anchor=>anchor?.id===task.anchorId);
  if (matches.length!==1 || matches[0].confirmed!==true) return {day:'',source:'unresolved'};
  const day=shiftCalendarDay(matches[0].day,task.offsetDays);
  return day?{day,source:'relative'}:{day:'',source:'unresolved'};
}

// Freeze only on an explicit completion. Reopening clears the frozen date,
// allowing the existing manual or relative deadline to resolve again.
export function eventCompletionPatch(task, anchors, completed) {
  if (typeof completed!=='boolean') throw Error('完了状態が無効です。');
  if (task.excluded===true) throw Error('対象外の項目は完了に変更できません。');
  if (completed && task.completed===true) return {};
  if (!completed && task.completed!==true) return {};
  return completed?{completed:true,completedDue:eventDeadline(task,anchors).day}:{completed:false,completedDue:''};
}
