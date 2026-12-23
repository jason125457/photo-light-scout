import type { HorizonHour, HourlyPoint, LightEvent } from './types';
import { azimuthToDirection } from './azimuth';
import { HOUR } from './time';

export type LightKind =
  | 'fire' | 'clear' | 'overcast' | 'mixed' | 'fog' | 'horizon' | 'lowCloud' | 'rain' | 'rainLowCloud';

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
    humidity: number | null;
    /** 太陽方位遠端的低雲；null 代表沒有地平線資料，已改用單點評分 */
    horizonLow: number | null;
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
  /** 太陽方位遠端的地平線雲量；缺少時只以拍攝地天氣評分 */
  horizon?: { azimuth: number; hours: HorizonHour[] } | null;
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
// 遠方地平線的低雲會在陽光抵達拍攝地之前就擋住它，火燒雲受影響最大
const HORIZON_FIRE: Curve = [[40, 1], [65, 0.3], [100, 0.05]];
// 晴空的金色側光在太陽較高時就能拍到，只有貼近地平線的最後一段受影響
const HORIZON_CLEAR: Curve = [[40, 1], [65, 0.75], [100, 0.55]];
const HUMIDITY: Curve = [[80, 1], [90, 0.85], [100, 0.6]];

/** 地平線低雲達此比例時視為陽光被擋住 */
export const HORIZON_BLOCKED = 65;
/** 地平線低雲低於此比例時視為光線打得進來 */
export const HORIZON_OPEN = 40;
const HUMID = 90;
/** 「非常值得」的門檻 */
const GREAT = 75;
/** 「值得出門」的門檻 */
const GOOD = 55;

/** 晴空缺少雲彩變化，再通透也只到「值得出門」 */
const CLEAR_MAX = 72;

export function levelFor(score: number): Level {
  if (score >= GREAT) return { id: 'great', label: '非常值得' };
  if (score >= GOOD) return { id: 'good', label: '值得出門' };
  if (score >= 35) return { id: 'chance', label: '可以碰運氣' };
  return { id: 'poor', label: '條件不佳' };
}

/** 日出或日落附近的加權平均，越接近該時刻權重越高；範圍內沒有資料時為 null */
function weightedMean<K extends string>(
  hours: ReadonlyArray<{ t: number } & Record<K, number | null>>,
  field: K,
  center: number,
): number | null {
  let sum = 0;
  let total = 0;
  for (const h of hours) {
    const v: number | null = h[field];
    if (v === null || Math.abs(h.t - center) > RANGE) continue;
    const w = Math.max(0.15, 1 - Math.abs(h.t - center) / (2 * HOUR));
    sum += v * w;
    total += w;
  }
  // 去除浮點誤差，避免剛好落在門檻上的值被判到另一側
  return total > 0 ? Math.round((sum / total) * 1e6) / 1e6 : null;
}

/**
 * 依黃金時刻附近的逐時天氣評分並產生結論。
 * 有地平線資料時一併考慮遠端透光與濕度，否則沿用 v1 的單點評分。
 * 範圍內沒有足夠的雲量資料時回傳 null。
 */
