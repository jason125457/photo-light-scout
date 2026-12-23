import type { HourlyPoint, LightEvent } from './types';
import { HOUR } from './time';

export type LightKind =
  | 'fire' | 'clear' | 'overcast' | 'mixed' | 'fog' | 'lowCloud' | 'rain' | 'rainLowCloud';

export type LevelId = 'great' | 'good' | 'chance' | 'poor';

export interface Level {
  id: LevelId;
  label: string;
}

export interface LightVerdict {
  /** 0–100 */
  score: number;
  level: Level;
  kind: LightKind;
  headline: string;
  /** 黃金時刻附近的加權平均，供介面顯示依據 */
  factors: {
    low: number;
    midHigh: number;
    rain: number | null;
    /** 公尺 */
    visibility: number | null;
  };
}

export interface LightInput {
  event: LightEvent;
  /** 日出或日落時刻（UTC 毫秒） */
  eventTime: number;
  /** 已格式化的建議就位時間；null 代表已進入拍攝時段 */
  arriveBy: string | null;
  /** 結論中的日期稱呼，例如「今天」 */
  dayLabel: string;
  hours: HourlyPoint[];
}

/** 只採計日出或日落前後這段時間內的資料 */
const RANGE = 1.75 * HOUR;

type Curve = ReadonlyArray<readonly [x: number, y: number]>;

/** 線性內插，超出範圍時取端點值 */
export function interpolate(curve: Curve, x: number): number {
  const first = curve[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!;
    if (x <= x1) {
      const [x0, y0] = curve[i - 1]!;
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return curve.at(-1)![1];
}

// 中高雲是火燒雲的畫布：太少沒東西可染，蓋滿則光透不進來
const CANVAS: Curve = [[0, 0], [20, 0.5], [35, 0.9], [50, 1], [75, 1], [90, 0.65], [100, 0.4]];
// 低雲會直接擋住貼近地平線的陽光
const LOW_CLOUD: Curve = [[20, 1], [40, 0.7], [60, 0.35], [80, 0.1], [100, 0]];
const RAIN: Curve = [[20, 1], [40, 0.8], [60, 0.45], [80, 0.15], [100, 0.05]];
const VISIBILITY: Curve = [[500, 0.15], [2000, 0.4], [5000, 0.7], [10_000, 0.9], [20_000, 1]];
/** 晴空缺少雲彩變化，再通透也只到「值得出門」 */
const CLEAR_MAX = 72;

export function levelFor(score: number): Level {
  if (score >= 75) return { id: 'great', label: '非常值得' };
  if (score >= 55) return { id: 'good', label: '值得出門' };
  if (score >= 35) return { id: 'chance', label: '可以碰運氣' };
  return { id: 'poor', label: '條件不佳' };
}

type NumericField = 'low' | 'mid' | 'high' | 'visibility' | 'rain';

function weightedMean(hours: HourlyPoint[], field: NumericField, center: number): number | null {
  let sum = 0;
  let total = 0;
  for (const h of hours) {
    const v = h[field];
    if (v === null) continue;
    const w = Math.max(0.15, 1 - Math.abs(h.t - center) / (2 * HOUR));
    sum += v * w;
    total += w;
  }
  return total > 0 ? sum / total : null;
}

/**
 * 依黃金時刻附近的逐時天氣評分並產生結論。
 * 範圍內沒有足夠的雲量資料時回傳 null。
 */
export function evaluateLight(input: LightInput): LightVerdict | null {
  const near = input.hours.filter((h) => Math.abs(h.t - input.eventTime) <= RANGE);
  const mean = (field: NumericField) => weightedMean(near, field, input.eventTime);
  const low = mean('low');
  const mid = mean('mid');
  const high = mean('high');
  if (low === null || mid === null || high === null) return null;
  const rain = mean('rain');
  const visibility = mean('visibility');

  const midHigh = 100 * (1 - (1 - mid / 100) * (1 - high / 100));
  const passes =
    interpolate(LOW_CLOUD, low) *
    interpolate(RAIN, rain ?? 0) *
    (visibility === null ? 1 : interpolate(VISIBILITY, visibility));
  // 中雲比高雲厚實，幾乎蓋滿時再打折
  const fire = 100 * interpolate(CANVAS, midHigh) * (mid > 80 ? 0.7 : 1) * passes;
  const clear = CLEAR_MAX * Math.max(0, 1 - (mid * 0.7 + high * 0.35) / 100) * passes;

  let score = Math.max(fire, clear);
  let kind: LightKind;
  const wet = rain !== null && rain >= 60;
  const thickLow = low >= 60;
  if (wet || thickLow) {
    kind = wet && thickLow ? 'rainLowCloud' : wet ? 'rain' : 'lowCloud';
    score = Math.min(score, 34);
  } else if (visibility !== null && visibility < 2000) {
    kind = 'fog';
    score = Math.min(score, 45);
  } else if (score >= 55) {
    kind = fire >= clear ? 'fire' : 'clear';
  } else {
    kind = midHigh >= 85 ? 'overcast' : 'mixed';
  }

  score = Math.round(score);
  const level = levelFor(score);
  // 四捨五入可能讓分數剛好跨進「值得出門」，結論文字需同步
  if ((kind === 'mixed' || kind === 'overcast') && score >= 55) kind = fire >= clear ? 'fire' : 'clear';

  return {
    score,
    level,
    kind,
    headline: headlineFor(kind, level.id, input),
    factors: { low, midHigh, rain, visibility },
  };
}

function headlineFor(kind: LightKind, level: LevelId, input: LightInput): string {
  const period = input.event === 'sunrise' ? '清晨' : '傍晚';
  const subject = input.event === 'sunrise' ? '日出' : '日落';
  const action = input.arriveBy ? `建議 ${input.arriveBy} 前就位` : '現在就是拍攝時段';
  switch (kind) {
    case 'fire':
      return level === 'great'
        ? `${period}火燒雲機率高，${action}`
        : `${period}有機會出現火燒雲，${action}`;
    case 'clear':
      return `${period}天空通透，適合拍${subject}與金色側光，${action}`;
    case 'overcast':
      return `${period}雲層幾乎蓋滿，色彩偏淡，但柔和光線適合人像`;
    case 'mixed':
      return `${period}雲況普通，光線可能偏平淡，順路再帶相機`;
    case 'fog':
      return `${period}能見度偏低，遠景不清楚，可改拍霧氣氛圍`;
    case 'lowCloud':
      return `${period}低雲偏厚，太陽多半被擋住，${input.dayLabel}帶相機偏碰運氣`;
    case 'rain':
      return `${period}降雨機率高，不建議專程出門拍照`;
    case 'rainLowCloud':
      return `低雲偏厚且降雨機率高，${input.dayLabel}${period}帶相機偏碰運氣`;
  }
}
