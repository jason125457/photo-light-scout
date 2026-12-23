export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function zonedParts(t: number, tz: string): ZonedParts {
  const out: ZonedParts = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const { type, value } of formatterFor(tz).formatToParts(t)) {
    if (type in out) out[type as keyof ZonedParts] = Number(value);
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 該時刻在指定時區的日期，格式 YYYY-MM-DD */
export function dateKey(t: number, tz: string): string {
  const p = zonedParts(t, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function addDays(key: string, days: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * 24 * HOUR).toISOString().slice(0, 10);
}

/** 指定時區與 UTC 的時差（分鐘，東為正） */
export function utcOffsetMinutes(t: number, tz: string): number {
  const p = zonedParts(t, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(t / 1000) * 1000) / MINUTE);
}

/** 當地日期＋整點 → UTC 毫秒 */
export function zonedToUtc(key: string, hour: number, tz: string): number {
  const wall = Date.parse(`${key}T00:00:00Z`) + hour * HOUR;
  const guess = wall - utcOffsetMinutes(wall, tz) * MINUTE;
  return wall - utcOffsetMinutes(guess, tz) * MINUTE;
}

/** 全站統一使用 24 小時制，例如「17:04」；四捨五入到分鐘 */
export function formatTime(t: number, tz: string): string {
  const p = zonedParts(Math.round(t / MINUTE) * MINUTE, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 例如「12/23（三）」 */
export function formatDate(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WEEKDAYS[d.getUTCDay()]}）`;
}

/** 例如「UTC+8」、「UTC+5:30」 */
export function formatOffset(t: number, tz: string): string {
  const m = utcOffsetMinutes(t, tz);
  const abs = Math.abs(m);
  const rest = abs % 60;
  return `UTC${m < 0 ? '−' : '+'}${Math.floor(abs / 60)}${rest ? `:${pad(rest)}` : ''}`;
}

/** 往前取整到 5 分鐘，讓建議時間好記 */
export function floorToFive(t: number): number {
  return Math.floor(t / (5 * MINUTE)) * 5 * MINUTE;
}
