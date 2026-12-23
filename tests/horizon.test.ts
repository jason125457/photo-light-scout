import { afterEach, describe, expect, it, vi } from 'vitest';
import { destinationPoint, type Coordinates } from '../src/lib/geo';
import {
  HORIZON_KM, fetchHorizon, findHorizon, horizonTargets, horizonUrl, parseHorizon,
} from '../src/lib/horizon';
import { PRESETS } from '../src/lib/places';
import { loadWeather, saveWeather } from '../src/lib/storage';
import { getLightDay, shootingWindows } from '../src/lib/sun';
import { parseForecast } from '../src/lib/weather';
import type { WeatherData } from '../src/lib/types';

/** 以 haversine 獨立驗算距離 */
function distance(a: Coordinates, b: Coordinates): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

const taipei = PRESETS[0]!;
const windowsOn = (...keys: string[]) => keys.flatMap((k) => shootingWindows(getLightDay(k, taipei), taipei));

afterEach(() => vi.unstubAllGlobals());

describe('球面終點', () => {
  it.each([0, 45, 90, 135, 180, 246, 270, 359])('方位 %d° 的距離為 80 公里', (azimuth) => {
    expect(distance(taipei, destinationPoint(taipei, azimuth, 80))).toBeCloseTo(80, 3);
  });

  it('四個正方位的方向正確', () => {
    const go = (azimuth: number) => destinationPoint(taipei, azimuth, 80);
    expect(go(0).lat - taipei.lat).toBeCloseTo(0.7195, 3);
    expect(go(0).lng).toBeCloseTo(taipei.lng, 6);
    expect(go(180).lat).toBeLessThan(taipei.lat);
    expect(go(90).lng - taipei.lng).toBeCloseTo(0.794, 2);
    expect(go(270).lng).toBeLessThan(taipei.lng);
  });

  it('跨越 180 度經線時收斂到有效範圍', () => {
    const fiji = { lat: -17, lng: 179.8 };
    const east = destinationPoint(fiji, 90, 80);
    expect(east.lng).toBeGreaterThan(-180);
    expect(east.lng).toBeLessThan(-179);
    expect(distance(fiji, east)).toBeCloseTo(80, 3);
    expect(destinationPoint({ lat: -17, lng: -179.8 }, 270, 80).lng).toBeGreaterThan(179);
  });

  it('距離為零時停在原地', () => {
    const p = destinationPoint(taipei, 123, 0);
    expect(p.lat).toBeCloseTo(taipei.lat, 9);
    expect(p.lng).toBeCloseTo(taipei.lng, 9);
  });
});

describe('地平線取樣點', () => {
  it.each(['2026-03-20', '2026-06-21', '2026-12-23'])('%s 日出點在東、日落點在西', (key) => {
    const [sunrise, sunset] = horizonTargets(taipei, windowsOn(key));
    expect(sunrise!.event).toBe('sunrise');
    expect(sunrise!.lng).toBeGreaterThan(taipei.lng + 0.6);
    expect(sunset!.event).toBe('sunset');
    expect(sunset!.lng).toBeLessThan(taipei.lng - 0.6);
    for (const p of [sunrise!, sunset!]) expect(distance(taipei, p)).toBeCloseTo(HORIZON_KM, 3);
  });

  it('方位接近的今明兩天共用，差異大則各自取點', () => {
    expect(horizonTargets(taipei, windowsOn('2026-12-23', '2026-12-24'))).toHaveLength(2);
    expect(horizonTargets(taipei, windowsOn('2026-12-23', '2027-02-23'))).toHaveLength(4);
    expect(horizonTargets(taipei, [
      { event: 'sunset', azimuth: 359.8 }, { event: 'sunset', azimuth: 0.3 },
    ])).toHaveLength(1);
  });

  it('多點合併在同一個網址，順序與座標對應', () => {
    const params = new URL(horizonUrl([{ lat: 25.5, lng: 122.3 }, { lat: 24.7, lng: -179.25 }])).searchParams;
    expect(params.get('latitude')).toBe('25.500,24.700');
    expect(params.get('longitude')).toBe('122.300,-179.250');
    expect(params.get('hourly')).toContain('cloud_cover_low');
  });
});

