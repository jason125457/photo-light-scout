import type { HourlyPoint, Place } from '../lib/types';
import { phaseSegments, type LightDay } from '../lib/sun';
import { HOUR, addDays, dateKey, formatDate, formatTime, zonedParts } from '../lib/time';
import { percent, temperature, visibility, wind } from './format';

/** 每小時欄寬；手機上整張圖在區塊內橫向捲動 */
const COL = 26;
const BAR = 16;
const HEAD = 46;
const LANE = 44;
const LANE_PLOT = 34;

const LANES = [
  { key: 'high', label: '高雲' },
  { key: 'mid', label: '中雲' },
  { key: 'low', label: '低雲' },
  { key: 'rain', label: '降雨' },
] as const;

const HEIGHT = HEAD + LANES.length * LANE + 4;

export function dayName(t: number, now: number, tz: string): string {
  const key = dateKey(t, tz);
  const today = dateKey(now, tz);
  if (key === today) return '今天';
  if (key === addDays(today, 1)) return '明天';
  if (key === addDays(today, 2)) return '後天';
  return formatDate(key);
}

/** 上緣圓角、底部貼齊基線的長條 */
function bar(x: number, base: number, value: number, cls: string): string {
  const h = (value / 100) * LANE_PLOT;
  if (h < 0.5) return '';
  const r = Math.min(3, h);
  return `<path class="${cls}" d="M${x} ${base}v${(r - h).toFixed(1)}q0 ${-r} ${r} ${-r}h${BAR - 2 * r}q${r} 0 ${r} ${r}v${(h - r).toFixed(1)}z"/>`;
}

export function renderHourlyChart(hours: HourlyPoint[], days: LightDay[], place: Place, now: number): string {
  const start = hours[0]!.t;
  const end = hours.at(-1)!.t + HOUR;
  const width = ((end - start) / HOUR) * COL;
  // 每個整點的資料畫在該小時欄位中，x 座標即實際時間
  const x = (t: number) => ((t - start) / HOUR) * COL;

  const light = phaseSegments(start, end, days, place)
    .filter((s) => s.phase === 'golden' || s.phase === 'blue')
    .map((s) => {
      const w = (x(s.end) - x(s.start)).toFixed(1);
      return `<rect class="wash-${s.phase}" x="${x(s.start).toFixed(1)}" y="${HEAD - 6}" width="${w}" height="${HEIGHT - HEAD + 6}"/>
        <rect class="cap-${s.phase}" x="${x(s.start).toFixed(1)}" y="${HEAD - 6}" width="${w}" height="5"/>`;
    })
    .join('');

  const ticks = hours
    .map((h, i) => {
      const { hour } = zonedParts(h.t, place.tz);
      const midnight = hour === 0 && i > 0
        ? `<line class="midnight" x1="${x(h.t)}" x2="${x(h.t)}" y1="0" y2="${HEIGHT}"/>` : '';
      const dayText = i === 0 || hour === 0
        // 開頭離午夜太近時省略，避免與下一天的標籤重疊
        ? i === 0 && hour >= 22 ? '' : `<text class="day" x="${x(h.t) + 4}" y="13">${dayName(h.t, now, place.tz)}</text>` : '';
      const tick = hour % 3 === 0 ? `<text class="tick" x="${x(h.t) + COL / 2}" y="32">${hour}時</text>` : '';
      return midnight + dayText + tick;
    })
    .join('');

  const lanes = LANES.map(({ key }, i) => {
    const base = HEAD + (i + 1) * LANE - 3;
    const bars = hours
      .map((h) => {
        const v = h[key];
        return v === null ? '' : bar(x(h.t) + (COL - BAR) / 2, base, v, `bar-${key}`);
      })
      .join('');
    return `<line class="base" x1="0" x2="${width}" y1="${base + 0.5}" y2="${base + 0.5}"/>${bars}`;
  }).join('');

  const labels = LANES.map(
    ({ label }) => `<span style="height:${LANE}px">${label}</span>`,
  ).join('');

  return `<div class="lane-labels" style="padding-top:${HEAD}px" aria-hidden="true">${labels}</div>
    <div class="hour-scroll" id="hour-scroll" tabindex="0" role="slider" aria-label="選擇時間，可用左右鍵移動"
      aria-valuemin="0" aria-valuemax="${hours.length - 1}">
      <svg width="${width}" height="${HEIGHT}" viewBox="0 0 ${width} ${HEIGHT}" aria-hidden="true">
        ${light}${ticks}
        <rect id="hour-cursor" class="cursor" x="0" y="${HEAD - 6}" width="${COL}" height="${HEIGHT - HEAD + 6}"/>
        ${lanes}
      </svg>
    </div>`;
}

export function hourIndexAt(offsetX: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.floor(offsetX / COL)));
}

export const hourOffset = (index: number): number => index * COL;

export function renderReadout(h: HourlyPoint, place: Place, now: number): string {
  const item = (label: string, value: string) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  return `<p class="readout-time">${dayName(h.t, now, place.tz)} <strong>${formatTime(h.t, place.tz)}</strong></p>
    <dl>
      ${item('總雲量', percent(h.cloud))}
      ${item('高雲', percent(h.high))}
      ${item('中雲', percent(h.mid))}
      ${item('低雲', percent(h.low))}
      ${item('降雨機率', percent(h.rain))}
      ${item('能見度', visibility(h.visibility))}
      ${item('氣溫', temperature(h.temp))}
      ${item('風速', wind(h.wind))}
    </dl>`;
}

export function renderHourTable(hours: HourlyPoint[], place: Place, now: number): string {
  const rows = hours
    .map(
      (h) => `<tr><th scope="row">${dayName(h.t, now, place.tz)} ${formatTime(h.t, place.tz)}</th>
      ${[percent(h.cloud), percent(h.high), percent(h.mid), percent(h.low), percent(h.rain), visibility(h.visibility), temperature(h.temp), wind(h.wind)]
        .map((v) => `<td>${v}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<table><thead><tr>${['時間', '總雲量', '高雲', '中雲', '低雲', '降雨機率', '能見度', '氣溫', '風速']
    .map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}
