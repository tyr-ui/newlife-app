// Shared one-tap daily counters. Both members see every item; there is no
// personal scope until a per-user collection with its own Rules exists.
export const counterPresets = ['運動', '読書', '早起き'];
const dayOK = (s) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

export function validateCounter(d) {
  if (!d || typeof d.title !== 'string' || !d.title.trim() || d.title.length > 80
    || typeof d.active !== 'boolean' || !Array.isArray(d.days) || d.days.length > 1095
    || d.days.some((e, i) => !Array.isArray(e) || e.length !== 2 || !dayOK(e[0])
      || !Number.isInteger(e[1]) || e[1] < 1 || e[1] > 999
      || (i > 0 && e[0] <= d.days[i - 1][0]))) {
    throw Error('回数記録の項目名・日付・回数を確認してください。');
  }
}

export function counterCountOn(d, day) {
  return d.days.find((e) => e[0] === day)?.[1] ?? 0;
}

// Add delta (+1/-1) on a day; a day reaching zero is removed.
export function bumpCounter(d, day, delta) {
  validateCounter(d);
  if (!dayOK(day) || ![1, -1].includes(delta)) throw Error('日付と操作を確認してください。');
  const days = d.days.map((e) => [...e]);
  const at = days.findIndex((e) => e[0] === day);
  if (at >= 0) {
    days[at][1] += delta;
    if (days[at][1] <= 0) days.splice(at, 1);
    else if (days[at][1] > 999) throw Error('1日の回数が上限に達しました。');
  } else if (delta > 0) {
    if (days.length >= 1095) throw Error('記録日数が上限に達しました。項目を停止して新規作成してください。');
    days.push([day, 1]);
    days.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  const result = { ...d, days };
  validateCounter(result);
  return result;
}

export function counterMonth(d, yearMonth) {
  const entries = d.days.filter((e) => e[0].startsWith(yearMonth));
  return { entries, total: entries.reduce((sum, e) => sum + e[1], 0) };
}
