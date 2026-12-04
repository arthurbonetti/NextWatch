export function getLocalDayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

function hashTitleId(id: string): number {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

export function selectDailyTitles<T extends { id: string }>(titles: readonly T[], day: number): T[] {
  if (titles.length < 2) return titles.slice();

  const ordered = [...titles].sort((a, b) => hashTitleId(a.id) - hashTitleId(b.id) || a.id.localeCompare(b.id));
  const limit = Math.min(8, ordered.length);
  const step = Math.min(limit, ordered.length - 1);
  const offset = (day * step) % ordered.length;
  return [...ordered.slice(offset), ...ordered.slice(0, offset)].slice(0, limit);
}
