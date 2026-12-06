/**
 * Makro renkleri: koyu kart yüzeyi (#141416) için doğrulandı (dataviz denetleyicisi, tüm çiftler:
 * renk körlüğü ΔE ≥ 10, normal görüşte ΔE ≥ 18, yüzeye karşıtlık ≥ 3:1). Değerler blokların içinde
 * siyah yazıyla da yazılır (renk tek başına anlam taşımaz).
 */
export const MACRO_COLOR = {
  protein: '#cc572a',
  fat: '#c69612',
  carbs: '#0e9e73',
} as const;

export const KCAL_PILL = '#5fa1f3';
export const ON_DATA = '#000000';

export const MACRO_LETTER = { protein: 'P', fat: 'Y', carbs: 'K' } as const;
export const MACRO_NAME = { protein: 'Protein', fat: 'Yağ', carbs: 'Karbonhidrat' } as const;
