/**
 * Yargısız (adherence-neutral) davranışın kapalı döngü testi: uygulamanın kendi kurulum,
 * günlük kayıt, haftalık check-in ve kalori döngüsü akışıyla 8 hafta simülasyon.
 *
 * - Plana uyan kişi: her gün hedef kadar yer, doğru girer.
 * - Az yiyen ve doğru giren: her gün hedefin 200 kcal altında yer, yediğini girer.
 * - Az yiyen ama hedefi giren: 200 kcal az yer, deftere hedefi yazar (kaçınılması gereken durum).
 *
 * Beklenen: doğru girildiği sürece harcama tahmini doğru kalır ve hedef yükselmez; yalnızca
 * yanlış girişte harcama ~200 kcal şişer ve hedef yükselir.
 */
import { describe, expect, it } from 'vitest';
import { average } from './adherenceSim';

describe('plana uymamak hesabı şaşırtmaz (doğru girildiği sürece)', () => {
  const adherent = average('adherent');
  const under = average('underTruthful');
  const wrong = average('underLogsTarget');

  it('her gün 200 kcal az yiyip doğru giren kişide harcama tahmini doğru kalır', () => {
    expect(Math.abs(under.tdeeError)).toBeLessThan(110);
    expect(Math.abs(adherent.tdeeError)).toBeLessThan(110);
  });

  it('az yemek hedefi yükseltmez: hedef plana uyan kişiden yüksek değil, başlangıçtan da düşük', () => {
    expect(under.lastPlan).toBeLessThanOrEqual(adherent.lastPlan + 15);
    expect(under.lastPlan).toBeLessThan(under.firstPlan);
    // Az yiyen daha çok kilo verir
    expect(under.weight).toBeLessThan(adherent.weight - 1);
  });

  it('yediğini değil hedefi yazarsan harcama ~200 kcal şişer ve hedef yükselir', () => {
    expect(wrong.tdeeError).toBeGreaterThan(140);
    expect(wrong.lastPlan - under.lastPlan).toBeGreaterThan(130);
  });
});
