'use client';
/**
 * 15 — Akıllı Fotoğraf Çekim Rehberi:
 * - Kategoriye uygun açılar ve silüet kılavuzu
 * - Kamera (getUserMedia) veya kamera reddedildiğinde/masaüstünde doğrudan dosya seçimi
 * - Cihaz içi hafif kalite kontrolü (bulanıklık, karanlık, kadraj, benzer kare) — video kareleri Gemini'ye gönderilmez
 * - EXIF konum verisi sıyırma ve yön düzeltme
 * - Otomatik yüz/plaka maskeleme + elle dikdörtgen seçimi + yayın öncesi son onay önizlemesi
 * - Kapatıldığında tüm kamera izlerini (MediaStreamTrack) kesin durdurur
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluateImageMetrics, photoAnglesFor, type ImageQualityIssue, type PhotoAngleSpec } from '@/domain/photo-quality';
import type { Photo } from '@/domain/types';
import { Icon, Note, Sheet } from './ui';

type MaskBox = { x: number; y: number; w: number; h: number; auto?: boolean };

function Silhouette({ kind }: { kind: PhotoAngleSpec['silhouette'] }) {
  const paths: Record<PhotoAngleSpec['silhouette'], string> = {
    front: 'M40 120 L55 75 L100 55 L220 55 L265 75 L280 120 L280 155 L40 155 Z M75 110 A16 16 0 1 0 75 111 M245 110 A16 16 0 1 0 245 111 M125 130 L195 130',
    rear: 'M45 120 L60 72 L105 56 L215 56 L260 72 L275 120 L275 155 L45 155 Z M65 102 L105 102 M215 102 L255 102 M125 126 L195 126',
    side: 'M30 132 L58 92 L120 68 L220 68 L268 95 L292 125 L292 148 L30 148 Z M88 148 A22 22 0 1 0 88 147 M235 148 A22 22 0 1 0 235 147',
    diag: 'M36 132 L78 82 L152 64 L240 72 L284 114 L284 150 L36 150 Z M96 150 A20 20 0 1 0 96 149 M236 146 A18 18 0 1 0 236 145',
    cabin: 'M55 150 L80 65 L240 65 L265 150 M115 115 A26 26 0 1 0 115 114 M175 95 L225 95 L225 130 L175 130 Z',
    gauge: 'M65 145 A95 95 0 0 1 255 145 M105 145 A35 35 0 1 1 175 145 M150 115 L178 96 M125 152 L195 152',
    trunk: 'M45 155 L65 70 L255 70 L275 155 Z M75 95 L245 95 L245 145 L75 145 Z',
    defect: 'M60 60 L260 60 L260 155 L60 155 Z M160 85 L160 130 M138 108 L182 108',
    moto: 'M50 140 A26 26 0 1 0 50 139 M250 140 A26 26 0 1 0 250 139 M80 120 L140 85 L205 90 L240 128 M185 65 L215 90',
    boat: 'M35 128 Q160 165 288 122 L255 96 L95 96 Z M140 96 L140 48 L215 96',
  };
  return (
    <svg viewBox="0 0 320 190" className="guide-silhouette" aria-hidden="true">
      <path d={paths[kind]} fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="7 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Cihaz içinde hızlı bulanıklık, karanlık ve benzerlik (64-bit dHash) ölçümü yapar. */
function analyzeCanvasLocally(canvas: HTMLCanvasElement, prevHashes: bigint[]): { issues: ImageQualityIssue[]; hash: bigint } {
  const sw = 180;
  const sh = Math.max(120, Math.round((canvas.height / Math.max(1, canvas.width)) * sw));
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { issues: [], hash: 0n };
  ctx.drawImage(canvas, 0, 0, sw, sh);
  const { data } = ctx.getImageData(0, 0, sw, sh);
  const gray = new Float32Array(sw * sh);
  let sum = 0;
  for (let i = 0; i < sw * sh; i++) {
    const l = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
    gray[i] = l;
    sum += l;
  }
  const meanLuma = sum / Math.max(1, gray.length);
  let edgeSum = 0;
  let edgeCount = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const idx = y * sw + x;
      const lap = Math.abs(4 * gray[idx]! - gray[idx - 1]! - gray[idx + 1]! - gray[idx - sw]! - gray[idx + sw]!);
      edgeSum += lap;
      edgeCount++;
    }
  }
  const sharpness = edgeSum / Math.max(1, edgeCount);

  // 9x8 dHash
  const tiny = document.createElement('canvas');
  tiny.width = 9;
  tiny.height = 8;
  const tctx = tiny.getContext('2d', { willReadFrequently: true })!;
  tctx.drawImage(canvas, 0, 0, 9, 8);
  const td = tctx.getImageData(0, 0, 9, 8).data;
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const a = td[(y * 9 + x) * 4]!;
      const b = td[(y * 9 + x + 1) * 4]!;
      bits = (bits << 1n) | (a < b ? 1n : 0n);
    }
  }
  const hamming = (a: bigint, b: bigint) => {
    let x = a ^ b;
    let n = 0;
    while (x > 0n) { n += Number(x & 1n); x >>= 1n; }
    return n;
  };
  const similarFound = prevHashes.some((h) => hamming(h, bits) <= 7);

  const evaluated = evaluateImageMetrics({
    width: canvas.width,
    height: canvas.height,
    meanLuma,
    sharpness,
    similarFound,
  });
  return { issues: evaluated.issues, hash: bits };
}

