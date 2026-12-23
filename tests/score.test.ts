import { describe, expect, it } from 'vitest';
import { evaluateLight, interpolate, levelFor, type LightInput } from '../src/lib/score';
import type { HourlyPoint } from '../src/lib/types';
import { HOUR } from '../src/lib/time';
import { EVENT, weatherAround } from './helpers';

const evaluate = (values: Partial<HourlyPoint>, extra: Partial<LightInput> = {}) => {
  const v = evaluateLight({
    event: 'sunset', eventTime: EVENT, arriveBy: '16:40', dayLabel: '今天',
    hours: weatherAround(values), ...extra,
  });
  if (!v) throw new Error('應有評分結果');
  return v;
};

describe('evaluateLight', () => {
  it('中高雲適中、低雲少：火燒雲機率高', () => {
    const v = evaluate({ low: 5, mid: 35, high: 45 });
    expect(v.kind).toBe('fire');
    expect(v.level.id).toBe('great');
    expect(v.headline).toBe('傍晚火燒雲機率高，建議 16:40 前就位');
  });

  it('條件稍差時只說有機會', () => {
    const v = evaluate({ low: 40, mid: 30, high: 40 });
    expect(v.kind).toBe('fire');
    expect(v.level.id).toBe('good');
    expect(v.headline).toContain('有機會');
  });

  it('萬里無雲：值得出門，但不會高於火燒雲', () => {
    const v = evaluate({});
    expect(v.kind).toBe('clear');
    expect(v.level.id).toBe('good');
    expect(v.headline).toContain('通透');
    expect(v.score).toBeLessThan(evaluate({ mid: 35, high: 45 }).score);
  });

  it('低雲厚又下雨：條件不佳', () => {
    const v = evaluate({ low: 90, mid: 80, high: 60, rain: 85, visibility: 6000 });
    expect(v.kind).toBe('rainLowCloud');
    expect(v.level.id).toBe('poor');
    expect(v.headline).toBe('低雲偏厚且降雨機率高，今天傍晚帶相機偏碰運氣');
  });

  it.each([
    ['lowCloud', { low: 85, high: 50 }],
    ['rain', { mid: 40, high: 40, rain: 75 }],
  ] as const)('單一否決條件 %s 也會壓低評分', (kind, values) => {
    const v = evaluate(values);
    expect(v.kind).toBe(kind);
    expect(v.level.id).toBe('poor');
  });

  it('高雲蓋滿時說明柔光適合人像', () => {
    const v = evaluate({ mid: 95, high: 100 });
    expect(v.kind).toBe('overcast');
    expect(v.score).toBeLessThan(55);
    expect(v.headline).toContain('人像');
  });

  it('起霧時提示能見度', () => {
    const v = evaluate({ mid: 40, high: 30, visibility: 800 });
    expect(v.kind).toBe('fog');
    expect(v.score).toBeLessThanOrEqual(45);
  });

  it('日出與進行中的時段使用對應措辭', () => {
    const v = evaluate({ mid: 35, high: 45 }, { event: 'sunrise', arriveBy: null });
    expect(v.headline).toBe('清晨火燒雲機率高，現在就是拍攝時段');
  });

  it('只採計日落附近的資料', () => {
    const hours = weatherAround({ mid: 35, high: 45 }).map((h) =>
      Math.abs(h.t - EVENT) > 2 * HOUR ? { ...h, low: 100, rain: 100 } : h);
    expect(evaluate({}, { hours }).level.id).toBe('great');
  });

  it('缺少雲量或時段外的資料時回傳 null', () => {
    const base = { event: 'sunset', eventTime: EVENT, arriveBy: null, dayLabel: '明天' } as const;
    expect(evaluateLight({ ...base, hours: [] })).toBeNull();
    expect(evaluateLight({ ...base, hours: weatherAround({ mid: null }) })).toBeNull();
    expect(evaluateLight({ ...base, hours: weatherAround({}, EVENT + 24 * HOUR) })).toBeNull();
  });

  it('能見度與降雨缺值時仍可評分', () => {
    const v = evaluate({ mid: 35, high: 45, visibility: null, rain: null });
    expect(v.kind).toBe('fire');
    expect(v.factors.visibility).toBeNull();
  });

  it('所有組合的分數、等級與結論一致', () => {
    const steps = [0, 10, 25, 40, 55, 70, 85, 100];
    for (const low of steps) for (const mid of steps) for (const high of steps) for (const rain of steps) {
      for (const visibility of [800, 3000, 24_000]) {
        const v = evaluate({ low, mid, high, rain, visibility });
        expect(v.score).toBeGreaterThanOrEqual(0);
        expect(v.score).toBeLessThanOrEqual(100);
        expect(v.level).toEqual(levelFor(v.score));
        expect(v.score >= 55).toBe(v.kind === 'fire' || v.kind === 'clear');
      }
    }
  });
});

