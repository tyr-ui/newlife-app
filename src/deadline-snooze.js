import { shiftCalendarDay, validDay } from './model.js';

// One-tap deadline snooze from the ToDo list ("明日へ" / "1週間後へ").
// Only overdue or due-today tasks/deliveries qualify: a future deadline is
// never pulled earlier, and an unset deadline is never invented here.
// An explicit fixed date moves to today+days. A move-in-relative deadline
// keeps its relative form (the offset grows) so it still tracks the move-in
// date, and only once that date is confirmed and the tentative day is known.
export function snoozePatch(row, meta, today, days) {
  if (!row || row.deleted || !['tasks', 'delivery'].includes(row.kind)) return null;
  if (!validDay(today) || ![1, 7].includes(days)) return null;
  if (row.kind === 'tasks' && row.data.completed === true) return null;
  if (row.kind === 'delivery' && row.data.status === '受取済み') return null;
  const targetDay = shiftCalendarDay(today, days);
  if (!targetDay) return null;
  const field = row.kind === 'delivery' ? 'date' : 'due';
  const explicit = row.data[field];
  if (validDay(explicit)) {
    if (explicit > today) return null;
    return { patch: { [field]: targetDay }, targetDay };
  }
  const offset = row.data.dueOffsetDays;
  if (!meta?.moveInConfirmed || !Number.isSafeInteger(offset)) return null;
  const tentative = shiftCalendarDay(meta.moveInDate, offset);
  if (!tentative || tentative > today) return null;
  const delta = Math.round((Date.parse(targetDay) - Date.parse(tentative)) / 86_400_000);
  const nextOffset = offset + delta;
  if (!Number.isSafeInteger(nextOffset) || Math.abs(nextOffset) > 36500) return null;
  return { patch: { dueOffsetDays: nextOffset }, targetDay };
}
