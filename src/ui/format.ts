const NONE = '無資料';

export const percent = (v: number | null): string => (v === null ? NONE : `${Math.round(v)}%`);

export function visibility(m: number | null): string {
  if (m === null) return NONE;
  if (m < 1000) return `${Math.round(m / 100) * 100} 公尺`;
  return `${m < 10_000 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} 公里`;
}

export const temperature = (v: number | null): string => (v === null ? NONE : `${Math.round(v)}°C`);

/** 風速以公尺／秒顯示，為台灣氣象預報慣用單位 */
export const wind = (kmh: number | null): string =>
  kmh === null ? NONE : `${(kmh / 3.6).toFixed(1)} m/s`;
