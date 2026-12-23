import type { Place } from '../lib/types';
import { azimuthToDirection, formatAzimuth } from '../lib/azimuth';
import { phaseSegments, sunPosition, type LightDay } from '../lib/sun';
import { HOUR, MINUTE, formatTime } from '../lib/time';

const CURVE_STEP = 10 * MINUTE;

/** 時間軸：上方太陽高度曲線、下方光線色帶、標示日出日落與現在 */
export function renderTimeline(day: LightDay, place: Place, now: number, isToday: boolean): string {
  const events = [day.morningBlueStart, day.sunrise, day.sunset, day.eveningBlueEnd]
    .filter((t): t is number => t !== null);
  let start = (events.length ? Math.min(...events) : day.solarNoon - 11 * HOUR) - 40 * MINUTE;
  let end = (events.length ? Math.max(...events) : day.solarNoon + 11 * HOUR) + 40 * MINUTE;
  if (isToday) {
    // 夜裡打開也要看得到「現在」
    start = Math.min(start, now - 30 * MINUTE);
    end = Math.max(end, now + 30 * MINUTE);
  }
  const x = (t: number) => ((t - start) / (end - start)) * 100;

  const points: Array<[number, number]> = [];
  for (let t = start; t < end + CURVE_STEP; t += CURVE_STEP) {
    const clamped = Math.min(t, end);
    points.push([clamped, sunPosition(clamped, place).altitude]);
  }
  const top = Math.max(12, ...points.map((p) => p[1])) * 1.08;
  const bottom = Math.min(-12, ...points.map((p) => p[1]));
  const y = (alt: number) => ((top - alt) / (top - bottom)) * 100;
  const path = points.map(([t, a], i) => `${i ? 'L' : 'M'}${x(t).toFixed(2)} ${y(a).toFixed(2)}`).join('');

  const bands = phaseSegments(start, end, [day], place)
    .map((s) => `<i class="phase-${s.phase}" style="left:${x(s.start)}%;width:${x(s.end) - x(s.start)}%"></i>`)
    .join('');

  const marks = ([['日出', day.sunrise], ['日落', day.sunset]] as const)
    .filter((m): m is readonly ['日出' | '日落', number] => m[1] !== null)
    .map(([label, t]) => `<span class="mark" style="left:${x(t)}%">${label}<b>${formatTime(t, place.tz)}</b></span>`)
    .join('');

  let nowMark = '';
  if (isToday) {
    const p = x(now);
    const altitude = sunPosition(now, place).altitude;
    const side = p < 14 ? ' at-start' : p > 86 ? ' at-end' : '';
    nowMark = `<div class="now" style="left:${p}%"><span class="now-label${side}">現在 ${formatTime(now, place.tz)}</span>
      <span class="now-dot" style="top:${y(altitude)}%"></span></div>`;
  }

  const summary = isToday ? `現在 ${formatTime(now, place.tz)}` : '明天的太陽高度與光線時段';
  return `<div class="timeline" role="img" aria-label="光線時間軸，${summary}">
      <div class="curve">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line class="horizon" x1="0" x2="100" y1="${y(0)}" y2="${y(0)}"/>
          <path d="${path}"/>
        </svg>
        <span class="horizon-label" style="top:${y(0)}%">地平線</span>
        ${nowMark}
      </div>
      <div class="bands">${bands}${isToday ? `<i class="now-line" style="left:${x(now)}%"></i>` : ''}</div>
      <div class="marks">${marks}</div>
    </div>
    <ul class="legend">
      <li><i class="phase-blue"></i>藍調時刻（Blue Hour）</li>
      <li><i class="phase-golden"></i>黃金時刻（Golden Hour）</li>
      <li><i class="phase-day"></i>白天</li>
    </ul>`;
}

export function renderTimes(day: LightDay, place: Place): string {
  const one = (t: number | null) => (t === null ? '不會發生' : formatTime(t, place.tz));
  const range = (a: number | null, b: number | null) => {
    if (a === null && b === null) return '不會發生';
    if (a === null) return `到 ${one(b)}`;
    if (b === null) return `${one(a)} 起`;
    return `${one(a)}–${one(b)}`;
  };
  const direction = (t: number | null) =>
    t === null ? '' : `<small>方位 ${formatAzimuth(sunPosition(t, place).azimuth)}</small>`;
  const row = (kind: string, label: string, value: string, extra = '') =>
    `<div class="time-row"><dt><i class="${kind}"></i>${label}</dt><dd>${value}${extra}</dd></div>`;

  return `<div class="times">
    <section><h3>早晨</h3><dl>
      ${row('phase-blue', '藍調時刻', range(day.morningBlueStart, day.morningGoldenStart))}
      ${row('phase-golden', '黃金時刻', range(day.morningGoldenStart, day.morningGoldenEnd))}
      ${row('sun-mark', '日出', one(day.sunrise), direction(day.sunrise))}
    </dl></section>
    <section><h3>傍晚</h3><dl>
      ${row('phase-golden', '黃金時刻', range(day.eveningGoldenStart, day.eveningGoldenEnd))}
      ${row('sun-mark', '日落', one(day.sunset), direction(day.sunset))}
      ${row('phase-blue', '藍調時刻', range(day.eveningGoldenEnd, day.eveningBlueEnd))}
    </dl></section>
  </div>`;
}

const R = 52;

function polar(azimuth: number, r: number): [string, string] {
  const a = (azimuth * Math.PI) / 180;
  return [(70 + r * Math.sin(a)).toFixed(1), (70 - r * Math.cos(a)).toFixed(1)];
}

export function renderCompass(day: LightDay, place: Place, now: number, isToday: boolean): string {
  const ray = (t: number | null) => {
    if (t === null) return '';
    const [px, py] = polar(sunPosition(t, place).azimuth, R);
    return `<line class="ray" x1="70" y1="70" x2="${px}" y2="${py}"/><circle class="ray-end" cx="${px}" cy="${py}" r="4.5"/>`;
  };
  const sun = sunPosition(now, place);
  const up = isToday && sun.altitude > -0.8;
  const [sx, sy] = polar(sun.azimuth, R * (1 - Math.max(0, sun.altitude) / 90));
  const ticks = Array.from({ length: 16 }, (_, i) => {
    const [x1, y1] = polar(i * 22.5, R);
    const [x2, y2] = polar(i * 22.5, i % 4 ? R - 4 : R - 8);
    return `<line class="tick" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  const line = (label: string, t: number | null) =>
    t === null ? '' : `<li><span>${label}</span>${formatAzimuth(sunPosition(t, place).azimuth)}</li>`;

  return `<svg class="compass" viewBox="0 0 140 140" role="img" aria-label="太陽方位圖，上方為北">
      <circle class="ring" cx="70" cy="70" r="${R}"/>${ticks}
      <text x="70" y="12">北</text><text x="131" y="74.5">東</text><text x="70" y="137">南</text><text x="9" y="74.5">西</text>
      ${ray(day.sunrise)}${ray(day.sunset)}
      ${up ? `<circle class="sun-now" cx="${sx}" cy="${sy}" r="6"/>` : ''}
    </svg>
    <ul class="directions">
      ${line('日出', day.sunrise)}
      ${line('正午', day.solarNoon)}
      ${line('日落', day.sunset)}
      ${up ? `<li class="is-now"><span>現在太陽</span>${Math.round(sun.azimuth) % 360}° ${azimuthToDirection(sun.azimuth)}，仰角 ${Math.max(0, Math.round(sun.altitude))}°</li>` : ''}
    </ul>`;
}
