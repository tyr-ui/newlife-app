// Shared one-tap calendar marks. Both members see every item; there is no
// personal scope until a per-user collection with its own Rules exists, so
// the UI never labels an item as personal. Colour is only a visual grouping
// (for example blue for one's own plans, red for the partner, orange for both).
export const counterColors = [
  { id: 'blue', label: '青', value: '#1d4ed8' },
  { id: 'red', label: '赤', value: '#b91c1c' },
  { id: 'orange', label: '橙', value: '#c2410c' },
  { id: 'green', label: '緑', value: '#15803d' },
  { id: 'purple', label: '紫', value: '#7e22ce' },
  { id: 'pink', label: '桃', value: '#be185d' },
  { id: 'teal', label: '青緑', value: '#0f766e' },
  { id: 'gray', label: '灰', value: '#4b5563' },
];
export const counterPresets = [
  { title: '自分の予定', color: 'blue' },
  { title: '相手', color: 'red' },
  { title: '2人', color: 'orange' },
];
const colorIds = new Set(counterColors.map((c) => c.id));
const dayOK = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

// Records created before colours existed have no colour field; derive a
// stable one from the title so old items keep their days untouched.
export function counterColor(d) {
  if (colorIds.has(d?.color)) return counterColors.find((c) => c.id === d.color);
  let hash = 0;
  for (const ch of String(d?.title ?? '')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return counterColors[hash % counterColors.length];
}

export function validateCounter(d) {
  if (!d || typeof d.title !== 'string' || !d.title.trim() || d.title.length > 80
    || typeof d.active !== 'boolean' || !Array.isArray(d.days) || d.days.length > 1095
    || (d.color !== undefined && !colorIds.has(d.color))
    || d.days.some((e, i) => !Array.isArray(e) || e.length !== 2 || !dayOK(e[0])
      || !Number.isInteger(e[1]) || e[1] < 1 || e[1] > 999
      || (i > 0 && e[0] <= d.days[i - 1][0]))) {
    throw Error('ワンタップ記録の項目名・色・日付・回数を確認してください。');
  }
  // Optional per-day recorder (uid). Older records and older clients have no
  // such field and keep working; unknown recorders stay unknown, never guessed.
  if (d.dayActors !== undefined) {
    const marked = new Set(d.days.map((e) => e[0]));
    if (!d.dayActors || typeof d.dayActors !== 'object' || Array.isArray(d.dayActors)
      || Object.entries(d.dayActors).some(([day, actor]) => !marked.has(day)
        || typeof actor !== 'string' || !actor.trim() || actor.length > 200)) {
      throw Error('ワンタップ記録の記録者を確認してください。');
    }
  }
}

export function counterActorOn(d, day) {
  return typeof d?.dayActors?.[day] === 'string' ? d.dayActors[day] : '';
}

export function counterCountOn(d, day) {
  return d.days.find((e) => e[0] === day)?.[1] ?? 0;
}

// Add delta (+1/-1) on a day; a day reaching zero is removed. Adding records
// who marked the day; decrementing keeps the original recorder for the rest.
export function bumpCounter(d, day, delta, actor = '') {
  validateCounter(d);
  if (!dayOK(day) || ![1, -1].includes(delta)) throw Error('日付と操作を確認してください。');
  const days = d.days.map((e) => [...e]);
  const dayActors = { ...(d.dayActors ?? {}) };
  const at = days.findIndex((e) => e[0] === day);
  if (at >= 0) {
    days[at][1] += delta;
    if (days[at][1] <= 0) { days.splice(at, 1); delete dayActors[day]; }
    else if (days[at][1] > 999) throw Error('1日の回数が上限に達しました。');
    else if (delta > 0 && actor) dayActors[day] = actor;
  } else if (delta > 0) {
    if (days.length >= 1095) throw Error('記録日数が上限に達しました。項目を停止して新規作成してください。');
    days.push([day, 1]);
    days.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (actor) dayActors[day] = actor;
  }
  const result = { ...d, days };
  if (Object.keys(dayActors).length) result.dayActors = dayActors;
  else delete result.dayActors;
  validateCounter(result);
  return result;
}

// Calendar tap: mark the day, or clear the mark when tapped again. A legacy
// day with a count above one is cleared as one mark; the UI offers undo and
// a separate decrement so no count is lost silently.
export function toggleCounterDay(d, day, actor = '') {
  validateCounter(d);
  if (!dayOK(day)) throw Error('日付を確認してください。');
  if (counterCountOn(d, day) > 0) {
    const dayActors = { ...(d.dayActors ?? {}) };
    delete dayActors[day];
    const result = { ...d, days: d.days.filter((e) => e[0] !== day).map((e) => [...e]) };
    if (Object.keys(dayActors).length) result.dayActors = dayActors;
    else delete result.dayActors;
    validateCounter(result);
    return result;
  }
  return bumpCounter(d, day, 1, actor);
}

// Month heading swipe: horizontal only; a tap or vertical scroll is not a month change.
export function monthSwipeDelta(dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) < 36 || Math.abs(dx) < 1.5 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

// Future marks are plans, not results: with `today` given, `total` counts only
// days up to today and `planned` counts later days separately. Without it the
// legacy all-days total is kept for older callers.
export function counterMonth(d, yearMonth, today = '') {
  const entries = d.days.filter((e) => e[0].startsWith(yearMonth));
  if (!dayOK(today)) return { entries, total: entries.reduce((sum, e) => sum + e[1], 0), planned: 0 };
  let total = 0, planned = 0;
  for (const [day, count] of entries) { if (day <= today) total += count; else planned += count; }
  return { entries, total, planned };
}
