import { useEffect } from 'react';
import { CalendarCheck, ChartLine, Settings, SlidersHorizontal, Target } from 'lucide-react';
import { closeSheet, openSheet, setState, useSheet, useToast, useView } from './store/store';
import { useRoute, type Route } from './store/router';
import { acknowledgeCheckIns, ensurePlan, runMaintenance } from './lib/state';
import { relativeDay } from './lib/date';
import { requestPersistentStorage } from './lib/storage';
import { SetupPage } from './pages/SetupPage';
import { StrategyPage } from './pages/StrategyPage';
import { TrackPage } from './pages/TrackPage';
import { CheckInSheet } from './components/dashboard/Sheets';
import { CheckInHubSheet } from './components/sheets/CheckInHubSheet';
import { EntrySheet } from './components/sheets/EntrySheet';
import { SettingsSheet } from './components/sheets/SettingsSheet';
import { PhotoViewer } from './components/photos/PhotoViewer';
import { Logo } from './components/ui/Logo';
import { IconButton, cx } from './components/ui/primitives';

const TABS: { route: Route; label: string; icon: typeof Target }[] = [
  { route: 'kurulum', label: 'Hedef ve Kurulum', icon: SlidersHorizontal },
  { route: 'strateji', label: 'Strateji', icon: Target },
  { route: 'takip', label: 'Takip ve Analiz', icon: ChartLine },
];

function ToastHost() {
  const toast = useToast();
  if (!toast) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4"
      style={{ top: 'calc(env(safe-area-inset-top) + 4.25rem)' }}
      role="status"
      aria-live="polite"
    >
      <p
        key={toast.id}
        className={cx(
          'sheet-in rounded-full border px-4 py-2 text-[14px] shadow-lg',
          toast.tone === 'error' ? 'border-critical/50 bg-[#2a1717] text-ink' : 'border-line-strong bg-raised text-ink',
        )}
      >
        {toast.message}
      </p>
    </div>
  );
}

export function App() {
  const { state, view, today } = useView();
  const live = !!state.profile && !!view;
  const route = useRoute(live ? 'strateji' : 'kurulum');
  const sheet = useSheet();

  // Açılışta ve gün değiştiğinde: diyet arası bitişi, vadesi gelen check-in
  useEffect(() => {
    setState((s) => runMaintenance(ensurePlan(s, today), today));
  }, [today]);

  useEffect(() => {
    if (state.profile) void requestPersistentStorage();
  }, [state.profile]);

  const active: Route = live ? route : 'kurulum';
  const page = active === 'strateji' ? <StrategyPage /> : active === 'takip' ? <TrackPage /> : <SetupPage />;

  return (
    <div className="min-h-dvh">
      <header className="safe-top sticky top-0 z-30 bg-night/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <Logo size={28} />
            <span className="num text-[21px] font-semibold text-ink">Denge</span>
          </div>
          <div className="flex items-center gap-1.5">
            {live && view.nextCheckIn && (
              <button
                type="button"
                onClick={() => openSheet('checkin')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-raised px-3 text-[13px] text-ink-2 hover:text-ink"
              >
                <CalendarCheck size={15} aria-hidden="true" />
                Check-in {relativeDay(view.nextCheckIn, today)}
              </button>
            )}
            <IconButton label="Ayarlar" onClick={() => openSheet('settings')}>
              <Settings size={21} />
            </IconButton>
          </div>
        </div>
      </header>

      <main className={cx('mx-auto max-w-5xl px-4 pt-3', live ? 'pb-28' : 'pb-8')}>{page}</main>

      {live && (
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 backdrop-blur" aria-label="Ana menü">
          <ul className="mx-auto grid max-w-lg grid-cols-3">
            {TABS.map((t) => {
              const on = active === t.route;
              const Icon = t.icon;
              return (
                <li key={t.route}>
                  <a
                    href={`#${t.route}`}
                    aria-current={on ? 'page' : undefined}
                    className={cx(
                      'flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium transition-colors',
                      on ? 'text-ink' : 'text-ink-3 hover:text-ink-2',
                    )}
                  >
                    <span className={cx('flex h-7 w-14 items-center justify-center rounded-full', on && 'bg-lavender-soft text-lavender')}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    {t.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      <ToastHost />
      <SettingsSheet open={sheet.name === 'settings'} onClose={closeSheet} state={state} view={view} today={today} />
      {live && (
        <>
          <EntrySheet open={sheet.name === 'entry'} date={sheet.date} focus={sheet.focus} today={today} onClose={closeSheet} />
          <CheckInHubSheet open={sheet.name === 'checkin'} onClose={closeSheet} state={state} view={view} today={today} />
          <CheckInSheet record={view.pendingCheckIn} onClose={() => setState(acknowledgeCheckIns)} />
          <PhotoViewer state={state} view={view} />
        </>
      )}
    </div>
  );
}
