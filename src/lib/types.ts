export interface Place {
  id: string;
  name: string;
  /** 補充說明，例如「新北市・台灣」 */
  detail?: string;
  lat: number;
  lng: number;
  /** IANA 時區 */
  tz: string;
}

/** 單一整點的天氣；t 為 UTC 毫秒，雲量與機率為 0–100 */
export interface HourlyPoint {
  t: number;
  cloud: number | null;
  low: number | null;
  mid: number | null;
  high: number | null;
  /** 公尺 */
  visibility: number | null;
  rain: number | null;
  temp: number | null;
  /** km/h */
  wind: number | null;
  /** 相對濕度 0–100 */
  humidity: number | null;
}

export interface WeatherData {
  fetchedAt: number;
  tz: string;
  hours: HourlyPoint[];
  /** 太陽方位遠端的雲量；從未成功取得時沒有此欄位 */
  horizon?: HorizonData;
}

export type LightEvent = 'sunrise' | 'sunset';

/** 地平線點單一整點的雲量；t 為 UTC 毫秒 */
export type HorizonHour = Pick<HourlyPoint, 't' | 'low' | 'mid' | 'high'>;

/** 從拍攝地沿日出或日落方位延伸到遠方的取樣點 */
export interface HorizonPoint {
  event: LightEvent;
  azimuth: number;
  lat: number;
  lng: number;
  hours: HorizonHour[];
}

export interface HorizonData {
  fetchedAt: number;
  points: HorizonPoint[];
}
