import dictionary from 'opencc-js/dict/STCharacters';

const table = new Map<string, string>();
for (const entry of dictionary.split('|')) {
  const [from, to] = entry.split(' ');
  if (from && to) table.set(from, to);
}
// 全站統一寫「台」
table.set('台', '台').set('臺', '台');

/** 逐字簡轉繁，足以處理地名 */
export function toTraditional(text: string): string {
  return Array.from(text, (c) => table.get(c) ?? c).join('');
}
