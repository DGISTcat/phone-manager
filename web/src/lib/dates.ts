const pad = (n: number) => String(n).padStart(2, '0');

/** ISO, 'yyyy-MM-dd HH:mm', 'yyyy.MM.dd', 'yyyyMMdd' 등을 Date로. 시간대 표기가 없으면 기기 시간(한국) 기준 */
export function parseDate(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim();
  if (/T.*([+-]\d{2}:?\d{2}|Z)$/.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  const m = s.match(/^(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})일?(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
    return isNaN(d.getTime()) ? null : d;
  }
  const c = s.match(/^(\d{4})(\d{2})(\d{2})(?:\s*(\d{2}):?(\d{2}))?/);
  if (c) return new Date(+c[1], +c[2] - 1, +c[3], +(c[4] ?? 0), +(c[5] ?? 0));
  return null;
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const localStamp = (d: Date) => `${dayKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function startOfDay(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** 최근 n일의 날짜 키 (오래된 것 → 오늘) */
export function lastDays(n: number, today = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => dayKey(addDays(today, i - n + 1)));
}

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

export function minutesLabel(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}
