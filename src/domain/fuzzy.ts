import { fold } from './text';

/** Küçük yazım farklılıklarını uydurma olmadan, yalnız yakın sözcüklerde tolere eder. */
export function editDistance(a: string, b: string, limit = 1): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(
        current[j - 1]! + 1,
        previous[j]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      current[j] = value; rowMin = Math.min(rowMin, value);
    }
    if (rowMin > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/** Kısa sözcüklerde belirsizliği artırmamak için yalnız en az beş harfli yakın eşleşmeye izin verir. */
export function fuzzyWordEqual(a: string, b: string): boolean {
  const x = fold(a); const y = fold(b);
  if (x === y) return true;
  if (x.length < 5 || y.length < 5 || Math.abs(x.length - y.length) > 1) return false;
  return editDistance(x, y, 1) <= 1;
}

/** Metindeki her sözcükte Türkçe katlamayı ve sınırlı tek harfli yazım toleransını uygular. */
export function textHasWord(text: string, word: string): boolean {
  const wanted = fold(word);
  if (!wanted) return true;
  const words = fold(text).split(/[^\p{L}\d]+/u).filter(Boolean);
  return words.some((x) => x === wanted || fuzzyWordEqual(x, wanted));
}

/** Veritabanı metin aramasında trigram benzerliği için konservatif eşik. */
export const SEARCH_FUZZY_SIMILARITY = 0.6;
