import { addTime, getPosition, getTimes } from 'suncalc';
import type { LightEvent } from './types';
import { HOUR, MINUTE, floorToFive, zonedToUtc } from './time';

/*
 * 採用攝影界常見定義：
 *   黃金時刻：太陽高度 -4° 到 6°
 *   藍調時刻：太陽高度 -6° 到 -4°
 */
const GOLDEN_TOP = 6;
const BLUE_TOP = -4;
const BLUE_BOTTOM = -6;
addTime(BLUE_TOP, 'blueHourEnd', 'blueHour');

export interface LightDay {
  key: string;
  solarNoon: number;
  noonAltitude: number;
  /** 極區或高緯度可能不會發生，此時為 null */
  morningBlueStart: number | null;
  morningGoldenStart: number | null;
  sunrise: number | null;
  morningGoldenEnd: number | null;
  eveningGoldenStart: number | null;
  sunset: number | null;
  eveningGoldenEnd: number | null;
  eveningBlueEnd: number | null;
}

interface Coordinates {
  lat: number;
  lng: number;
}

const ms = (v: unknown): number | null =>
  v instanceof Date && !Number.isNaN(v.getTime()) ? v.getTime() : null;

export function getLightDay(key: string, place: Coordinates & { tz: string }): LightDay {
  // 以當地正午取太陽日，事件順序必定是日出在前、日落在後
  const noon = new Date(zonedToUtc(key, 12, place.tz));
  const s = getTimes(noon, place.lat, place.lng);
  return {
    key,
    solarNoon: s.solarNoon.getTime(),
    noonAltitude: getPosition(s.solarNoon, place.lat, place.lng).altitude,
    morningBlueStart: ms(s.dawn),
    morningGoldenStart: ms(s.blueHourEnd),
    sunrise: ms(s.sunrise),
    morningGoldenEnd: ms(s.goldenHourEnd),
    eveningGoldenStart: ms(s.goldenHour),
    sunset: ms(s.sunset),
    eveningGoldenEnd: ms(s.blueHour),
    eveningBlueEnd: ms(s.dusk),
  };
}

export function sunPosition(t: number, place: Coordinates): { azimuth: number; altitude: number } {
  return getPosition(new Date(t), place.lat, place.lng);
}

export interface ShootingWindow {
  event: LightEvent;
  eventTime: number;
  /** 建議就位時間 */
  arriveBy: number;
  /** 最後值得拍的時間 */
  end: number;
  azimuth: number;
}

/** 將一天的太陽時間整理成早晨、傍晚兩個拍攝時段；沒有日出日落時不產生。 */
export function shootingWindows(day: LightDay, place: Coordinates): ShootingWindow[] {
  const windows: ShootingWindow[] = [];
  if (day.sunrise !== null) {
    windows.push({
      event: 'sunrise',
      eventTime: day.sunrise,
      arriveBy: floorToFive((day.morningBlueStart ?? day.sunrise - 30 * MINUTE) - 10 * MINUTE),
      end: day.morningGoldenEnd ?? day.sunrise + HOUR,
      azimuth: sunPosition(day.sunrise, place).azimuth,
    });
  }
  if (day.sunset !== null) {
    windows.push({
      event: 'sunset',
      eventTime: day.sunset,
      arriveBy: floorToFive((day.eveningGoldenStart ?? day.sunset - HOUR) - 20 * MINUTE),
      end: day.eveningBlueEnd ?? day.sunset + 30 * MINUTE,
      azimuth: sunPosition(day.sunset, place).azimuth,
    });
  }
  return windows;
}

export type Phase = 'night' | 'blue' | 'golden' | 'day';

export function phaseAt(altitude: number): Phase {
  if (altitude >= GOLDEN_TOP) return 'day';
  if (altitude >= BLUE_TOP) return 'golden';
  if (altitude >= BLUE_BOTTOM) return 'blue';
  return 'night';
}

export interface PhaseSegment {
  phase: Phase;
  start: number;
  end: number;
}

/** 將時間範圍切成夜間／藍調／黃金／白天區段。以各區段中點的太陽高度判斷，極區也適用。 */
export function phaseSegments(start: number, end: number, days: LightDay[], place: Coordinates): PhaseSegment[] {
  const cuts = days
    .flatMap((d) => [
      d.morningBlueStart, d.morningGoldenStart, d.morningGoldenEnd,
      d.eveningGoldenStart, d.eveningGoldenEnd, d.eveningBlueEnd,
    ])
    .filter((t): t is number => t !== null && t > start && t < end);
  const edges = [start, ...[...new Set(cuts)].sort((a, b) => a - b), end];
  const out: PhaseSegment[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i]!;
    const b = edges[i + 1]!;
    const phase = phaseAt(sunPosition((a + b) / 2, place).altitude);
    const last = out.at(-1);
    if (last?.phase === phase) last.end = b;
    else out.push({ phase, start: a, end: b });
  }
  return out;
}
