export const CONTENT_RATINGS = [0, 6, 10, 12, 14, 16, 18] as const;
export type ContentRating = (typeof CONTENT_RATINGS)[number];

export const MIN_BIRTH_DATE_ISO = '1900-01-01';

const brazilianCalendar = new Intl.DateTimeFormat('en', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getMaxBirthDateIso(now = new Date()): string {
  const parts = brazilianCalendar.formatToParts(now);
  const year = parts.find((part) => part.type === 'year')!.value;
  const month = parts.find((part) => part.type === 'month')!.value;
  const day = parts.find((part) => part.type === 'day')!.value;
  return `${year}-${month}-${day}`;
}

export function isoDateToLocalDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match || isoDate.startsWith('0000')) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day, 12, 0, 0, 0);

  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export function localDateToIsoDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getAge(birthDate: string, now = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate.startsWith('0000')) return null;
  const parsed = new Date(`${birthDate}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate) return null;

  const todayIso = getMaxBirthDateIso(now);
  const age = Number(todayIso.slice(0, 4)) - Number(birthDate.slice(0, 4))
    - (birthDate.slice(5) > todayIso.slice(5) ? 1 : 0);
  return age >= 0 ? age : null;
}

export function getMaximumContentRating(age: number): ContentRating {
  return CONTENT_RATINGS.findLast((rating) => rating <= age) ?? 0;
}

export function formatBirthDateInput(value: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

export function parseBirthDateInput(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  return getAge(date) === null ? null : date;
}
