import type { Place } from './types';
import { normalizeName, searchBuiltIn } from './places';

const ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
const HAN = /\p{Script=Han}/u;

/**
 * API 只比對特定寫法（例如查「台東」沒有台灣的結果，查「臺東」才有），
 * 因此把常見的台／臺、有無「市」都試一次。
 */
export function queryVariants(query: string): string[] {
  const q = query.trim();
  if (!q) return [];
  if (!HAN.test(q)) return [q];
  const base = q.replaceAll('台', '臺');
  const withCity = /[市縣鄉鎮區島山]$/.test(base) ? base.replace(/(?<=..)市$/, '') : `${base}市`;
  return [...new Set([q, base, withCity])];
}

export interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  country_code?: string;
  admin1?: string;
  admin2?: string;
}

const regionNames = new Intl.DisplayNames(['zh-Hant-TW'], { type: 'region' });

function regionName(code: string | undefined): string {
  if (!code) return '';
  try {
    return regionNames.of(code) ?? '';
  } catch {
    return '';
  }
}

/** 將 API 結果整理成繁體中文地點；toTraditional 負責簡轉繁 */
export function toPlace(r: GeocodingResult, toTraditional: (s: string) => string): Place | null {
  if (!r.timezone || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return null;
  // 台灣的 admin1 是過時的省級名稱，改用縣市；其他國家只採用有中文的行政區名
  const area = r.country_code === 'TW' ? r.admin2 : r.admin1;
  const parts = [area && HAN.test(area) ? toTraditional(area) : '', regionName(r.country_code)];
  const name = toTraditional(r.name);
  return {
    id: `geo:${r.id}`,
    name,
    detail: parts.filter((p) => p && p !== name).join('・'),
    lat: r.latitude,
    lng: r.longitude,
    tz: r.timezone,
  };
}

let converter: Promise<(s: string) => string> | null = null;

/** 簡轉繁字典只在第一次搜尋時載入 */
function loadConverter(): Promise<(s: string) => string> {
  converter ??= import('./traditional').then(
    (m) => m.toTraditional,
    (err: unknown) => {
      converter = null;
      throw err;
    },
  );
  return converter;
}

async function fetchVariant(name: string): Promise<GeocodingResult[]> {
  const params = new URLSearchParams({ name, language: 'zh', count: '8', format: 'json' });
  const res = await fetch(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`地點搜尋回應 ${res.status}`);
  const json = (await res.json()) as { results?: GeocodingResult[] };
  return json.results ?? [];
}

const isNear = (a: Place, b: Place): boolean =>
  Math.abs(a.lat - b.lat) < 0.1 && Math.abs(a.lng - b.lng) < 0.1 &&
  normalizeName(a.name).slice(0, 2) === normalizeName(b.name).slice(0, 2);

/** 合併內建與線上結果；台灣地點優先，並去除重複 */
export function mergePlaces(builtIn: Place[], online: Place[]): Place[] {
  const sorted = [...online].sort(
    (a, b) => Number(b.tz === 'Asia/Taipei') - Number(a.tz === 'Asia/Taipei'),
  );
  const out: Place[] = [];
  for (const p of [...builtIn, ...sorted]) {
    if (!out.some((q) => q.id === p.id || isNear(q, p))) out.push(p);
  }
  return out.slice(0, 10);
}

/** 全部查詢都失敗才視為錯誤 */
export async function searchPlaces(query: string): Promise<Place[]> {
  const [convert, ...settled] = await Promise.all([
    loadConverter(),
    ...queryVariants(query).map((v) =>
      fetchVariant(v).catch(() => null),
    ),
  ]);
  if (settled.every((r) => r === null)) throw new Error('地點搜尋失敗');
  const online = settled
    .flatMap((r) => r ?? [])
    .map((r) => toPlace(r, convert))
    .filter((p): p is Place => p !== null);
  return mergePlaces(searchBuiltIn(query), online);
}
