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
}

export interface WeatherData {
  fetchedAt: number;
  tz: string;
  hours: HourlyPoint[];
}

export type LightEvent = 'sunrise' | 'sunset';