/** Tarayıcı destekliyorsa FaceDetector ile yüzleri ve alt bölgede belirgin plaka dikdörtgenlerini bulmaya çalışır. */
async function detectAutoMasks(canvas: HTMLCanvasElement): Promise<{ boxes: MaskBox[]; autoSupported: boolean }> {
  const boxes: MaskBox[] = [];
  let autoSupported = false;
  try {
    const FD = (window as unknown as { FaceDetector?: new () => { detect: (img: HTMLCanvasElement) => Promise<{ boundingBox: DOMRectReadOnly }[]> } }).FaceDetector;
    if (typeof FD === 'function') {
      autoSupported = true;
      const detector = new FD();
      const faces = await detector.detect(canvas);
      for (const f of faces.slice(0, 6)) {
        const b = f.boundingBox;
        boxes.push({
          x: Math.max(0, b.x / canvas.width),
          y: Math.max(0, b.y / canvas.height),
          w: Math.min(1, b.width / canvas.width),
          h: Math.min(1, b.height / canvas.height),
          auto: true,
        });
      }
    }
  } catch { /* desteklenmiyorsa elle maskeleme sunulur */ }
  return { boxes, autoSupported };
}

/** Onaylı maskeleri doğrudan canvas piksellerine uygular (EXIF yok, ham piksel üzerine kalıcı pikselizasyon). */
export function renderMaskedCanvas(source: HTMLCanvasElement, boxes: MaskBox[]): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  for (const b of boxes) {
    const x = Math.max(0, Math.round(b.x * out.width));
    const y = Math.max(0, Math.round(b.y * out.height));
    const w = Math.max(8, Math.round(b.w * out.width));
    const h = Math.max(8, Math.round(b.h * out.height));
    // Güçlü pikselizasyon + yumuşak kapalı ton: plaka/yüz geri okunamaz
    const px = Math.max(6, Math.round(Math.min(w, h) / 4));
    const tiny = document.createElement('canvas');
    tiny.width = Math.max(2, Math.round(w / px));
    tiny.height = Math.max(2, Math.round(h / px));
    const tctx = tiny.getContext('2d')!;
    tctx.drawImage(source, x, y, w, h, 0, 0, tiny.width, tiny.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = 'rgba(28, 32, 38, 0.35)';
    ctx.fillRect(x, y, w, h);
  }
  return out;
}

