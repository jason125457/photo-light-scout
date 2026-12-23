import type { HourlyPoint, Place, WeatherData } from './lib/types';
import { PRESETS, searchBuiltIn } from './lib/places';
import { searchPlaces } from './lib/geocode';
import { fetchHorizon, findHorizon } from './lib/horizon';
import { evaluateLight } from './lib/score';
import { loadPlace, loadWeather, savePlace, saveWeather } from './lib/storage';
import { getLightDay, shootingWindows, type LightDay, type ShootingWindow } from './lib/sun';
import { HOUR, MINUTE, addDays, dateKey, formatDate, formatOffset, formatTime } from './lib/time';
import { fetchWeather } from './lib/weather';
import { el, escapeHtml } from './ui/dom';
import {
  hourIndexAt, hourOffset, renderHourTable, renderHourlyChart, renderReadout,
} from './ui/hourly';
import { renderCompass, renderTimeline, renderTimes } from './ui/light';
import { bestWindow, renderVerdict, type DayOffset, type ScoredWindow } from './ui/verdict';

const FRESH_FOR = 20 * MINUTE;
const DAY_LABELS = ['今天', '明天'] as const;

let place: Place = loadPlace() ?? PRESETS[0]!;
let weather: WeatherData | null = null;
let loading = false;
let failed = false;
let dayOffset: DayOffset = 0;
let hours: HourlyPoint[] = [];
let selectedHour = 0;
/** 每次載入遞增，讓較慢的舊請求不會蓋掉新地點 */
let loadId = 0;

// ---------- 資料 ----------

function lightDay(offset: number, now: number): LightDay {
  return getLightDay(addDays(dateKey(now, place.tz), offset), place);
}

function scoredWindows(offset: DayOffset, now: number): ScoredWindow[] {
  const horizonFor = (w: ShootingWindow) => {
    const point = findHorizon(weather?.horizon, w);
    // 結論中的方向以該時段實際的太陽方位為準
    return point && { azimuth: w.azimuth, hours: point.hours };
  };
  return shootingWindows(lightDay(offset, now), place).map((w) => ({
    ...w,
    verdict: weather
      ? evaluateLight({
          event: w.event,
          eventTime: w.eventTime,
          arriveBy: w.arriveBy > now ? formatTime(w.arriveBy, place.tz) : null,
          dayLabel: DAY_LABELS[offset],
          hours: weather.hours,
          horizon: horizonFor(w),
        })
      : null,
  }));
}

/** 今天的光線時段都結束後，預設直接看明天 */
function defaultDay(now: number): DayOffset {
  const windows = shootingWindows(lightDay(0, now), place);
  return windows.length > 0 && windows.every((w) => w.end <= now) ? 1 : 0;
}

async function loadWeatherFor(target: Place): Promise<void> {
  const id = ++loadId;
  loading = true;
  failed = false;
  render();
  try {
    const now = Date.now();
    const windows = [0, 1].flatMap((offset) => shootingWindows(lightDay(offset, now), target));
    const [fresh, horizon] = await Promise.all([
      fetchWeather(target.lat, target.lng),
      // 地平線資料失敗不影響拍攝地天氣，沿用上次的快取；沒有快取則以單點評分
      fetchHorizon(target, windows).catch(() => loadWeather(target.id)?.horizon),
    ]);
    const data: WeatherData = { ...fresh, horizon };
    saveWeather(target.id, data);
    if (id !== loadId) return;
    weather = data;
    if (data.tz !== place.tz) {
      place = { ...place, tz: data.tz };
      savePlace(place);
    }
  } catch {
    if (id !== loadId) return;
    failed = true;
  }
  loading = false;
  render();
}

function selectPlace(next: Place): void {
  place = next;
  savePlace(next);
  weather = loadWeather(next.id);
  loading = false;
  failed = false;
  selectedHour = 0;
  dayOffset = defaultDay(Date.now());
  el('hourly').replaceChildren();
  renderPlaces();
  refreshIfStale();
}

function refreshIfStale(): void {
  const oldest = Math.min(weather?.fetchedAt ?? 0, weather?.horizon?.fetchedAt ?? 0);
  if (!failed && Date.now() - oldest < FRESH_FOR) {
    loadId++;
    render();
  } else {
    void loadWeatherFor(place);
  }
}

// ---------- 畫面 ----------

function renderPlaces(): void {
  el('places').innerHTML = PRESETS.map(
    (p) => `<button type="button" data-place="${p.id}"${p.id === place.id ? ' aria-current="true"' : ''}>${p.name}</button>`,
  ).join('');
}

function render(): void {
  const now = Date.now();
  renderSummary(now);
  renderLight(now);
  renderHourly(now);
}