describe('多座標回應', () => {
  const location = (low: number) => ({
    timezone: 'GMT',
    hourly: { time: [3600], cloud_cover_low: [low], cloud_cover_mid: [20], cloud_cover_high: [null] },
  });
  const targets = horizonTargets(taipei, windowsOn('2026-12-23'));

  it('陣列依查詢順序對應', () => {
    const data = parseHorizon([location(12), location(88)], targets, 7);
    expect(data.fetchedAt).toBe(7);
    expect(data.points.map((p) => [p.event, p.hours[0]!.low])).toEqual([['sunrise', 12], ['sunset', 88]]);
    expect(data.points[0]!.hours).toEqual([{ t: 3_600_000, low: 12, mid: 20, high: null }]);
  });

  it('單點回傳物件也能解析', () => {
    expect(parseHorizon(location(30), targets.slice(0, 1), 0).points[0]!.hours[0]!.low).toBe(30);
    expect(parseForecast(location(30), 0).hours[0]!.low).toBe(30);
    expect(parseForecast([location(30)], 0).hours[0]!.low).toBe(30);
  });

  it('個別地點缺資料時只有該點為空', () => {
    expect(parseHorizon([location(12), {}], targets, 0).points.map((p) => p.hours.length)).toEqual([1, 0]);
  });

  it('數量不符或錯誤回應時丟出錯誤', () => {
    expect(() => parseHorizon([location(1)], targets, 0)).toThrow();
    expect(() => parseHorizon({ error: true }, targets, 0)).toThrow();
    expect(() => parseForecast([], 0)).toThrow();
  });

  it('所有取樣點只發出一個請求；沒有日出日落時不發出', async () => {
    const fetchMock = vi.fn(async () => Response.json([location(12), location(88)]));
    vi.stubGlobal('fetch', fetchMock);
    const data = await fetchHorizon(taipei, windowsOn('2026-12-23', '2026-12-24'));
    expect(data.points).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await fetchHorizon(taipei, [])).points).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('服務回應錯誤時丟出錯誤，由呼叫端降級', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    await expect(fetchHorizon(taipei, windowsOn('2026-12-23'))).rejects.toThrow();
  });

  it('依事件與最接近的方位挑選，差太多則視為沒有資料', () => {
    const data = parseHorizon([location(12), location(88)], targets, 0);
    const azimuth = targets[1]!.azimuth;
    expect(findHorizon(data, { event: 'sunset', azimuth: azimuth + 0.4 })?.hours[0]!.low).toBe(88);
    expect(findHorizon(data, { event: 'sunset', azimuth: azimuth + 10 })).toBeNull();
    expect(findHorizon(undefined, { event: 'sunset', azimuth })).toBeNull();
  });
});

describe('天氣快取', () => {
  const stubStorage = () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    return store;
  };

  it('地平線資料隨天氣一起存取', () => {
    stubStorage();
    const data: WeatherData = {
      fetchedAt: 5, tz: 'Asia/Taipei', hours: [],
      horizon: { fetchedAt: 4, points: [{ event: 'sunset', azimuth: 246, lat: 24.7, lng: 120.8, hours: [{ t: 0, low: 9, mid: 8, high: 7 }] }] },
    };
    saveWeather('taipei', data);
    expect(loadWeather('taipei')).toEqual(data);
  });

  it('v1 留下的快取仍可讀取，缺少的欄位視為缺值', () => {
    stubStorage().set('pls:weather', JSON.stringify({
      taipei: { fetchedAt: 5, tz: 'Asia/Taipei', hours: [{ t: 0, low: 1, mid: 2, high: 3 }] },
    }));
    const data = loadWeather('taipei');
    expect(data?.hours[0]!.humidity).toBeNull();
    expect(data?.horizon).toBeUndefined();
  });
});