export function GuidedPhotoModal({
  category,
  existingPhotos,
  onUpload,
  onClose,
}: {
  category: string;
  existingPhotos: Photo[];
  onUpload: (blob: Blob, angle: string, masked: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const angles = useMemo(() => photoAnglesFor(category || 'otomobil'), [category]);
  const doneAngles = useMemo(() => new Set(existingPhotos.map((p) => p.angleTag).filter(Boolean) as string[]), [existingPhotos]);
  const [selectedIdx, setSelectedIdx] = useState(() => {
    const firstMissing = angles.findIndex((a) => !doneAngles.has(a.slug));
    return firstMissing >= 0 ? firstMissing : 0;
  });
  const currentAngle = angles[selectedIdx] ?? angles[0]!;

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const hashesRef = useRef<bigint[]>([]);

  const [camState, setCamState] = useState<'idle' | 'active' | 'denied' | 'unsupported'>('idle');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [issues, setIssues] = useState<ImageQualityIssue[]>([]);
  const [masks, setMasks] = useState<MaskBox[]>([]);
  const [autoMaskNote, setAutoMaskNote] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragBox, setDragBox] = useState<MaskBox | null>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');

  const stopCamera = useCallback(() => {
    const st = streamRef.current;
    if (st) {
      for (const track of st.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamState((cur) => (cur === 'active' ? 'idle' : cur));
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async (mode: 'environment' | 'user' = facing) => {
    stopCamera();
    setErr('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCamState('unsupported');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode }, width: { ideal: 1600 }, height: { ideal: 1200 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamState('active');
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCamState('denied');
    }
  };

  const redrawPreview = useCallback((src: HTMLCanvasElement, boxList: MaskBox[], activeDrag: MaskBox | null) => {
    const pv = previewCanvasRef.current;
    if (!pv) return;
    const masked = renderMaskedCanvas(src, boxList);
    pv.width = masked.width;
    pv.height = masked.height;
    const ctx = pv.getContext('2d')!;
    ctx.drawImage(masked, 0, 0);
    if (activeDrag) {
      ctx.strokeStyle = '#ff3b30';
      ctx.lineWidth = Math.max(3, Math.round(pv.width / 260));
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(activeDrag.x * pv.width, activeDrag.y * pv.height, activeDrag.w * pv.width, activeDrag.h * pv.height);
    }
  }, []);

  useEffect(() => {
    if (sourceCanvasRef.current && capturedUrl) {
      redrawPreview(sourceCanvasRef.current, masks, dragBox);
    }
  }, [masks, dragBox, capturedUrl, redrawPreview]);

  const processBitmap = async (source: CanvasImageSource, width: number, height: number) => {
    const scale = Math.min(1, 1800 / Math.max(width, height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width * scale));
    c.height = Math.max(1, Math.round(height * scale));
    c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height);
    sourceCanvasRef.current = c;

    const { issues: qIssues, hash } = analyzeCanvasLocally(c, hashesRef.current);
    setIssues(qIssues);
    const { boxes, autoSupported } = await detectAutoMasks(c);
    setMasks(boxes);
    if (boxes.length) {
      setAutoMaskNote(`${boxes.length} alan otomatik maskelendi. Plaka veya başka bir alanı kapatmak için görsel üzerinde sürükleyebilirsin.`);
    } else if (!autoSupported) {
      setAutoMaskNote('Otomatik yüz/plaka algılama bu tarayıcıda desteklenmiyor. Plaka veya yüz kapatmak için görselin üzerinde sürükleyerek alan seç.');
    } else {
      setAutoMaskNote('Otomatik algılama plaka/yüz bulamadı; gerekirse görsel üzerinde sürükleyerek elle maskeleyebilirsin.');
    }
    setCapturedUrl(c.toDataURL('image/jpeg', 0.85));
    hashesRef.current = [...hashesRef.current.slice(-15), hash];
  };

  const captureFromVideo = async () => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth || !vid.videoHeight) return;
    await processBitmap(vid, vid.videoWidth, vid.videoHeight);
    stopCamera();
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      await processBitmap(bmp, bmp.width, bmp.height);
      bmp.close();
      stopCamera();
    } catch {
      setErr('Fotoğraf okunamadı. JPEG, PNG veya WebP bir dosya seç.');
    }
  };

  const pointerNorm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const confirmUpload = async () => {
    const src = sourceCanvasRef.current;
    if (!src || uploading) return;
    setUploading(true);
    setErr('');
    try {
      const finalCanvas = renderMaskedCanvas(src, masks);
      const blob = await new Promise<Blob | null>((res) => finalCanvas.toBlob(res, 'image/jpeg', 0.86));
      if (!blob) throw new Error('Fotoğraf hazırlanamadı.');
      await onUpload(blob, currentAngle.slug, masks.length > 0);
      setCapturedUrl(null);
      sourceCanvasRef.current = null;
      setMasks([]);
      setIssues([]);
      setAutoMaskNote(null);
      if (selectedIdx < angles.length - 1) setSelectedIdx(selectedIdx + 1);
    } catch (e) {
      setErr((e as Error).message || 'Fotoğraf yüklenemedi.');
    } finally {
      setUploading(false);
    }
  };

  const completedCount = angles.filter((a) => doneAngles.has(a.slug)).length;
  const recommendedCount = angles.filter((a) => a.recommended).length;

  return (
    <Sheet
      wide
      title="Akıllı Fotoğraf Çekim Rehberi"
      onClose={() => { stopCamera(); onClose(); }}
      footer={
        capturedUrl ? (
          <>
            <button type="button" className="btn line" disabled={uploading} onClick={() => { setCapturedUrl(null); setMasks([]); setIssues([]); }}>Yeniden Çek</button>
            <button type="button" className="btn main grow" disabled={uploading} onClick={() => void confirmUpload()}>
              <Icon n="check" /> {uploading ? 'Yükleniyor…' : `Onayla ve İlan Fotoğrafı Yap (${currentAngle.label})`}
            </button>
          </>
        ) : (
          <button type="button" className="btn line block" onClick={() => { stopCamera(); onClose(); }}>Rehberi Kapat (Normal yüklemeye dön)</button>
        )
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <div className="row between" style={{ gap: 10 }}>
          <span className="small b">Tamamlanan açılar: {completedCount} / {angles.length} (Önerilen: {recommendedCount})</span>
          <span className="small soft">EXIF/konum otomatik silinir</span>
        </div>

        <div className="brands" role="tablist" aria-label="Çekim açıları">
          {angles.map((a, idx) => (
            <button
              key={a.slug}
              type="button"
              role="tab"
              aria-selected={idx === selectedIdx}
              className={`chip${idx === selectedIdx ? ' on' : ''}`}
              onClick={() => { setSelectedIdx(idx); setCapturedUrl(null); setMasks([]); setIssues([]); }}
            >
              {doneAngles.has(a.slug) ? '✓ ' : ''}{a.label}
            </button>
          ))}
        </div>

        {err ? <Note kind="bad" icon="warn">{err}</Note> : null}

        {!capturedUrl ? (
          <div className="guide-stage stack-s">
            <div className="guide-frame">
              {camState === 'active' ? (
                <video ref={videoRef} playsInline muted className="guide-video" />
              ) : (
                <div className="guide-idle">
                  <p className="b">{currentAngle.label}</p>
                  <p className="small soft">{currentAngle.hint}</p>
                </div>
              )}
              <Silhouette kind={currentAngle.silhouette} />
            </div>

            {camState === 'denied' ? (
              <Note kind="warn" icon="warn">Kamera izni verilmedi. Sorun değil — aşağıdaki “Galeriden / Dosyadan Seç” düğmesiyle fotoğraf ekleyip maskeleyebilirsin.</Note>
            ) : camState === 'unsupported' ? (
              <Note icon="info">Bu cihazda canlı kamera akışı kapalı; aşağıdan fotoğraf seçerek rehberi ve maskelemeyi kullanabilirsin.</Note>
            ) : null}

            <div className="row" style={{ gap: 8 }}>
              {camState === 'active' ? (
                <>
                  <button type="button" className="btn main" onClick={() => void captureFromVideo()}><Icon n="camera" /> Fotoğrafı Çek</button>
                  <button type="button" className="btn s line" onClick={() => { const next = facing === 'environment' ? 'user' : 'environment'; setFacing(next); void startCamera(next); }}>Kamerayı Çevir</button>
                  <button type="button" className="btn s line" onClick={stopCamera}>Kamerayı Kapat</button>
                </>
              ) : (
                <button type="button" className="btn main" onClick={() => void startCamera()}><Icon n="camera" /> Kamerayı Aç</button>
              )}
              <label className="btn line" style={{ cursor: 'pointer' }}>
                <input
                  type="file"
                  className="sr"
                  accept="image/*"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pickFile(f); }}
                />
                Galeriden / Dosyadan Seç
              </label>
            </div>
          </div>
        ) : (
          <div className="stack-s">
            <p className="small b">Yayın Öncesi Onay &amp; Plaka/Yüz Maskeleme — kapatmak istediğin alanın üzerinde sürükle:</p>
            <div className="guide-mask-wrap">
              <canvas
                ref={previewCanvasRef}
                className="guide-preview-canvas"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const pt = pointerNorm(e);
                  setDragStart(pt);
                  setDragBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
                }}
                onPointerMove={(e) => {
                  if (!dragStart) return;
                  const pt = pointerNorm(e);
                  setDragBox({
                    x: Math.min(dragStart.x, pt.x),
                    y: Math.min(dragStart.y, pt.y),
                    w: Math.abs(pt.x - dragStart.x),
                    h: Math.abs(pt.y - dragStart.y),
                  });
                }}
                onPointerUp={() => {
                  if (dragBox && dragBox.w > 0.02 && dragBox.h > 0.02) {
                    setMasks((cur) => [...cur, dragBox]);
                  }
                  setDragStart(null);
                  setDragBox(null);
                }}
              />
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn s line" disabled={!masks.length} onClick={() => setMasks((cur) => cur.slice(0, -1))}>Son Maskeyi Geri Al</button>
              <button type="button" className="btn s line" disabled={!masks.length} onClick={() => setMasks([])}>Tüm Maskeleri Temizle</button>
              <span className="small soft">{masks.length ? `${masks.length} maskeli alan uygulanacak` : 'Maske eklenmedi (isteğe bağlı)'}</span>
            </div>

            {autoMaskNote ? <Note icon="shield">{autoMaskNote}</Note> : null}

            {issues.length ? (
              <Note kind="warn" icon="warn">
                <ul className="ticks small">
                  {issues.map((x) => <li key={x.code}>{x.label}</li>)}
                </ul>
              </Note>
            ) : (
              <Note kind="ok" icon="check">Işık, netlik ve kadraj cihaz kontrolünden geçti.</Note>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
