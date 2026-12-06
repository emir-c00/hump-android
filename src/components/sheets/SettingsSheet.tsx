import { useEffect, useRef, useState } from 'react';
import { ClipboardCopy, ClipboardPaste, Download, FlaskConical, RotateCcw, Upload } from 'lucide-react';
import type { AppState } from '../../types';
import type { DerivedView } from '../../lib/derive';
import { getState, replaceState, setState, showToast } from '../../store/store';
import { navigate } from '../../store/router';
import { createInitialState, ensurePlan, mergeLogs, photoIds } from '../../lib/state';
import { exportPhotoData, importPhotoData, isSamplePhoto, parsePhotoData, prunePhotos } from '../../lib/photos';
import { buildSampleState } from '../../lib/sample';
import { copyText, importCSV, parseBackupJSON, saveTextFile, stateToCSV, stateToJSON, parseMergeJSON, type MergeFile } from '../../lib/io';
import { clearStoredState, isStorageAvailable } from '../../lib/storage';
import { isNative } from '../../lib/native';
import { ConfirmSheet, Sheet } from '../ui/Sheet';
import { Button, InfoNote, SubHeading, Toggle } from '../ui/primitives';

type Confirm = null | 'sample' | 'reset' | 'restore' | 'merge';

/** Sağ üstteki ayarlar: örnek veri, JSON/CSV yedek, trend hassasiyeti, sıfırlama */
export function SettingsSheet({ open, onClose, state, view, today }: { open: boolean; onClose: () => void; state: AppState; view: DerivedView | null; today: string }) {
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pending, setPending] = useState<AppState | null>(null);
  const [pendingPhotos, setPendingPhotos] = useState<Record<string, string> | null>(null);
  const [pendingMerge, setPendingMerge] = useState<MergeFile | null>(null);
  const [includePhotos, setIncludePhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const realPhotos = [...photoIds(state)].filter((id) => !isSamplePhoto(id));
  const jsonInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const [alpha, setAlpha] = useState(state.settings.trendAlpha);
  useEffect(() => setAlpha(state.settings.trendAlpha), [state.settings.trendAlpha]);
  const hasProfile = !!state.profile;

  const readFile = (file: File, onText: (text: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => onText(String(reader.result ?? ''));
    reader.onerror = () => showToast('Dosya okunamadı', 'error');
    reader.readAsText(file);
  };

  const exportFile = async (kind: 'json' | 'csv') => {
    if (kind === 'csv' && !view) return;
    let text: string;
    if (kind === 'json') {
      text = stateToJSON(getState());
      if (includePhotos && realPhotos.length) {
        setBusy(true);
        try {
          const data = JSON.parse(text) as Record<string, unknown>;
          data.photoData = await exportPhotoData(realPhotos);
          text = JSON.stringify(data);
        } finally {
          setBusy(false);
        }
      }
    } else text = '\uFEFF' + stateToCSV(getState(), view!.result, view!.targetFor);
    const name = kind === 'json' ? `denge-yedek-${today}.json` : `denge-kayitlar-${today}.csv`;
    const outcome = await saveTextFile(name, text, kind === 'json' ? 'application/json' : 'text/csv');
    if (outcome === 'saved') showToast(kind === 'json' ? 'JSON yedeği kaydedildi' : 'CSV kaydedildi');
    else if (outcome === 'failed') showToast('Dosya kaydedilemedi; kopyalama seçeneğini kullan', 'error');
  };

  const copyExport = async () => {
    const ok = await copyText(stateToJSON(getState()));
    showToast(ok ? 'JSON panoya kopyalandı' : 'Kopyalanamadı', ok ? 'info' : 'error');
  };

  const askRestore = (text: string) => {
    try {
      const merge = parseMergeJSON(text);
      if (merge) {
        if (!getState().profile) throw new Error('Bu dosya yalnızca günlük kayıt içeriyor; önce kurulumu tamamla.');
        setPendingMerge(merge);
        setPasteOpen(false);
        setConfirm('merge');
        return;
      }
      setPending(parseBackupJSON(text));
      setPendingPhotos(parsePhotoData(text));
      setPasteOpen(false);
      setConfirm('restore');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Yedek okunamadı', 'error');
    }
  };

  const importText = (text: string) => {
    const t = text.trim();
    if (!t) return;
    if (t.startsWith('{')) return askRestore(t);
    try {
      const res = importCSV(getState(), t);
      replaceState(res.state);
      setPasteOpen(false);
      setPasteText('');
      showToast(`${res.imported} gün içe aktarıldı${res.skipped ? `, ${res.skipped} satır atlandı` : ''}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Metin okunamadı', 'error');
    }
  };

  const commitAlpha = () => setState((s) => ({ ...s, settings: { ...s.settings, trendAlpha: alpha } }));
  const fill = ((alpha - 0.05) / 0.2) * 100;

  return (
    <>
      <Sheet open={open && !confirm && !pasteOpen} onClose={onClose} title="Ayarlar">
        <div className="space-y-5">
          <div>
            <SubHeading>Örnek veri</SubHeading>
            <Button className="w-full" onClick={() => setConfirm('sample')}>
              <FlaskConical size={17} aria-hidden="true" /> Örnek 30 günlük veri yükle
            </Button>
            <p className="mt-1.5 text-[12.5px] text-ink-3">Algoritmayı, check-in’leri ve grafikleri gerçek bir ay gibi görmek için.</p>
          </div>

          <div>
            <SubHeading>Yedek</SubHeading>
            {!isStorageAvailable() && (
              <div className="mb-2">
                <InfoNote>Bu tarayıcı kalıcı depolamaya izin vermiyor; veriler yalnızca bu oturumda tutuluyor. Çıkmadan önce yedek al.</InfoNote>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => void exportFile('json')} disabled={!hasProfile}>
                <Download size={17} aria-hidden="true" /> JSON dışa aktar
              </Button>
              <Button onClick={() => jsonInput.current?.click()}>
                <Upload size={17} aria-hidden="true" /> JSON içe aktar
              </Button>
              <Button onClick={() => void exportFile('csv')} disabled={!view}>
                <Download size={17} aria-hidden="true" /> CSV dışa aktar
              </Button>
              <Button onClick={() => csvInput.current?.click()} disabled={!hasProfile}>
                <Upload size={17} aria-hidden="true" /> CSV içe aktar
              </Button>
            </div>
            {realPhotos.length > 0 && (
              <div className="mt-2">
                <Toggle
                  checked={includePhotos}
                  onChange={setIncludePhotos}
                  label={`Fotoğrafları JSON yedeğine ekle (${realPhotos.length})`}
                  description="Fotoğraflar yalnızca bu cihazda durur; başka cihaza taşımak için yedeğe ekle. Dosya büyür."
                />
              </div>
            )}
            {busy && <p className="mt-1.5 text-[12.5px] text-ink-2">Fotoğraflar yedeğe ekleniyor…</p>}
            <div className="mt-2 flex flex-wrap gap-1">
              <Button variant="ghost" size="sm" onClick={() => void copyExport()} disabled={!hasProfile}>
                <ClipboardCopy size={16} aria-hidden="true" /> JSON’u kopyala{realPhotos.length ? ' (fotoğrafsız)' : ''}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setPasteOpen(true)}>
                <ClipboardPaste size={16} aria-hidden="true" /> Metinden içe aktar
              </Button>
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-3">
              CSV sütunları: tarih, tarti_kg, etiketler, kalori_kcal, protein_g, karb_g, yag_g, durum, bel_cm, boyun_cm, kalca_cm.
            </p>
          </div>

          {hasProfile && (
            <div>
              <SubHeading aside={<span className="num text-[15px] font-semibold text-ink">{alpha.toFixed(2).replace('.', ',')}</span>}>
                Trend hassasiyeti (α)
              </SubHeading>
              <input
                type="range"
                className="range"
                min={0.05}
                max={0.25}
                step={0.01}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                onPointerUp={commitAlpha}
                onKeyUp={commitAlpha}
                onBlur={commitAlpha}
                aria-label="Trend kilo EWMA katsayısı"
                style={{
                  background: `linear-gradient(to right, var(--color-lavender) ${fill}%, var(--color-hover) ${fill}%) center / 100% 6px no-repeat`,
                  borderRadius: 999,
                }}
              />
              <p className="mt-1.5 text-[12.5px] text-ink-3">
                Trend = dünkü trend + α × (tartı − dünkü trend). Küçük α daha pürüzsüz ama daha geç tepki verir (gecikme ≈{' '}
                {Math.round((1 - alpha) / alpha)} gün). Varsayılan 0,10.
              </p>
            </div>
          )}

          {hasProfile && (
            <Button variant="danger" className="w-full" onClick={() => setConfirm('reset')}>
              <RotateCcw size={17} aria-hidden="true" /> Tüm verileri sil
            </Button>
          )}
          <p className="text-[12.5px] text-ink-3">
            Veriler yalnızca bu cihazda saklanır. Bu uygulama tıbbi tavsiye vermez.
            <span className="num mt-1 block">
              Denge {__APP_VERSION__}
              {isNative() ? ', Android uygulaması' : ''}
            </span>
          </p>
        </div>
        <input
          ref={jsonInput}
          type="file"
          accept={isNative() ? undefined : '.json,application/json'}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) readFile(file, askRestore);
          }}
        />
        <input
          ref={csvInput}
          type="file"
          accept={isNative() ? undefined : '.csv,text/csv'}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) readFile(file, importText);
          }}
        />
      </Sheet>

      <Sheet
        open={open && pasteOpen}
        onClose={() => setPasteOpen(false)}
        title="Metinden içe aktar"
        footer={
          <Button variant="primary" className="w-full" disabled={!pasteText.trim()} onClick={() => importText(pasteText)}>
            İçe aktar
          </Button>
        }
      >
        <p className="mb-2 text-[14px] text-ink-2">JSON yedeğini ya da CSV içeriğini yapıştır. JSON tüm verileri değiştirir; CSV aynı tarihteki kayıtları günceller.</p>
        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={8}
          spellCheck={false}
          aria-label="Yedek ya da CSV metni"
          className="w-full rounded-xl border border-line bg-raised p-3 font-mono text-[13px] text-ink focus:border-lavender/70 focus:outline-none"
          placeholder={'tarih,tarti_kg,kalori_kcal\n2026-11-30,82.4,2150'}
        />
      </Sheet>

      <ConfirmSheet
        open={confirm === 'sample'}
        title="Örnek veri yüklensin mi?"
        message="Mevcut kayıtların, profilin ve planın 30 günlük örnek veriyle değiştirilir. Önce JSON yedeği almak isteyebilirsin."
        confirmLabel="Örnek veriyi yükle"
        onConfirm={() => {
          replaceState(buildSampleState(today));
          showToast('Örnek 30 günlük veri yüklendi');
          onClose();
          navigate('strateji');
        }}
        onClose={() => setConfirm(null)}
      />
      <ConfirmSheet
        open={confirm === 'reset'}
        title="Tüm veriler silinsin mi?"
        message="Profil, kayıtlar, fotoğraflar, plan ve check-in geçmişi bu cihazdan kalıcı olarak silinir. Bu işlem geri alınamaz."
        confirmLabel="Hepsini sil"
        danger
        onConfirm={() => {
          clearStoredState();
          void prunePhotos(new Set());
          replaceState(createInitialState());
          onClose();
          window.location.hash = 'kurulum';
        }}
        onClose={() => setConfirm(null)}
      />
      <ConfirmSheet
        open={confirm === 'merge' && !!pendingMerge}
        title="Kayıtlar eklensin mi?"
        message={
          pendingMerge
            ? `${pendingMerge.source ? `${pendingMerge.source} dosyası: ` : ''}${pendingMerge.summary.days} gün, ${pendingMerge.summary.nutritionDays} gün makro, ${pendingMerge.summary.weighIns} tartı. Bu günlerdeki makro ve tartı kayıtların bunlarla güncellenir; diğer günler, fotoğraflar, plan ve ayarlar değişmez.`
            : ''
        }
        confirmLabel="Kayıtları ekle"
        onConfirm={() => {
          const m = pendingMerge;
          if (m) {
            setState((s) => mergeLogs(s, m.logs));
            showToast(`${m.summary.days} günlük kayıt eklendi`);
            onClose();
          }
          setPendingMerge(null);
        }}
        onClose={() => {
          setConfirm(null);
          setPendingMerge(null);
        }}
      />
      <ConfirmSheet
        open={confirm === 'restore' && !!pending}
        title="Yedek geri yüklensin mi?"
        message={
          pending
            ? `Yedekte ${Object.keys(pending.logs).length} günlük kayıt${pendingPhotos && Object.keys(pendingPhotos).length ? ` ve ${Object.keys(pendingPhotos).length} fotoğraf` : ''} var. Mevcut veriler bu yedekle değiştirilecek.`
            : ''
        }
        confirmLabel="Geri yükle"
        onConfirm={() => {
          if (pending) {
            const next = ensurePlan(pending, today);
            const photos = pendingPhotos;
            void (async () => {
              const n = photos ? await importPhotoData(photos) : 0;
              replaceState(next);
              showToast(n ? `Yedek ve ${n} fotoğraf geri yüklendi` : 'Yedek geri yüklendi');
            })();
            onClose();
          }
          setPending(null);
          setPendingPhotos(null);
        }}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
