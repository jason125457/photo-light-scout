const DIRECTIONS = [
  '北', '北北東', '東北', '東北東',
  '東', '東南東', '東南', '南南東',
  '南', '南南西', '西南', '西南西',
  '西', '西北西', '西北', '北北西',
] as const;

export type Direction = (typeof DIRECTIONS)[number];

/** 將方位角（正北為 0°，順時針）轉為十六方位中文名稱，可接受負值與超過 360 的角度。 */
export function azimuthToDirection(degrees: number): Direction {
  if (!Number.isFinite(degrees)) throw new RangeError('方位角必須是有限數值');
  const normalized = ((degrees % 360) + 360) % 360;
  return DIRECTIONS[Math.round(normalized / 22.5) % 16]!;
}

/** 例如「246° 西南西」 */
export function formatAzimuth(degrees: number): string {
  const direction = azimuthToDirection(degrees);
  const rounded = Math.round(((degrees % 360) + 360) % 360) % 360;
  return `${rounded}° ${direction}`;
}
