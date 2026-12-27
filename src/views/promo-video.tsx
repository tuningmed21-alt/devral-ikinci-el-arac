'use client';
/**
 * 12 — Fotoğraflardan Otomatik Tanıtım Videosu:
 * - İlanın onaylı (maskeli) fotoğraflarını seçip sıralar
 * - 15s veya 30s, dikey 9:16 veya kare 1:1 gerçek oynatılabilir video üretir
 * - Kamera/ekran kaydı gerektirmez: tarayıcıda <canvas> + captureStream + MediaRecorder kullanır
 * - Güvenli alanda Türkçe araç adı, yıl, km, fiyat, şehir, binelim.com logosu ve GERÇEK taranabilir QR kod (src/domain/qr.ts)
 * - Kişisel bilgi, plaka veya telefon eklemez; eksik alanları atlar
 * - İlerleme, iptal, yeniden deneme, önizleme, indirme ve cihaz destekliyorsa Web Share API sunar
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { ListingVideoConfig } from '@/client/types';
import { getCategory } from '@/domain/categories';
import { provinceName } from '@/domain/geo';
import { generateQrMatrix } from '@/domain/qr';
import { formatPrice, nf } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { Icon, Loading, Note, Sheet, useLoad } from './ui';

function pickSupportedMime(): { mime: string; ext: 'mp4' | 'webm' } | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;
  const candidates: { mime: string; ext: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    } catch { /* devam */ }
  }
  return null;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Fotoğraf video çizimi için yüklenemedi.'));
    img.src = url;
  });
}

