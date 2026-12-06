import { useEffect, useState } from 'react';

export type Route = 'kurulum' | 'strateji' | 'takip';
const ROUTES: Route[] = ['kurulum', 'strateji', 'takip'];

/** Eski sürümün adresleri yeni sekmelere yönlenir */
const LEGACY: Record<string, Route> = { panel: 'strateji', kayit: 'takip', grafikler: 'takip', ayarlar: 'kurulum' };

function parse(): Route | null {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  if ((ROUTES as string[]).includes(raw)) return raw as Route;
  return LEGACY[raw] ?? null;
}

/** Sekme değişince kaydırılacak bölüm (ör. Strateji'deki "Hedefi düzenle" → Kurulum'daki hedef kartı) */
let pendingFocus: string | null = null;

export function takePendingFocus(): string | null {
  const id = pendingFocus;
  pendingFocus = null;
  return id;
}

/**
 * Düz hash adlarıyla yönlendirme (#kurulum, #strateji, #takip): geri tuşu çalışır, alt dizinde ve gömülü
 * görünümde sorun çıkarmaz. Adres boşsa varsayılan sekme kullanılır.
 */
export function useRoute(fallback: Route) {
  const [route, setRoute] = useState<Route | null>(parse);
  useEffect(() => {
    const onChange = () => {
      setRoute(parse());
      const focus = pendingFocus;
      if (!focus) window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route ?? fallback;
}

export function navigate(route: Route, focusId?: string): void {
  pendingFocus = focusId ?? null;
  if (parse() === route) {
    // Aynı sekmedeyiz: doğrudan bölüme kaydır
    if (focusId) scrollToSection(takePendingFocus() as string);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  window.location.hash = route;
}

export function scrollToSection(id: string): void {
  window.setTimeout(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top, behavior: 'smooth' });
  }, 60);
}