function renderSummary(now: number): void {
  el('place-name').innerHTML =
    escapeHtml(place.name) + (place.detail ? ` <small>${escapeHtml(place.detail)}</small>` : '');
  el('place-clock').textContent = `當地 ${formatTime(now, place.tz)}（${formatOffset(now, place.tz)}）`;

  const today = dateKey(now, place.tz);
  for (const offset of [0, 1] as const) {
    const windows = scoredWindows(offset, now);
    const best = bestWindow(windows, now);
    const note = best ? (best.verdict?.level.label ?? '尚無評分') : windows.length ? '已結束' : '無日出日落';
    const button = el(`day-${offset}`);
    button.innerHTML = `<b>${DAY_LABELS[offset]}</b> <span>${formatDate(addDays(today, offset))}</span><em>${note}</em>`;
    button.setAttribute('aria-pressed', String(offset === dayOffset));
    if (offset === dayOffset) {
      el('verdict').innerHTML = renderVerdict({
        windows, now, tz: place.tz, dayLabel: DAY_LABELS[offset], loading,
      });
    }
  }

  const stampOf = (t: number) => `${formatDate(dateKey(t, place.tz))}${formatTime(t, place.tz)}`;
  const stamp = weather ? stampOf(weather.fetchedAt) : '';
  const horizonAt = weather?.horizon?.fetchedAt;
  // 兩份資料同時取得；時間差很多代表這次地平線請求失敗，用的是舊快取
  const horizonNote = weather && horizonAt !== undefined && weather.fetchedAt - horizonAt > MINUTE
    ? `，地平線為 ${stampOf(horizonAt)} 的快取`
    : '';
  const reason = navigator.onLine ? '天氣服務暫時連不上' : '目前離線';
  el('data-status').textContent = loading
    ? weather ? `正在更新，先顯示 ${stamp} 的資料` : '正在讀取天氣資料'
    : failed
      ? weather ? `${reason}，顯示 ${stamp} 的快取資料` : `${reason}，太陽時間仍可使用`
      : weather ? `天氣資料時間 ${stamp}${horizonNote}` : '';
  el('retry').hidden = loading;
}

function renderLight(now: number): void {
  const day = lightDay(dayOffset, now);
  const isToday = dayOffset === 0;
  el('light-title').textContent = `${DAY_LABELS[dayOffset]}的光線時間`;
  el('timeline').innerHTML = renderTimeline(day, place, now, isToday);
  el('times').innerHTML = renderTimes(day, place);
  el('compass').innerHTML = renderCompass(day, place, now, isToday);
}

function renderHourly(now: number): void {
  const previous = hours[selectedHour]?.t;
  const from = Math.floor(now / HOUR) * HOUR;
  // 部分時區的整點不在 UTC 整點上，因此以「該小時尚未結束」判斷
  hours = (weather?.hours ?? []).filter((h) => h.t + HOUR > now && h.t < from + 48 * HOUR);
  const available = hours.length > 0;
  el('readout').hidden = !available;
  el('hourly-legend').hidden = !available;
  el('table-wrap').hidden = !available;
  if (!available) {
    el('hourly').innerHTML = `<p class="empty">${
      loading ? '正在讀取逐時天氣' : '目前沒有可用的逐時天氣，連上網路後請按「重新整理」。'
    }</p>`;
    return;
  }
  const found = hours.findIndex((h) => h.t === previous);
  selectedHour = Math.max(0, found);

  const scrollLeft = document.getElementById('hour-scroll')?.scrollLeft ?? 0;
  const hadFocus = document.activeElement?.id === 'hour-scroll';
  const days = [-1, 0, 1, 2, 3].map((o) => lightDay(o, now));
  el('hourly').innerHTML = renderHourlyChart(hours, days, place, now);
  el('hour-table').innerHTML = renderHourTable(hours, place, now);
  const scroller = el('hour-scroll');
  scroller.scrollLeft = scrollLeft;
  if (hadFocus) scroller.focus({ preventScroll: true });
  showHour(selectedHour);
}

function showHour(index: number): void {
  const h = hours[index];
  if (!h) return;
  selectedHour = index;
  el('readout').innerHTML = renderReadout(h, place, Date.now());
  document.getElementById('hour-cursor')?.setAttribute('x', String(hourOffset(index)));
  const scroller = el('hour-scroll');
  scroller.setAttribute('aria-valuenow', String(index));
  scroller.setAttribute('aria-valuetext', el('readout').querySelector('p')?.textContent ?? '');
}

// ---------- 互動 ----------

el('places').addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('[data-place]')?.dataset.place;
  const next = PRESETS.find((p) => p.id === id);
  if (!next) return;
  showNotice('');
  selectPlace(next);
});

for (const offset of [0, 1] as const) {
  el(`day-${offset}`).addEventListener('click', () => {
    dayOffset = offset;
    const now = Date.now();
    renderSummary(now);
    renderLight(now);
  });
}

el('retry').addEventListener('click', () => void loadWeatherFor(place));

const chart = el('hourly');

function pickHour(e: MouseEvent): void {
  const svg = (e.target as Element).closest('svg');
  if (!svg) return;
  const index = hourIndexAt(e.clientX - svg.getBoundingClientRect().left, hours.length);
  if (index !== selectedHour) showHour(index);
}

