import type { Place } from './types';

const TW = 'Asia/Taipei';
const JP = 'Asia/Tokyo';

export const PRESETS: readonly Place[] = [
  { id: 'taipei', name: '台北', lat: 25.0375, lng: 121.5637, tz: TW },
  { id: 'yangmingshan', name: '陽明山', lat: 25.1664, lng: 121.5475, tz: TW },
  { id: 'tamsui', name: '淡水', lat: 25.1697, lng: 121.4394, tz: TW },
  { id: 'jiufen', name: '九份', lat: 25.1098, lng: 121.8452, tz: TW },
  { id: 'ishigaki', name: '石垣島', lat: 24.3448, lng: 124.1572, tz: JP },
];

/** Open-Meteo 以繁體中文查台灣與日本地名常無結果，內建常用拍攝地點補足。 */
const BUILT_IN: ReadonlyArray<readonly [name: string, detail: string, lat: number, lng: number, tz: string]> = [
  ['基隆', '台灣', 25.1283, 121.7419, TW],
  ['桃園', '台灣', 24.9937, 121.301, TW],
  ['新竹', '台灣', 24.8039, 120.9647, TW],
  ['苗栗', '台灣', 24.5602, 120.8214, TW],
  ['台中', '台灣', 24.1477, 120.6736, TW],
  ['高美濕地', '台中市・台灣', 24.3122, 120.5497, TW],
  ['彰化', '台灣', 24.0809, 120.5385, TW],
  ['南投', '台灣', 23.9157, 120.6869, TW],
  ['日月潭', '南投縣・台灣', 23.8573, 120.916, TW],
  ['清境農場', '南投縣・台灣', 24.0567, 121.1622, TW],
  ['合歡山', '南投縣・台灣', 24.1425, 121.2714, TW],
  ['雲林', '台灣', 23.7092, 120.5434, TW],
  ['嘉義', '台灣', 23.4801, 120.4491, TW],
  ['阿里山', '嘉義縣・台灣', 23.5106, 120.8025, TW],
  ['台南', '台灣', 22.9997, 120.227, TW],
  ['高雄', '台灣', 22.6273, 120.3014, TW],
  ['屏東', '台灣', 22.6761, 120.4942, TW],
  ['墾丁', '屏東縣・台灣', 21.946, 120.7969, TW],
  ['宜蘭', '台灣', 24.757, 121.753, TW],
  ['花蓮', '台灣', 23.9769, 121.6044, TW],
  ['太魯閣', '花蓮縣・台灣', 24.1587, 121.6216, TW],
  ['台東', '台灣', 22.7583, 121.1444, TW],
  ['澎湖', '台灣', 23.5711, 119.5793, TW],
  ['金門', '台灣', 24.4321, 118.3171, TW],
  ['馬祖', '連江縣・台灣', 26.1608, 119.9496, TW],
  ['綠島', '台東縣・台灣', 22.6617, 121.4903, TW],
  ['蘭嶼', '台東縣・台灣', 22.0464, 121.5486, TW],
  ['沖繩那霸', '日本', 26.2124, 127.6792, JP],
  ['宮古島', '沖繩縣・日本', 24.8055, 125.2811, JP],
  ['東京', '日本', 35.6895, 139.6917, JP],
  ['大阪', '日本', 34.6937, 135.5023, JP],
  ['京都', '日本', 35.0116, 135.7681, JP],
  ['富士山河口湖', '山梨縣・日本', 35.5171, 138.7518, JP],
  ['札幌', '北海道・日本', 43.0618, 141.3545, JP],
  ['首爾', '南韓', 37.5665, 126.978, 'Asia/Seoul'],
];

export const normalizeName = (s: string): string => s.trim().replaceAll('臺', '台');

const ALL: readonly Place[] = [
  ...PRESETS,
  ...BUILT_IN.map(([name, detail, lat, lng, tz]) => ({ id: `spot:${name}`, name, detail, lat, lng, tz })),
];

/** 離線也可用的內建地點搜尋 */
export function searchBuiltIn(query: string): Place[] {
  const q = normalizeName(query);
  if (!q) return [];
  const bare = q.length > 2 ? q.replace(/[市縣都府]$/, '') : q;
  return ALL.filter((p) => p.name.includes(bare) || p.detail?.startsWith(q));
}
