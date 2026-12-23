/** 地球平均半徑（公里） */
const EARTH_RADIUS = 6371.0088;

export interface Coordinates {
  lat: number;
  lng: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** 將經度收斂到 −180（含）至 180（不含） */
export const normalizeLng = (lng: number): number => ((((lng + 180) % 360) + 360) % 360) - 180;

/** 從起點沿方位角（正北為 0°，順時針）走指定公里數後的球面終點 */
export function destinationPoint(from: Coordinates, azimuth: number, km: number): Coordinates {
  const d = km / EARTH_RADIUS;
  const bearing = rad(azimuth);
  const lat1 = rad(from.lat);
  const sinLat2 = Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing);
  const lat2 = Math.asin(Math.min(1, Math.max(-1, sinLat2)));
  const dLng = Math.atan2(
    Math.sin(bearing) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * sinLat2,
  );
  return { lat: deg(lat2), lng: normalizeLng(from.lng + deg(dLng)) };
}
