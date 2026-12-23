import type { Place, WeatherData } from './types';

const PLACE_KEY = 'pls:place';
const WEATHER_KEY = 'pls:weather';
const MAX_CACHED_PLACES = 12;

type WeatherCache = Record<string, WeatherData>;

// 無痕模式或容量不足時 localStorage 可能丟出例外，一律視為沒有快取
function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存不進去不影響使用 */
  }
}

function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function loadPlace(): Place | null {
  const p = read<Place>(PLACE_KEY);
  return p && typeof p.id === 'string' && typeof p.name === 'string' &&
    Number.isFinite(p.lat) && Number.isFinite(p.lng) && validTimeZone(p.tz)
    ? p
    : null;
}

export const savePlace = (place: Place): void => write(PLACE_KEY, place);

export function loadWeather(placeId: string): WeatherData | null {
  const w = read<WeatherCache>(WEATHER_KEY)?.[placeId];
  if (!w || !Array.isArray(w.hours) || !Number.isFinite(w.fetchedAt)) return null;
  // v1 存下的快取沒有濕度與地平線資料
  const hours = w.hours.map((h) => ({ ...h, humidity: h.humidity ?? null }));
  const horizon = w.horizon && Array.isArray(w.horizon.points) && Number.isFinite(w.horizon.fetchedAt)
    ? w.horizon
    : undefined;
  return { ...w, hours, horizon };
}

export function saveWeather(placeId: string, data: WeatherData): void {
  const cache = { ...read<WeatherCache>(WEATHER_KEY), [placeId]: data };
  const newest = Object.entries(cache)
    .sort(([, a], [, b]) => b.fetchedAt - a.fetchedAt)
    .slice(0, MAX_CACHED_PLACES);
  write(WEATHER_KEY, Object.fromEntries(newest));
}
