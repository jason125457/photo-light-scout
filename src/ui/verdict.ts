import { HORIZON_KM } from '../lib/horizon';
import { HORIZON_BLOCKED, HORIZON_OPEN, type LightVerdict } from '../lib/score';
import type { ShootingWindow } from '../lib/sun';
import { formatAzimuth } from '../lib/azimuth';
import { formatTime } from '../lib/time';
import { escapeHtml } from './dom';
import { percent, visibility } from './format';

export interface ScoredWindow extends ShootingWindow {
  verdict: LightVerdict | null;
}

export type DayOffset = 0 | 1;

/** 挑出最值得去的時段；同分時偏好傍晚 */
export function bestWindow(windows: ScoredWindow[], now: number): ScoredWindow | null {
  return windows
    .filter((w) => w.end > now)
    .reduce<ScoredWindow | null>(
      (best, w) => (!best || (w.verdict?.score ?? -1) >= (best.verdict?.score ?? -1) ? w : best),
      null,
    );
}

const periodName = (w: ShootingWindow): string => (w.event === 'sunrise' ? '早晨' : '傍晚');

export function renderVerdict(opts: {
  windows: ScoredWindow[];
  now: number;
  tz: string;
  dayLabel: string;
  loading: boolean;
}): string {
  const { windows, now, tz, dayLabel, loading } = opts;
  const best = bestWindow(windows, now);

  let lead: string;
  if (windows.length === 0) {
    lead = `<p class="level">沒有日出日落</p>
      <p class="headline">此地${dayLabel}處於永晝或永夜，請參考下方太陽高度與逐時雲量。</p>`;
  } else if (!best) {
    lead = `<p class="level">${dayLabel}的光線時段已結束</p>
      <p class="headline">切換到「明天」看下一次機會。</p>`;
  } else {
    const v = best.verdict;
    const inProgress = best.arriveBy <= now;
    const time = formatTime(inProgress ? best.end : best.arriveBy, tz);
    const caption = inProgress ? '前都還能拍' : v?.level.id === 'poor' ? '前就位，若仍想去' : '前就位';
    const level = v ? v.level.label : loading ? '正在讀取天氣' : '沒有天氣資料';
    const headline = v
      ? v.headline
      : loading
        ? '太陽時間已算好，雲量與降雨稍後補上。'
        : '目前只能提供太陽時間，連上網路後會自動補上建議。';
    lead = `<p class="level" data-level="${v?.level.id ?? 'none'}">${level}</p>
      <p class="arrive"><span class="arrive-period">${periodName(best)}</span><strong>${time}</strong><span>${caption}</span></p>
      <p class="headline">${escapeHtml(headline)}</p>`;
  }

  return `<div class="lead">${lead}</div>
    ${windows.length ? `<ul class="windows">${windows.map((w) => windowRow(w, now, tz, loading)).join('')}</ul>` : ''}`;
}

function horizonRow({ horizonLow, humidity }: LightVerdict['factors'], loading: boolean): string {
  const damp = humidity === null ? '' : `<span>濕度 <b>${percent(humidity)}</b></span>`;
  if (horizonLow === null) {
    const note = loading
      ? '正在讀取地平線資料，先以拍攝地天氣判斷'
      : '地平線資料暫時無法取得，目前以拍攝地天氣判斷';
    return `<p class="horizon-row">${damp}<small>${note}</small></p>`;
  }
  const [state, text] = horizonLow >= HORIZON_BLOCKED
    ? ['blocked', '陽光易被擋']
    : horizonLow >= HORIZON_OPEN ? ['partial', '部分受阻'] : ['open', '透光良好'];
  return `<p class="horizon-row"><span>地平線 ${HORIZON_KM}km 低雲 <b>${percent(horizonLow)}</b></span>
    <span class="horizon-state" data-state="${state}">${text}</span>${damp}</p>`;
}

function windowRow(w: ScoredWindow, now: number, tz: string, loading: boolean): string {
  const v = w.verdict;
  const past = w.end <= now;
  const facts = v
    ? `<dl class="facts">
        <div><dt>中高雲</dt><dd>${percent(v.factors.midHigh)}</dd></div>
        <div><dt>低雲</dt><dd>${percent(v.factors.low)}</dd></div>
        <div><dt>降雨</dt><dd>${percent(v.factors.rain)}</dd></div>
        <div><dt>能見度</dt><dd>${visibility(v.factors.visibility)}</dd></div>
      </dl>${horizonRow(v.factors, loading)}`
    : '';
  return `<li class="window${past ? ' is-past' : ''}">
    <div class="window-head">
      <h3>${periodName(w)} ${formatTime(w.arriveBy, tz)}–${formatTime(w.end, tz)}</h3>
      <span class="window-dir">${w.event === 'sunrise' ? '日出' : '日落'}方位 ${formatAzimuth(w.azimuth)}</span>
      <span class="window-level">${past ? '已結束' : v ? v.level.label : '尚無評分'}</span>
    </div>
    ${v
      ? `<div class="score"><div class="score-track"><div class="score-fill" data-level="${v.level.id}" style="width:${v.score}%"></div></div>
         <span class="score-num">${v.score} 分</span></div>`
      : ''}
    ${facts}
  </li>`;
}
