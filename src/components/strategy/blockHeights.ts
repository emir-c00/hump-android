/**
 * Yığılmış sütundaki blok yükseklikleri. Bloklar kalori payıyla orantılıdır; ancak sıfırdan büyük
 * her blok en az `min` piksel alır ki gram etiketi okunabilsin (ör. ketojenik planda küçük karb bloğu).
 * Eksik kalan yükseklik diğer bloklardan kalori paylarıyla orantılı düşülür. Sütun bunun için çok
 * kısaysa düz orantı kullanılır.
 */
export function blockHeights(values: number[], usable: number, min: number): number[] {
  const n = values.length;
  const total = values.reduce((a, v) => a + Math.max(0, v), 0);
  if (n === 0 || total <= 0 || usable <= 0) return values.map(() => 0);
  const proportional = values.map((v) => (usable * Math.max(0, v)) / total);
  const nonZero = values.filter((v) => v > 0).length;
  if (min <= 0 || nonZero * min > usable) return proportional;

  const fixed = new Set<number>();
  for (let guard = 0; guard < n; guard++) {
    const freeTotal = values.reduce((a, v, i) => (fixed.has(i) ? a : a + Math.max(0, v)), 0);
    const freeSpace = usable - fixed.size * min;
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (fixed.has(i) || values[i] <= 0) continue;
      if ((freeSpace * values[i]) / freeTotal < min) {
        fixed.add(i);
        changed = true;
      }
    }
    if (!changed) {
      return values.map((v, i) => (v <= 0 ? 0 : fixed.has(i) ? min : (freeSpace * v) / freeTotal));
    }
  }
  return proportional;
}
