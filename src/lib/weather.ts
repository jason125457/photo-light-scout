import type { HourlyPoint, WeatherData } from './types';

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

const FIELDS = {
  cloud: 'cloud_cover',
  low: 'cloud_cover_low',
  mid: 'cloud_cover_mid',
  high: 'cloud_cover_high',
  visibility: 'visibility',
  rain: 'precipitation_probability',
  temp: 'temperature_2m',
  wind: 'wind_speed_10m',
} as const satisfies Record<Exclude<keyof HourlyPoint, 't'>, string>;

type FieldKey = keyof typeof FIELDS;

export function forecastUrl(lat: number, lng: number): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lng.toFixed(3),
    hourly: Object.values(FIELDS).join(','),
    timezone: 'auto',
    // 以絕對時間傳回，避免當地時間字串在日光節約時間切換時產生歧義
    timeformat: 'unixtime',
    // 從當地今天 00:00 起算；多抓一天讓離線快取撐久一點
    forecast_days: '4',
  });
  return `${ENDPOINT}?${params}`;
}

export function parseForecast(json: unknown, fetchedAt: number): WeatherData {
  const root = json as { timezone?: unknown; hourly?: Record<string, unknown> } | null;
  const hourly = root?.hourly;
  const times = hourly?.time;
  if (!hourly || !Array.isArray(times) || times.length === 0 || typeof root?.timezone !== 'string') {
    throw new Error('天氣資料格式不符');
  }
  const read = (key: FieldKey, i: number): number | null => {
    const column = hourly[FIELDS[key]];
    const v: unknown = Array.isArray(column) ? column[i] : null;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  return {
    fetchedAt,
    tz: root.timezone,
    hours: times.map((t: number, i) => ({
      t: t * 1000,
      cloud: read('cloud', i),
      low: read('low', i),
      mid: read('mid', i),
      high: read('high', i),
      visibility: read('visibility', i),
      rain: read('rain', i),
      temp: read('temp', i),
      wind: read('wind', i),
    })),
  };
}

export async function fetchWeather(lat: number, lng: number): Promise<WeatherData> {
  const res = await fetch(forecastUrl(lat, lng), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`天氣服務回應 ${res.status}`);
  return parseForecast(await res.json(), Date.now());
}
