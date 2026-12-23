import { describe, expect, it } from 'vitest';
import { PRESETS } from '../src/lib/places';
import { getLightDay, phaseSegments, shootingWindows, sunPosition } from '../src/lib/sun';
import { HOUR, MINUTE, dateKey, zonedParts, zonedToUtc } from '../src/lib/time';

const preset = (id: string) => PRESETS.find((p) => p.id === id)!;
const localMinutes = (t: number | null, tz: string) => {
  const p = zonedParts(t!, tz);
  return p.hour * 60 + p.minute;
};

describe('太陽時間', () => {
  it('台北冬至附近的日出日落合理', () => {
    const day = getLightDay('2026-12-23', preset('taipei'));
    expect(Math.abs(localMinutes(day.sunrise, 'Asia/Taipei') - (6 * 60 + 35))).toBeLessThanOrEqual(3);
    expect(Math.abs(localMinutes(day.sunset, 'Asia/Taipei') - (17 * 60 + 9))).toBeLessThanOrEqual(3);
    expect(Math.round(sunPosition(day.sunset!, preset('taipei')).azimuth)).toBeGreaterThan(240);
    expect(Math.round(sunPosition(day.sunset!, preset('taipei')).azimuth)).toBeLessThan(248);
  });

  it('石垣島以日本時區顯示', () => {
    const place = preset('ishigaki');
    const day = getLightDay('2026-12-23', place);
    expect(Math.abs(localMinutes(day.sunrise, place.tz) - (7 * 60 + 24))).toBeLessThanOrEqual(4);
    expect(Math.abs(localMinutes(day.sunset, place.tz) - (18 * 60 + 1))).toBeLessThanOrEqual(4);
  });

  it.each(PRESETS.map((p) => [p.name, p] as const))('%s 的事件依序發生且在當天', (_, place) => {
    for (const key of ['2026-03-20', '2026-06-21', '2026-12-22']) {
      const d = getLightDay(key, place);
      const order = [
        d.morningBlueStart, d.morningGoldenStart, d.sunrise, d.morningGoldenEnd, d.solarNoon,
        d.eveningGoldenStart, d.sunset, d.eveningGoldenEnd, d.eveningBlueEnd,
      ];
      for (let i = 1; i < order.length; i++) expect(order[i]!).toBeGreaterThan(order[i - 1]!);
      for (const t of order) expect(dateKey(t!, place.tz)).toBe(key);
    }
  });

  it('極區永晝不產生拍攝時段', () => {
    const place = { lat: 69.65, lng: 18.96, tz: 'Europe/Oslo' };
    const day = getLightDay('2026-06-21', place);
    expect(day.sunrise).toBeNull();
    expect(shootingWindows(day, place)).toEqual([]);
  });

  it('就位時間早於黃金時刻並取整到 5 分鐘', () => {
    const day = getLightDay('2026-12-23', preset('taipei'));
    const [morning, evening] = shootingWindows(day, preset('taipei'));
    expect(morning!.arriveBy).toBeLessThan(day.morningBlueStart!);
    expect(evening!.arriveBy).toBeLessThan(day.eveningGoldenStart!);
    expect(evening!.arriveBy % (5 * MINUTE)).toBe(0);
  });

  it('光線區段連續且涵蓋完整範圍', () => {
    const place = preset('taipei');
    const start = zonedToUtc('2026-12-23', 0, place.tz);
    const segments = phaseSegments(start, start + 24 * HOUR, [getLightDay('2026-12-23', place)], place);
    expect(segments.map((s) => s.phase)).toEqual(
      ['night', 'blue', 'golden', 'day', 'golden', 'blue', 'night']);
    expect(segments[0]!.start).toBe(start);
    expect(segments.at(-1)!.end).toBe(start + 24 * HOUR);
    for (let i = 1; i < segments.length; i++) expect(segments[i]!.start).toBe(segments[i - 1]!.end);
  });
});
