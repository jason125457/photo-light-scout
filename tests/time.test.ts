import { describe, expect, it } from 'vitest';
import {
  addDays, dateKey, floorToFive, formatDate, formatOffset, formatTime, zonedToUtc,
} from '../src/lib/time';

const T = Date.UTC(2026, 11, 23, 15, 30);

describe('時區與格式', () => {
  it('同一時刻依地點時區顯示', () => {
    expect(formatTime(T, 'Asia/Taipei')).toBe('23:30');
    expect(formatTime(T, 'Asia/Tokyo')).toBe('00:30');
    expect(dateKey(T, 'Asia/Taipei')).toBe('2026-12-23');
    expect(dateKey(T, 'Asia/Tokyo')).toBe('2026-12-24');
  });

  it('四捨五入到分鐘並正確進位', () => {
    expect(formatTime(Date.UTC(2026, 0, 1, 9, 59, 40), 'UTC')).toBe('10:00');
  });

  it('日期與時差', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(formatDate('2026-12-23')).toBe('12/23（三）');
    expect(formatOffset(T, 'Asia/Tokyo')).toBe('UTC+9');
    expect(formatOffset(T, 'Asia/Kolkata')).toBe('UTC+5:30');
    expect(formatOffset(T, 'America/New_York')).toBe('UTC−5');
  });

  it('當地時間換算含日光節約時間', () => {
    expect(zonedToUtc('2026-12-23', 12, 'Asia/Taipei')).toBe(Date.UTC(2026, 11, 23, 4));
    expect(zonedToUtc('2026-07-01', 12, 'America/New_York')).toBe(Date.UTC(2026, 6, 1, 16));
    expect(zonedToUtc('2026-03-08', 12, 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 16));
  });

  it('取整到前一個 5 分鐘', () => {
    expect(floorToFive(Date.UTC(2026, 0, 1, 8, 4, 59))).toBe(Date.UTC(2026, 0, 1, 8, 0));
  });
});