function drawQrOnCanvas(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, boxSize: number) {
  const qr = generateQrMatrix(text);
  const pad = 10;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, boxSize, boxSize);
  const cell = (boxSize - pad * 2) / qr.size;
  ctx.fillStyle = '#071324';
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r]![c]) {
        ctx.fillRect(x + pad + c * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

export function PromoVideoSheet({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const s = useStore();
  const f = useLoad<ListingVideoConfig>(() => api.listingVideoConfig(listing.id), [listing.id]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [init, setInit] = useState(false);
  const [durationSec, setDurationSec] = useState<15 | 30>(15);
  const [aspect, setAspect] = useState<'9:16' | '1:1'>('9:16');
  const [progress, setProgress] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [fileExt, setFileExt] = useState<'mp4' | 'webm'>('webm');
  const [err, setErr] = useState('');

  const cancelRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!f.data || init) return;
    setSelectedIds(f.data.photos.slice(0, 6).map((x) => x.id));
    setInit(true);
  }, [f.data, init]);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* sessiz */ }
      }
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const supported = useMemo(() => pickSupportedMime(), []);

  const orderedPhotos = useMemo(() => {
    const byId = new Map((f.data?.photos ?? []).map((p) => [p.id, p]));
    return selectedIds.map((id) => byId.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [f.data, selectedIds]);

  const movePhoto = (idx: number, dir: -1 | 1) => {
    const next = [...selectedIds];
    const [x] = next.splice(idx, 1);
    next.splice(idx + dir, 0, x!);
    setSelectedIds(next);
  };

  const cancelGeneration = () => {
    cancelRef.current = true;
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop(); } catch { /* sessiz */ }
    }
    setGenerating(false);
    setProgress(0);
  };

  const generate = async () => {
    if (!f.data || !orderedPhotos.length || !supported || generating) return;
    setErr('');
    setGenerating(true);
    setProgress(2);
    cancelRef.current = false;
    if (videoUrl) { URL.revokeObjectURL(videoUrl); setVideoUrl(null); setVideoBlob(null); }

    try {
      const imgs = await Promise.all(orderedPhotos.map((p) => loadImage(p.url)));
      if (cancelRef.current) return;

      const W = 720;
      const H = aspect === '9:16' ? 1280 : 720;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(30);
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream, { mimeType: supported.mime, videoBitsPerSecond: 2_600_000 });
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };

      const donePromise = new Promise<Blob>((resolve, reject) => {
        rec.onerror = () => reject(new Error('Video kodlayıcı hatası oluştu.'));
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: supported.mime }));
        };
      });

      const titleLine = `${listing.year ? `${listing.year} ` : ''}${listing.brandName} ${listing.seriesName}`.trim();
      const factParts = [
        listing.usage !== null ? `${nf.format(listing.usage)} ${getCategory(listing.category)?.usage ?? 'km'}` : '',
        listing.city ? `${listing.district ? `${listing.district}, ` : ''}${provinceName(listing.city)}` : '',
      ].filter(Boolean).join(' · ');
      const priceLine = listing.price > 0 ? formatPrice(listing.price) : '';
      const qrTarget = `${typeof window !== 'undefined' ? window.location.origin : ''}/ilan/${listing.id}`;

      const totalMs = durationSec * 1000;
      const perPhotoMs = totalMs / imgs.length;
      const startAt = performance.now();

      const drawFrame = (elapsedMs: number) => {
        const idx = Math.min(imgs.length - 1, Math.floor(elapsedMs / perPhotoMs));
        const localT = Math.min(1, (elapsedMs - idx * perPhotoMs) / perPhotoMs);
        const img = imgs[idx]!;

        ctx.fillStyle = '#071324';
        ctx.fillRect(0, 0, W, H);

        // Ken Burns hafif yakınlaştırma (cover kırpım)
        const scale = 1 + localT * 0.08;
        const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
        const boxRatio = W / H;
        let dw = W;
        let dh = H;
        if (imgRatio > boxRatio) {
          dh = H * scale;
          dw = dh * imgRatio;
        } else {
          dw = W * scale;
          dh = dw / imgRatio;
        }
        ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);

        // Üst & alt güvenli alan karartma şeritleri (mobil UI kırpmasından uzak)
        const topGrad = ctx.createLinearGradient(0, 0, 0, 210);
        topGrad.addColorStop(0, 'rgba(6, 17, 30, 0.85)');
        topGrad.addColorStop(1, 'rgba(6, 17, 30, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, W, 210);

        const botH = aspect === '9:16' ? 390 : 250;
        const botGrad = ctx.createLinearGradient(0, H - botH, 0, H);
        botGrad.addColorStop(0, 'rgba(6, 17, 30, 0)');
        botGrad.addColorStop(0.35, 'rgba(6, 17, 30, 0.82)');
        botGrad.addColorStop(1, 'rgba(6, 17, 30, 0.96)');
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, H - botH, W, botH);

        // Üst güvenli marka rozeti
        const safeTop = aspect === '9:16' ? 88 : 34;
        ctx.fillStyle = '#171a1f';
        ctx.fillRect(42, safeTop, 228, 42);
        ctx.strokeStyle = '#c6f41d';
        ctx.lineWidth = 2;
        ctx.strokeRect(42, safeTop, 228, 42);
        ctx.fillStyle = '#c6f41d';
        ctx.font = 'bold 24px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText('NeyeBinsem.com', 56, safeTop + 29);

        // Alt güvenli alan metin + QR
        const safeBottom = aspect === '9:16' ? 110 : 34;
        const qrSize = aspect === '9:16' ? 156 : 126;
        const qrX = W - 42 - qrSize;
        const qrY = H - safeBottom - qrSize;
        drawQrOnCanvas(ctx, qrTarget, qrX, qrY, qrSize);

        const textMaxW = qrX - 60;
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(titleLine.slice(0, 28), 42, qrY + 42, textMaxW);

        if (priceLine) {
          ctx.fillStyle = '#ff616a';
          ctx.font = '800 38px system-ui, -apple-system, Segoe UI, sans-serif';
          ctx.fillText(priceLine, 42, qrY + 92, textMaxW);
        }
        if (factParts) {
          ctx.fillStyle = 'rgba(235, 242, 252, 0.92)';
          ctx.font = '600 22px system-ui, -apple-system, Segoe UI, sans-serif';
          ctx.fillText(factParts.slice(0, 42), 42, qrY + 132, textMaxW);
        }
        ctx.fillStyle = 'rgba(235, 242, 252, 0.78)';
        ctx.font = '500 15px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText('İlanı açmak için QR okut', qrX, qrY + qrSize + 20, qrSize);
      };

      drawFrame(0);
      rec.start(250);

      await new Promise<void>((resolve) => {
        timerRef.current = window.setInterval(() => {
          if (cancelRef.current) {
            if (timerRef.current) clearInterval(timerRef.current);
            timerRef.current = null;
            resolve();
            return;
          }
          const elapsed = performance.now() - startAt;
          drawFrame(elapsed);
          setProgress(Math.min(99, Math.round((elapsed / totalMs) * 100)));
          if (elapsed >= totalMs) {
            if (timerRef.current) clearInterval(timerRef.current);
            timerRef.current = null;
            resolve();
          }
        }, 33);
      });

      if (cancelRef.current) {
        if (rec.state !== 'inactive') rec.stop();
        return;
      }

      rec.stop();
      const blob = await donePromise;
      if (cancelRef.current) return;

      const url = URL.createObjectURL(blob);
      setVideoBlob(blob);
      setVideoUrl(url);
      setFileExt(supported.ext);
      setProgress(100);
      await api.recordVideoJob(listing.id, { photoIds: orderedPhotos.map((x) => x.id), durationSec, aspect, status: 'hazir' }).catch(() => {});
      await f.reload(true);
      s.toast('Tanıtım videosu hazır! Önizleyip indirebilirsin.');
    } catch (e) {
      if (!cancelRef.current) setErr((e as Error).message || 'Video üretilemedi, tekrar dene.');
    } finally {
      setGenerating(false);
    }
  };

  const downloadFile = () => {
    if (!videoUrl) return;
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `neyebinsem-ilan-${listing.id}-${aspect.replace(':', 'x')}-${durationSec}sn.${fileExt}`;
    a.click();
  };

  const shareFile = async () => {
    if (!videoBlob || typeof navigator === 'undefined' || !navigator.share) return;
    const file = new File([videoBlob], `neyebinsem-ilan-${listing.id}.${fileExt}`, { type: videoBlob.type });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: listing.title, files: [file] });
      } else {
        await navigator.share({ title: listing.title, url: `${window.location.origin}/ilan/${listing.id}` });
      }
    } catch { /* vazgeçti */ }
  };

  return (
    <Sheet wide title={`Tanıtım Videosu Hazırla — #${listing.id}`} onClose={() => { cancelGeneration(); onClose(); }}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 16 }}>
            <Note icon="shield">
              Onaylı (maskeli) ilan fotoğraflarından doğrudan cihazında gerçek video dosyası üretilir; plaka, telefon ve kişisel veri eklenmez. Video üzerindeki QR kod herkese açık <b className="num">/ilan/{listing.id}</b> adresini açar.
              {!f.data.ttsConfigured ? ' (Sesli anlatım servisi yapılandırılmadığı için sessiz tanıtım videosu üretilir.)' : ''}
            </Note>

            {!supported ? (
              <Note kind="bad" icon="warn">Bu tarayıcı yerel video kodlamasını (MediaRecorder) desteklemiyor. Güncel Chrome, Edge veya Safari kullanabilirsin.</Note>
            ) : null}

            <section className="stack-s">
              <p className="small b">1. Videoya Girecek Fotoğrafları Seç ve Sırala ({selectedIds.length} seçili)</p>
              <div className="ups">
                {f.data.photos.map((ph) => {
                  const selIdx = selectedIds.indexOf(ph.id);
                  return (
                    <figure key={ph.id} style={{ outline: selIdx >= 0 ? '2.5px solid var(--cone)' : '1px solid var(--line)', opacity: selIdx >= 0 ? 1 : 0.55 }}>
                      <img src={ph.thumb} alt="" onClick={() => setSelectedIds((cur) => (cur.includes(ph.id) ? cur.filter((x) => x !== ph.id) : [...cur, ph.id]))} style={{ cursor: 'pointer' }} />
                      {selIdx >= 0 ? <span className="tag solid" style={{ position: 'absolute', top: 6, left: 6 }}>#{selIdx + 1}</span> : null}
                      {selIdx >= 0 ? (
                        <div className="mv">
                          {selIdx > 0 ? <button type="button" aria-label="Öne al" onClick={() => movePhoto(selIdx, -1)}><Icon n="left" /></button> : null}
                          {selIdx < selectedIds.length - 1 ? <button type="button" aria-label="Geriye al" onClick={() => movePhoto(selIdx, 1)}><Icon n="right" /></button> : null}
                        </div>
                      ) : null}
                    </figure>
                  );
                })}
              </div>
            </section>

            <div className="row" style={{ gap: 10 }}>
              <button type="button" className={`chip${durationSec === 15 ? ' on' : ''}`} disabled={generating} onClick={() => setDurationSec(15)}>15 Saniye</button>
              <button type="button" className={`chip${durationSec === 30 ? ' on' : ''}`} disabled={generating} onClick={() => setDurationSec(30)}>30 Saniye</button>
              <button type="button" className={`chip${aspect === '9:16' ? ' on' : ''}`} disabled={generating} onClick={() => setAspect('9:16')}>Dikey 9:16</button>
              <button type="button" className={`chip${aspect === '1:1' ? ' on' : ''}`} disabled={generating} onClick={() => setAspect('1:1')}>Kare 1:1</button>
            </div>

            {err ? <Note kind="bad" icon="warn">{err}</Note> : null}

            <div className="row" style={{ gap: 10 }}>
              {!generating ? (
                <button type="button" className="btn main" disabled={!supported || !orderedPhotos.length} onClick={() => void generate()}>
                  <Icon n="spark" /> {videoUrl ? 'Yeniden Üret' : 'Tanıtım Videosunu Oluştur'}
                </button>
              ) : (
                <>
                  <span className="b num">Video hazırlanıyor… %{progress}</span>
                  <button type="button" className="btn s bad" onClick={cancelGeneration}>İptal Et</button>
                </>
              )}
            </div>

            {videoUrl ? (
              <div className="box stack-s">
                <h3>Video Önizleme ({durationSec} sn · {aspect} · .{fileExt})</h3>
                <video src={videoUrl} controls playsInline style={{ width: '100%', maxHeight: 460, borderRadius: 12, background: '#071324' }} />
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn main" onClick={downloadFile}><Icon n="check" /> Videoyu İndir (.{fileExt})</button>
                  {typeof navigator !== 'undefined' && 'share' in navigator ? (
                    <button type="button" className="btn sea" onClick={() => void shareFile()}><Icon n="share" /> Paylaş</button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}
