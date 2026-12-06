import type { ConfidenceLevel, GoalType, NutritionStatus, WeightTag } from '../types';

export const WEIGHT_TAGS: { id: WeightTag; label: string }[] = [
  { id: 'salty', label: 'Tuzlu Yemek' },
  { id: 'poorSleep', label: 'Kötü Uyku' },
  { id: 'hardTraining', label: 'Ağır Antrenman / Uzun Koşu' },
  { id: 'lateMeal', label: 'Geç Yemek' },
  { id: 'highCarb', label: 'Yüksek Karb' },
];

export const TAG_LABEL: Record<WeightTag, string> = Object.fromEntries(
  WEIGHT_TAGS.map((t) => [t.id, t.label]),
) as Record<WeightTag, string>;

export const GOAL_LABEL: Record<GoalType, string> = {
  cut: 'Kilo Verme',
  maintain: 'Kilo Koruma',
  bulk: 'Kilo Alma',
};

export const GOAL_SHORT: Record<GoalType, string> = {
  cut: 'Kilo ver',
  maintain: 'Koru',
  bulk: 'Kilo al',
};

export const STATUS_LABEL: Record<NutritionStatus, string> = {
  logged: 'Girildi',
  estimated: 'Tahmini',
  skipped: 'Eksik sayıldı',
};

export const CONFIDENCE_LABEL: Record<ConfidenceLevel, string> = {
  low: 'Düşük',
  medium: 'Orta',
  high: 'Yüksek',
};
