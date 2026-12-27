'use client';
/**
 * 01 — Fotoğrafını Çek, Aynısını Bul:
 * - Ana arama çubuğu ve Yapay Zekâ Araç Bulucu'dan açılan erişilebilir kamera/dosya arama aracı
 * - İlan taslağı oluşturmaz, geçici görseli sunucuda depolamaz
 * - Göndermeden önce istemcide EXIF siler ve isteğe bağlı plaka/yüz maskeleme sunar
 * - Yapay zekâ önerilerini düzenlenebilir alanlarla gösterir ("Bilmiyorum" seçeneğiyle)
 * - Önce birebir eşleşen, sonra farkları açıkça yazılan benzer yayındaki ilanları listeler
 * - Gemini kapalıysa aynı aramayı elle tamamlamaya izin verir; kayıtlı arama / araç alarmı bağlanır
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { PhotoSearchResponse } from '@/client/types';
import { COLORS, getAttr } from '@/domain/attributes';
import { CATEGORIES } from '@/domain/categories';
import { catalogFor } from '@/domain/catalog/index';
import { formatPrice, nf } from '@/domain/text';
import { Card } from './card';
import { renderMaskedCanvas } from './photo-guide';
import { requestBrowserNotificationPermission, subscribeBrowserPush } from './assistant';
import { Icon, Note, Num, Pick, Sheet } from './ui';

type Box = { x: number; y: number; w: number; h: number };

export function PhotoSearchModal({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pvCanvasRef = useRef<HTMLCanvasElement>(null);

  const [hasImage, setHasImage] = useState(false);
  const [masks, setMasks] = useState<Box[]>([]);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragBox, setDragBox] = useState<Box | null>(null);

  const [budgetMax, setBudgetMax] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<PhotoSearchResponse | null>(null);

  // Düzenlenebilir kriterler ("Bilmiyorum" = '')
  const [category, setCategory] = useState('otomobil');
  const [brand, setBrand] = useState('');
  const [series, setSeries] = useState('');
  const [body, setBody] = useState('');
  const [color, setColor] = useState('');
  const [yearMin, setYearMin] = useState<number | null>(null);
  const [yearMax, setYearMax] = useState<number | null>(null);
  const [watchDone, setWatchDone] = useState<string | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);

  const catalog = useMemo(() => (category ? catalogFor(category) : []), [category]);
  const brandObj = useMemo(() => catalog.find((b) => b.slug === brand), [catalog, brand]);
  const seriesList = brandObj?.children ?? [];

  useEffect(() => {
    const src = srcCanvasRef.current;
    const pv = pvCanvasRef.current;
    if (!src || !pv || !hasImage) return;
    const out = renderMaskedCanvas(src, masks);
    pv.width = out.width;
    pv.height = out.height;
    const ctx = pv.getContext('2d')!;
    ctx.drawImage(out, 0, 0);
    if (dragBox) {
      ctx.strokeStyle = '#ff3b30';
      ctx.lineWidth = Math.max(3, Math.round(pv.width / 260));
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(dragBox.x * pv.width, dragBox.y * pv.height, dragBox.w * pv.width, dragBox.h * pv.height);
    }
  }, [hasImage, masks, dragBox]);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    setRes(null);
    setWatchDone(null);
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      srcCanvasRef.current = c;
      setMasks([]);
      setHasImage(true);
    } catch {
      setErr('Fotoğraf açılamadı. JPEG, PNG veya WebP bir görsel seç.');
    }
  };

  const runPhotoSearch = async () => {
    const src = srcCanvasRef.current;
    if (!src || busy) return;
    setBusy(true);
    setErr('');
    try {
      const masked = renderMaskedCanvas(src, masks);
      const blob = await new Promise<Blob | null>((r) => masked.toBlob(r, 'image/jpeg', 0.84));
      if (!blob) throw new Error('Fotoğraf hazırlanamadı.');
      const data = await api.photoSearch(blob, budgetMax);
      setRes(data);
      if (data.detected) {
        setCategory(data.detected.category || 'otomobil');
        setBrand(data.detected.brand || '');
        setSeries(data.detected.series || '');
        setBody(data.detected.body || '');
        setColor(data.detected.color || '');
        setYearMin(data.detected.yearMin);
        setYearMax(data.detected.yearMax);
      }
    } catch (e) {
      setErr((e as Error).message || 'Fotoğrafla arama şu an tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const runManualMatch = async () => {
    if (busy) return;
    setBusy(true);
    setErr('');
    setWatchDone(null);
    try {
      const matched = await api.photoMatch({
        category: category || null,
        brand: brand || null,
        brandName: brandObj?.name ?? null,
        series: series || null,
        seriesName: seriesList.find((x) => x.slug === series)?.name ?? null,
        body: body || null,
        color: color || null,
        yearMin,
        yearMax,
        budgetMax,
      });
      setRes((cur) => ({
        status: cur?.status ?? 'manuel',
        lowConfidence: cur?.lowConfidence ?? false,
        irrelevant: false,
        message: 'Seçtiğin kriterlere göre yayındaki güncel ilanlar listelendi.',
        detected: cur?.detected ?? null,
        candidates: cur?.candidates ?? [],
        ...matched,
      }));
    } catch (e) {
      setErr((e as Error).message || 'Arama yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const createWatch = async () => {
    if (!res?.watchDraft || watchBusy) return;
    setWatchBusy(true);
    try {
      const perm = await requestBrowserNotificationPermission();
      const created = await api.createAiWatch({
        ...res.watchDraft,
        notifyApp: true,
        notifyPush: true,
        notifyWhatsapp: false,
      });
      const st = await subscribeBrowserPush(created.id, perm);
      setWatchDone(`Takip #${created.id} kaydedildi (${created.summary}).${st === 'granted' ? ' Anlık bildirim açık.' : ''}`);
    } catch (e) {
      s.toast((e as Error).message || 'Bildirim kaydedilemedi.');
    } finally {
      setWatchBusy(false);
    }
  };

  const ptOf = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height))),
    };
  };

  return (
    <Sheet
      wide
      title="Fotoğrafını Çek, Aynısını Bul"
      onClose={onClose}
      footer={
        res?.searchHref ? (
          <Link className="btn sea block" href={res.searchHref} onClick={onClose}>
            Tüm Sonuçları İlanlarda Gör <Icon n="right" />
          </Link>
        ) : undefined
      }
    >
      <div className="stack" style={{ gap: 16 }}>
        <p className="small soft">
          Yolda gördüğün bir aracın fotoğrafını çek veya galeriden seç. İlan taslağı açılmaz, fotoğrafın depolanmaz. Göndermeden önce istersen plaka veya yüzün üzerine sürükleyerek kapatabilirsin.
        </p>

        <div className="row" style={{ gap: 8 }}>
          <label className="btn main" style={{ cursor: 'pointer' }}>
            <input
              type="file"
              className="sr"
              accept="image/*"
              capture="environment"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void loadFile(f); }}
            />
            <Icon n="camera" /> Fotoğraf Çek / Seç
          </label>
          <label className="btn line" style={{ cursor: 'pointer' }}>
            <input
              type="file"
              className="sr"
              accept="image/*"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void loadFile(f); }}
            />
            Galeriden / Bilgisayardan Seç
          </label>
        </div>

        {err ? <Note kind="bad" icon="warn">{err}</Note> : null}

        {hasImage ? (
          <div className="stack-s">
            <p className="small b">İsteğe bağlı: plaka veya yüzü gizlemek için görsel üzerinde sürükle, sonra ara:</p>
            <div className="guide-mask-wrap">
              <canvas
                ref={pvCanvasRef}
                className="guide-preview-canvas"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const pt = ptOf(e);
                  setDragStart(pt);
                  setDragBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
                }}
                onPointerMove={(e) => {
                  if (!dragStart) return;
                  const pt = ptOf(e);
                  setDragBox({
                    x: Math.min(dragStart.x, pt.x),
                    y: Math.min(dragStart.y, pt.y),
                    w: Math.abs(pt.x - dragStart.x),
                    h: Math.abs(pt.y - dragStart.y),
                  });
                }}
                onPointerUp={() => {
                  if (dragBox && dragBox.w > 0.02 && dragBox.h > 0.02) setMasks((cur) => [...cur, dragBox]);
                  setDragStart(null);
                  setDragBox(null);
                }}
              />
            </div>
            <div className="row between" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                {masks.length ? <button type="button" className="btn s line" onClick={() => setMasks([])}>Maskeleri Temizle ({masks.length})</button> : null}
              </div>
              <button type="button" className="btn main" disabled={busy} onClick={() => void runPhotoSearch()}>
                <Icon n="spark" /> {busy ? 'Araç Tanınıyor…' : 'Fotoğraftan Aynısını Bul'}
              </button>
            </div>
          </div>
        ) : null}

        {res ? (
          <div className="stack" style={{ gap: 14 }}>
            <Note kind={res.irrelevant || res.lowConfidence ? 'warn' : 'ok'} icon={res.irrelevant ? 'warn' : 'spark'}>
              {res.message}
              {res.detected?.era ? <> · Tahmini dönem: <b>{res.detected.era}</b></> : null}
            </Note>

            {res.candidates.length > 1 ? (
              <div className="stack-s">
                <p className="small b">Olası diğer eşleşmeler:</p>
                <div className="brands">
                  {res.candidates.map((c, idx) => (
                    <button
                      key={`${c.brandName}-${c.seriesName}-${idx}`}
                      type="button"
                      className="chip"
                      onClick={() => {
                        if (c.category) setCategory(c.category);
                        setBrand(c.brand || '');
                        setSeries(c.series || '');
                        setBody(c.body || '');
                        setColor(c.color || '');
                      }}
                    >
                      {c.brandName} {c.seriesName || ''}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="box stack-s">
          <p className="b small">Alanları Düzenle veya Elle Ara (emin olmadığın alanı “Bilmiyorum” bırak)</p>
          <div className="two">
            <Pick label="Kategori" value={category} empty="Bilmiyorum" options={CATEGORIES.map((c) => [c.slug, c.name] as const)} onChange={(v) => { setCategory(v); setBrand(''); setSeries(''); }} />
            <Pick label="Marka" value={brand} empty="Bilmiyorum" options={catalog.map((b) => [b.slug, b.name] as const)} onChange={(v) => { setBrand(v); setSeries(''); }} />
            <Pick label="Seri / Model" value={series} empty="Bilmiyorum" options={seriesList.map((x) => [x.slug, x.name] as const)} onChange={setSeries} />
            <Pick label="Kasa Tipi" value={body} empty="Bilmiyorum" options={getAttr('kasa')?.options ?? []} onChange={setBody} />
            <Pick label="Renk" value={color} empty="Bilmiyorum" options={COLORS.map(([slug, lbl]) => [slug, lbl] as const)} onChange={setColor} />
            <Num label="En fazla bütçe" unit="TL" value={budgetMax} onChange={setBudgetMax} placeholder="Örn. 1.250.000" />
            <Num label="En düşük yıl" plain value={yearMin} onChange={setYearMin} placeholder="Örn. 2018" />
            <Num label="En yüksek yıl" plain value={yearMax} onChange={setYearMax} placeholder="Örn. 2024" />
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sea s" disabled={busy} onClick={() => void runManualMatch()}>
              <Icon n="search" /> {busy ? 'Aranıyor…' : 'Bu Kriterlerle İlanları Güncelle'}
            </button>
            {res?.watchDraft && !watchDone ? (
              <button type="button" className="btn line s" disabled={watchBusy} onClick={() => void createWatch()}>
                <Icon n="bell" /> {watchBusy ? 'Kaydediliyor…' : 'Yeni İlan Düşünce Haber Ver'}
              </button>
            ) : null}
          </div>
          {watchDone ? <Note kind="ok" icon="check">{watchDone}</Note> : null}
        </div>

        {res ? (
          <div className="stack" style={{ gap: 16 }}>
            <section className="stack-s">
              <h3>Birebir Eşleşen Yayındaki İlanlar ({nf.format(res.exactMatches.length)})</h3>
              {res.exactMatches.length ? (
                <div className="gallery">
                  {res.exactMatches.map((l) => <Card key={l.id} l={l} />)}
                </div>
              ) : (
                <p className="small soft">Şu anda birebir eşleşen yayında ilan bulunamadı. İstersen bütçeni veya kriterleri genişlet ya da yeni ilan düşünce haber ver alarmı kur.</p>
              )}
            </section>

            {res.similarMatches.length ? (
              <section className="stack-s">
                <h3>Benzer Yayındaki İlanlar (Farkları Belirtilmiştir)</h3>
                <div className="stack-s">
                  {res.similarMatches.map(({ listing: l, differences }) => (
                    <div key={l.id} className="box stack-s" style={{ padding: 12 }}>
                      <div className="row between" style={{ gap: 10 }}>
                        <div>
                          <Link href={`/ilan/${l.id}`} className="b link" onClick={onClose}>{l.title}</Link>
                          <p className="small soft num">{l.year} · {l.brandName} {l.seriesName} · {formatPrice(l.price)}</p>
                        </div>
                        <Link href={`/ilan/${l.id}`} className="btn s line" onClick={onClose}>İncele</Link>
                      </div>
                      {differences.length ? (
                        <div className="brands">
                          {differences.map((d) => <span key={d} className="tag warn">{d}</span>)}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