export function evaluateLight(input: LightInput): LightVerdict | null {
  const mean = (field: Exclude<keyof HourlyPoint, 't'>) => weightedMean(input.hours, field, input.eventTime);
  const low = mean('low');
  const mid = mean('mid');
  const high = mean('high');
  if (low === null || mid === null || high === null) return null;
  const rain = mean('rain');
  const visibility = mean('visibility');
  const humidity = mean('humidity');
  const horizonLow = input.horizon ? weightedMean(input.horizon.hours, 'low', input.eventTime) : null;

  const midHigh = 100 * (1 - (1 - mid / 100) * (1 - high / 100));
  const passes =
    interpolate(LOW_CLOUD, low) *
    interpolate(RAIN, rain ?? 0) *
    (visibility === null ? 1 : interpolate(VISIBILITY, visibility));
  // 中雲比高雲厚實，幾乎蓋滿時再打折
  let fire = 100 * interpolate(CANVAS, midHigh) * (mid > 80 ? 0.7 : 1) * passes;
  let clear = CLEAR_MAX * Math.max(0, 1 - (mid * 0.7 + high * 0.35) / 100) * passes;
  /** 若地平線完全透光可得的分數，用來判斷是不是被遠方低雲拖累 */
  let openScore = Math.max(fire, clear);

  if (horizonLow !== null) {
    const dryness = humidity === null ? 1 : interpolate(HUMIDITY, humidity);
    openScore *= dryness;
    fire *= dryness * interpolate(HORIZON_FIRE, horizonLow);
    clear *= dryness * interpolate(HORIZON_CLEAR, horizonLow);
    // 畫布、頭頂低雲、遠方透光與濕度要同時到位，才給「非常值得」
    const perfect =
      midHigh >= 30 && midHigh <= 75 && low < 35 &&
      horizonLow < HORIZON_OPEN && (humidity === null || humidity < HUMID);
    if (!perfect) fire = Math.min(fire, GREAT - 1);
  }

  const wet = rain !== null && rain >= 60;
  const thickLow = low >= 60;
  const foggy = visibility !== null && visibility < 2000;
  const blocked = horizonLow !== null && horizonLow >= HORIZON_BLOCKED;
  const cap = wet || thickLow ? 34 : foggy ? 45 : blocked ? GOOD - 1 : 100;
  const score = Math.round(Math.min(cap, Math.max(fire, clear)));
  const level = levelFor(score);

  let kind: LightKind;
  if (wet || thickLow) kind = wet && thickLow ? 'rainLowCloud' : wet ? 'rain' : 'lowCloud';
  else if (foggy) kind = 'fog';
  else if (blocked) kind = 'horizon';
  else if (score >= GOOD) kind = fire >= clear ? 'fire' : 'clear';
  else if (horizonLow !== null && horizonLow >= HORIZON_OPEN && openScore >= GOOD) kind = 'horizon';
  else kind = midHigh >= 85 ? 'overcast' : 'mixed';

  return {
    score,
    level,
    kind,
    headline: headlineFor(kind, level.id, input, { blocked, humid: horizonLow !== null && humidity !== null && humidity >= HUMID }),
    factors: { low, midHigh, rain, visibility, humidity, horizonLow },
  };
}

function headlineFor(
  kind: LightKind,
  level: LevelId,
  input: LightInput,
  { blocked, humid }: { blocked: boolean; humid: boolean },
): string {
  const period = input.event === 'sunrise' ? '清晨' : '傍晚';
  const subject = input.event === 'sunrise' ? '日出' : '日落';
  const action = input.arriveBy ? `建議 ${input.arriveBy} 前就位` : '現在就是拍攝時段';
  switch (kind) {
    case 'fire':
      if (level === 'great') return `${period}火燒雲機率高，${action}`;
      return humid
        ? `${period}有機會出現火燒雲，但空氣潮濕、色彩可能偏淡，${action}`
        : `${period}有機會出現火燒雲，${action}`;
    case 'clear':
      return `${period}天空通透，適合拍${subject}與金色側光，${action}`;
    case 'overcast':
      return `${period}雲層幾乎蓋滿，色彩偏淡，但柔和光線適合人像`;
    case 'mixed':
      return `${period}雲況普通，光線可能偏平淡，順路再帶相機`;
    case 'fog':
      return `${period}能見度偏低，遠景不清楚，可改拍霧氣氛圍`;
    case 'horizon': {
      const side = input.horizon ? `${azimuthToDirection(input.horizon.azimuth)}側` : '';
      return blocked
        ? `${side}地平線低雲偏厚，陽光容易被擋住，${period}不易出現火燒雲`
        : `${side}地平線低雲偏多，陽光可能被擋掉一部分，${period}光線偏碰運氣`;
    }
    case 'lowCloud':
      return `${period}低雲偏厚，太陽多半被擋住，${input.dayLabel}帶相機偏碰運氣`;
    case 'rain':
      return `${period}降雨機率高，不建議專程出門拍照`;
    case 'rainLowCloud':
      return `低雲偏厚且降雨機率高，${input.dayLabel}${period}帶相機偏碰運氣`;
  }
}