chart.addEventListener('click', pickHour);
chart.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') pickHour(e);
});
chart.addEventListener('keydown', (e) => {
  const steps: Record<string, number> = {
    ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -hours.length, End: hours.length,
  };
  const step = steps[e.key];
  if (step === undefined || hours.length === 0) return;
  e.preventDefault();
  showHour(Math.min(hours.length - 1, Math.max(0, selectedHour + step)));
  const scroller = el('hour-scroll');
  scroller.scrollLeft = hourOffset(selectedHour) - scroller.clientWidth / 2;
});

function showNotice(message: string): void {
  const notice = el('notice');
  notice.textContent = message;
  notice.hidden = !message;
}

// 定位
const locateButton = el<HTMLButtonElement>('locate');

const GEO_ERRORS: Record<number, string> = {
  1: '沒有定位權限。請到瀏覽器設定允許此網站使用位置，或改用地點搜尋。',
  2: '目前無法取得位置，請確認定位服務已開啟，或改用地點搜尋。',
  3: '定位逾時，請到訊號較好的地方再試一次。',
};

locateButton.addEventListener('click', () => {
  showNotice('');
  if (!('geolocation' in navigator)) {
    showNotice('這個瀏覽器不支援定位，請改用地點搜尋。');
    return;
  }
  locateButton.disabled = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      locateButton.disabled = false;
      const lat = Number(coords.latitude.toFixed(3));
      const lng = Number(coords.longitude.toFixed(3));
      closeSearch();
      selectPlace({
        id: `here:${lat.toFixed(2)},${lng.toFixed(2)}`,
        name: '目前位置',
        detail: `${Math.abs(lat).toFixed(2)}°${lat < 0 ? '南' : '北'}，${Math.abs(lng).toFixed(2)}°${lng < 0 ? '西' : '東'}`,
        lat,
        lng,
        // 人就在當地，裝置時區即為當地時區；取得天氣後會再以 API 回傳值校正
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    },
    (err) => {
      locateButton.disabled = false;
      showNotice(GEO_ERRORS[err.code] ?? '定位失敗，請改用地點搜尋。');
    },
    { timeout: 12_000, maximumAge: 5 * MINUTE },
  );
});

// 地點搜尋
const searchPanel = el('search-panel');
const searchToggle = el('search-toggle');
const searchInput = el<HTMLInputElement>('search-input');
const searchStatus = el('search-status');
let results: Place[] = [];
let searchId = 0;
let searchTimer: number | undefined;

function closeSearch(): void {
  searchPanel.hidden = true;
  searchToggle.setAttribute('aria-expanded', 'false');
}

function showResults(list: Place[]): void {
  results = list;
  el('search-results').innerHTML = list
    .map((p, i) => `<li><button type="button" data-result="${i}">${escapeHtml(p.name)}${p.detail ? `<small>${escapeHtml(p.detail)}</small>` : ''}</button></li>`)
    .join('');
}

async function runSearch(): Promise<void> {
  window.clearTimeout(searchTimer);
  const query = searchInput.value.trim();
  const id = ++searchId;
  const builtIn = searchBuiltIn(query);
  showResults(builtIn);
  if (!query) {
    searchStatus.textContent = '';
    return;
  }
  searchStatus.textContent = '搜尋中';
  try {
    const found = await searchPlaces(query);
    if (id !== searchId) return;
    showResults(found);
    searchStatus.textContent = found.length
      ? ''
      : '找不到這個地點，請試試完整地名（例如「臺東市」）或英文名稱。';
  } catch {
    if (id !== searchId) return;
    searchStatus.textContent = builtIn.length
      ? '線上搜尋暫時無法使用，先列出內建地點。'
      : '線上搜尋暫時無法使用，請稍後再試。';
  }
}

searchToggle.addEventListener('click', () => {
  if (!searchPanel.hidden) {
    closeSearch();
    return;
  }
  searchPanel.hidden = false;
  searchToggle.setAttribute('aria-expanded', 'true');
  searchInput.focus();
});

el('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void runSearch();
});

function scheduleSearch(): void {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => void runSearch(), 350);
}

// 注音、拼音組字期間不送出查詢
searchInput.addEventListener('input', (e) => {
  if (!(e as InputEvent).isComposing) scheduleSearch();
});
searchInput.addEventListener('compositionend', scheduleSearch);

el('search-results').addEventListener('click', (e) => {
  const index = (e.target as Element).closest<HTMLElement>('[data-result]')?.dataset.result;
  const next = index === undefined ? undefined : results[Number(index)];
  if (!next) return;
  showNotice('');
  closeSearch();
  selectPlace(next);
});

// 從主畫面回到前景、恢復連線、每分鐘推進「現在」
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !loading) refreshIfStale();
});
window.addEventListener('online', () => {
  if (!loading) refreshIfStale();
});
window.addEventListener('offline', () => renderSummary(Date.now()));

let lastHour = Math.floor(Date.now() / HOUR);
window.setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  const now = Date.now();
  renderSummary(now);
  renderLight(now);
  const hour = Math.floor(now / HOUR);
  if (hour !== lastHour) {
    lastHour = hour;
    renderHourly(now);
  }
}, 30_000);

selectPlace(place);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}
