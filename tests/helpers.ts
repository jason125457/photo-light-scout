import type { HourlyPoint } from '../src/lib/types';
import { HOUR } from '../src/lib/time';

export const EVENT = Date.UTC(2026, 11, 23, 9, 8);

/** 以日落為中心前後各三小時、條件一致的逐時資料 */
export function weatherAround(values: Partial<HourlyPoint>, event = EVENT): HourlyPoint[] {
  const center = Math.floor(event / HOUR) * HOUR;
  return [-3, -2, -1, 0, 1, 2, 3].map((i) => ({
    t: center + i * HOUR,
    cloud: 0, low: 0, mid: 0, high: 0, visibility: 24_000, rain: 0, temp: 20, wind: 8, humidity: 60,
    ...values,
  }));
}
