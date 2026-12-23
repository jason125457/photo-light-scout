import { describe, expect, it } from 'vitest';
import { azimuthToDirection, formatAzimuth } from '../src/lib/azimuth';

describe('azimuthToDirection', () => {
  it.each([
    [0, '北'], [22.5, '北北東'], [45, '東北'], [67.5, '東北東'],
    [90, '東'], [112.5, '東南東'], [135, '東南'], [157.5, '南南東'],
    [180, '南'], [202.5, '南南西'], [225, '西南'], [247.5, '西南西'],
    [270, '西'], [292.5, '西北西'], [315, '西北'], [337.5, '北北西'],
  ])('%s° 為%s', (deg, name) => expect(azimuthToDirection(deg)).toBe(name));

  it('處理區間邊界、負值與超過一圈', () => {
    expect(azimuthToDirection(11.24)).toBe('北');
    expect(azimuthToDirection(11.25)).toBe('北北東');
    expect(azimuthToDirection(348.75)).toBe('北');
    expect(azimuthToDirection(-90)).toBe('西');
    expect(azimuthToDirection(450)).toBe('東');
  });

  it('拒絕非有限數值', () => expect(() => azimuthToDirection(NaN)).toThrow(RangeError));
});

describe('formatAzimuth', () => {
  it('輸出角度與方位', () => {
    expect(formatAzimuth(246.2)).toBe('246° 西南西');
    expect(formatAzimuth(359.8)).toBe('0° 北');
  });
});