describe('地平線透光與濕度', () => {
  const CANVAS = { low: 5, mid: 35, high: 45 };
  const horizon = (low: number | null, azimuth = 246) => ({ azimuth, hours: weatherAround({ low }) });

  it('完美條件：高分且建議就位', () => {
    const v = evaluate(CANVAS, { horizon: horizon(10) });
    expect(v.kind).toBe('fire');
    expect(v.score).toBeGreaterThanOrEqual(90);
    expect(v.headline).toBe('傍晚火燒雲機率高，建議 16:40 前就位');
    expect(v.factors).toMatchObject({ horizonLow: 10, humidity: 60 });
  });

  it('地平線低雲厚：大幅下修並說明日落方向', () => {
    const v = evaluate(CANVAS, { horizon: horizon(80) });
    expect(v.kind).toBe('horizon');
    expect(v.score).toBeLessThanOrEqual(evaluate(CANVAS, { horizon: horizon(10) }).score - 50);
    expect(v.headline).toContain('西南西側地平線低雲偏厚，陽光容易被擋住');
  });

  it('日出時說明東側', () => {
    const v = evaluate(CANVAS, { event: 'sunrise', horizon: horizon(65, 90) });
    expect(v.headline).toContain('東側地平線低雲偏厚');
    expect(v.headline).toContain('清晨');
  });

  it('地平線低雲中等時說明部分受阻', () => {
    const v = evaluate(CANVAS, { horizon: horizon(62) });
    expect(v.kind).toBe('horizon');
    expect(v.headline).toContain('地平線低雲偏多');
  });

  it('晴空時地平線低雲只小幅下修', () => {
    const v = evaluate({}, { horizon: horizon(80) });
    expect(v.level.id).toBe('chance');
    expect(v.score).toBeGreaterThan(evaluate(CANVAS, { horizon: horizon(80) }).score);
  });

  it('地平線低雲越厚分數不會變高', () => {
    const scores = [0, 20, 39, 40, 50, 64, 65, 80, 100].map((l) => evaluate(CANVAS, { horizon: horizon(l) }).score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('濕度高：扣分並提示色彩偏淡', () => {
    const dry = evaluate(CANVAS, { horizon: horizon(10) });
    const humid = evaluate({ ...CANVAS, humidity: 92 }, { horizon: horizon(10) });
    expect(humid.score).toBeLessThan(dry.score - 10);
    expect(humid.level.id).toBe('good');
    expect(humid.headline).toContain('潮濕');
  });

  it('濕度缺值時不扣分', () => {
    expect(evaluate({ ...CANVAS, humidity: null }, { horizon: horizon(10) }).score)
      .toBe(evaluate(CANVAS, { horizon: horizon(10) }).score);
  });

  it.each([
    ['中高雲過多', { mid: 40, high: 65 }, 0],
    ['中高雲偏少', { mid: 0, high: 28 }, 0],
    ['拍攝地低雲偏多', { ...CANVAS, low: 36 }, 0],
    ['地平線低雲 40%', CANVAS, 40],
    ['濕度 90%', { ...CANVAS, humidity: 90 }, 0],
  ] as const)('缺一項完美條件（%s）就不到「非常值得」', (_, values, horizonLow) => {
    expect(evaluate(values, { horizon: horizon(horizonLow) }).level.id).not.toBe('great');
  });

  it('下雨時仍以降雨為主因', () => {
    expect(evaluate({ ...CANVAS, rain: 80 }, { horizon: horizon(90) }).kind).toBe('rain');
  });

  it.each([
    ['沒有地平線資料', null],
    ['該時段缺值', horizon(null)],
    ['沒有逐時資料', { azimuth: 246, hours: [] }],
    ['只有其他日期', { azimuth: 246, hours: weatherAround({ low: 90 }, EVENT + 48 * HOUR) }],
  ])('%s：降級為單點評分，結果與 v1 相同', (_, missing) => {
    const humid = { ...CANVAS, humidity: 95 };
    const v = evaluate(humid, { horizon: missing });
    expect(v.factors.horizonLow).toBeNull();
    expect(v).toEqual(evaluate(humid));
    expect(v.score).toBe(100);
    expect(v.headline).toBe('傍晚火燒雲機率高，建議 16:40 前就位');
  });

  it('所有組合的分數、等級與結論一致', () => {
    const steps = [0, 25, 39, 40, 50, 60, 65, 85, 100];
    for (const h of steps) for (const low of steps) for (const mid of steps) for (const high of steps) {
      for (const humidity of [50, 85, 100]) {
        const v = evaluate({ low, mid, high, humidity }, { horizon: horizon(h) });
        expect(v.level).toEqual(levelFor(v.score));
        expect(v.score >= 55).toBe(v.kind === 'fire' || v.kind === 'clear');
      }
    }
  });
});

describe('interpolate', () => {
  it('內插並在端點外取端點值', () => {
    const curve = [[0, 0], [10, 1]] as const;
    expect(interpolate(curve, 5)).toBe(0.5);
    expect(interpolate(curve, -1)).toBe(0);
    expect(interpolate(curve, 99)).toBe(1);
  });
});
