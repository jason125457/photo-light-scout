import type { HorizonData, HorizonHour, HorizonPoint, LightEvent } from './types';
import { destinationPoint, normalizeLng, type Coordinates } from './geo';
import { ENDPOINT, columnReader, locations } from './weather';

/** 沿太陽方位取樣的距離（公里） */
export const HORIZON_KM = 80;
/** 方位相差不到 1° 時，80 公里外只差約 1.4 公里，遠小於預報網格，共用同一點 */
const SHARE_WITHIN = 1;
/** 快取的取樣點與實際方位相差超過此角度時不採用 */
const MATCH_WITHIN = 5;
/** 地平線只是輔助資料，不讓它拖住拍攝地天氣太久 */
const TIMEOUT = 8_000;

type SunEvent = { event: LightEvent; azimuth: number };
export type HorizonTarget = Omit<HorizonPoint, 'hours'>;

const angleBetween = (a: number, b: number): number => Math.abs(normalizeLng(a - b));

/** 由各拍攝時段的太陽方位算出需要查詢的地平線點，方位接近者合併 */
export function horizonTargets(from: Coordinates, windows: readonly SunEvent[]): HorizonTarget[] {
  const targets: HorizonTarget[] = [];
  for (const { event, azimuth } of windows) {
    if (targets.some((t) => t.event === event && angleBetween(t.azimuth, azimuth) < SHARE_WITHIN)) continue;
    targets.push({ event, azimuth, ...destinationPoint(from, azimuth, HORIZON_KM) });
  }
  return targets;
}

export function horizonUrl(targets: readonly Coordinates[]): string {
  const params = new URLSearchParams({
    latitude: targets.map((p) => p.lat.toFixed(3)).join(','),
    longitude: targets.map((p) => p.lng.toFixed(3)).join(','),
    hourly: 'cloud_cover_low,cloud_cover_mid,cloud_cover_high',
    timeformat: 'unixtime',
    // 地平線點可能在海上或另一個時區，統一從 UTC 昨天起算，確保涵蓋拍攝地的今天與明天
    past_days: '1',
    forecast_days: '4',
  });
  return `${ENDPOINT}?${params}`;
}

/** 回應順序與查詢座標一致；個別地點缺資料時該點為空，由評分端降級 */
export function parseHorizon(json: unknown, targets: readonly HorizonTarget[], fetchedAt: number): HorizonData {
  const list = locations(json);
  if (list.length !== targets.length) throw new Error('地平線資料格式不符');
  return {
    fetchedAt,
    points: targets.map((target, i) => ({ ...target, hours: parseHours(list[i]) })),
  };
}

function parseHours(location: unknown): HorizonHour[] {
  const hourly = (location as { hourly?: Record<string, unknown> } | null)?.hourly;
  if (!hourly || !Array.isArray(hourly.time)) return [];
  const read = columnReader(hourly);
  return hourly.time.map((t: number, i) => ({
    t: t * 1000,
    low: read('cloud_cover_low', i),
    mid: read('cloud_cover_mid', i),
    high: read('cloud_cover_high', i),
  }));
}

/** 找出方位最接近該時段的地平線點；快取跨日後方位只有些微變化，仍可沿用 */
export function findHorizon(data: HorizonData | null | undefined, window: SunEvent): HorizonPoint | null {
  let best: HorizonPoint | null = null;
  let bestAngle = MATCH_WITHIN;
  for (const p of data?.points ?? []) {
    const angle = angleBetween(p.azimuth, window.azimuth);
    if (p.event === window.event && angle < bestAngle) {
      best = p;
      bestAngle = angle;
    }
  }
  return best;
}

export async function fetchHorizon(from: Coordinates, windows: readonly SunEvent[]): Promise<HorizonData> {
  const targets = horizonTargets(from, windows);
  // 永晝或永夜沒有日出日落，不需要查詢
  if (targets.length === 0) return { fetchedAt: Date.now(), points: [] };
  const res = await fetch(horizonUrl(targets), { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`天氣服務回應 ${res.status}`);
  return parseHorizon(await res.json(), targets, Date.now());
}
