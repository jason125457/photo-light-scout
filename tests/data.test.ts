import { describe, expect, it } from 'vitest';
import { mergePlaces, queryVariants, toPlace } from '../src/lib/geocode';
import { searchBuiltIn } from '../src/lib/places';
import { toTraditional } from '../src/lib/traditional';
import { forecastUrl, parseForecast } from '../src/lib/weather';

describe('天氣資料', () => {
  it('網址包含所有必要欄位', () => {
    const params = new URL(forecastUrl(25.0375, 121.5637)).searchParams;
    expect(params.get('timezone')).toBe('auto');
    expect(params.get('hourly')?.split(',').sort()).toEqual([
      'cloud_cover', 'cloud_cover_high', 'cloud_cover_low', 'cloud_cover_mid',
      'precipitation_probability', 'relative_humidity_2m', 'temperature_2m', 'visibility', 'wind_speed_10m',
    ]);
  });

  it('解析逐時資料並保留缺值', () => {
    const data = parseForecast({
      timezone: 'Asia/Tokyo',
      hourly: { time: [1000, 4600], cloud_cover: [10, null], cloud_cover_low: [5, 6] },
    }, 99);
    expect(data).toMatchObject({ fetchedAt: 99, tz: 'Asia/Tokyo' });
    expect(data.hours[0]).toMatchObject({ t: 1_000_000, cloud: 10, low: 5, visibility: null });
    expect(data.hours[1]!.cloud).toBeNull();
  });

  it('格式不符時丟出錯誤', () => {
    expect(() => parseForecast({ error: true }, 0)).toThrow();
    expect(() => parseForecast(null, 0)).toThrow();
  });
});

describe('地點搜尋', () => {
  it('自動嘗試台／臺與加上「市」的寫法', () => {
    expect(queryVariants('台東')).toEqual(['台東', '臺東', '臺東市']);
    expect(queryVariants('台東市')).toEqual(['台東市', '臺東市', '臺東']);
    expect(queryVariants('Kyoto')).toEqual(['Kyoto']);
    expect(queryVariants('  ')).toEqual([]);
  });

  it('內建地點不受台／臺寫法影響', () => {
    expect(searchBuiltIn('臺東')[0]?.name).toBe('台東');
    expect(searchBuiltIn('花蓮市')[0]?.name).toBe('花蓮');
    expect(searchBuiltIn('東京都')[0]?.name).toBe('東京');
    expect(searchBuiltIn('京都').map((p) => p.name)).toEqual(['京都']);
    expect(searchBuiltIn('')).toEqual([]);
  });

  it('結果轉為繁體中文，並捨棄過時的省級名稱', () => {
    const base = { id: 1, latitude: 25, longitude: 121, timezone: 'Asia/Taipei' };
    expect(toPlace({ ...base, name: '臺東', country_code: 'TW', admin1: '臺灣省 or 台灣省', admin2: '臺東縣' }, toTraditional))
      .toMatchObject({ name: '台東', detail: '台東縣・台灣' });
    expect(toPlace({ ...base, name: '东京', country_code: 'JP', admin1: '东京都' }, toTraditional))
      .toMatchObject({ name: '東京', detail: '東京都・日本' });
    expect(toPlace({ ...base, name: 'X', timezone: undefined }, toTraditional)).toBeNull();
  });

  it('合併時去除重複，台灣地點優先', () => {
    const p = (id: string, name: string, lat: number, tz = 'Asia/Taipei') => ({ id, name, lat, lng: 121, tz });
    const merged = mergePlaces(
      [p('a', '台東', 22.75)],
      [p('b', '台東', 36, 'Asia/Shanghai'), p('c', '臺東', 22.76), p('d', '台東港', 22.9)],
    );
    expect(merged.map((m) => m.id)).toEqual(['a', 'd', 'b']);
  });
});
