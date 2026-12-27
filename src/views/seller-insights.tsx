'use client';
/**
 * Faz 1 satıcı bileşenleri:
 * - 05: ConsistencyPanel (ilan tutarlılık kontrolü, düzeltme ve galeri/insan inceleme talebi)
 * - 08: DiagnosticsSheet ("Arabam neden satılmıyor?" gerçek 7/30 gün hunisi + maks. 3 öneri + "İlanımı iyileştir" önizlemesi)
 */
import { useEffect, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { ConsistencyCheckResponse, ImprovePreviewResponse, SellerDiagnostics } from '@/client/types';
import { formatPrice, nf } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { Area, Check, Icon, Loading, Note, Sheet, Text, useLoad } from './ui';

const SOURCE_LABELS: Record<string, string> = {
  aciklama: 'Metin & Alanlar',
  gosterge: 'Gösterge Fotoğrafı',
  boya: 'Boya Şeması',
  'foto-tekrar': 'Fotoğraf Benzerliği',
  alan: 'İlan Bilgisi',
};

export function ConsistencyPanel({
  listingId,
  autoRun = false,
  onJumpField,
}: {
  listingId: number;
  autoRun?: boolean;
  onJumpField?: (field: string) => void;
}) {
  const s = useStore();
  const [data, setData] = useState<ConsistencyCheckResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState('');

  const load = async () => {
    try {
      setData(await api.getConsistencyCheck(listingId));
    } catch { /* sessiz */ }
  };

  useEffect(() => {
    if (autoRun) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId, autoRun]);

  const runCheck = async (requestReview = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.runConsistencyCheck(listingId, {
        checkOdometer: true,
        requestReview,
        reviewNote: requestReview ? reviewNote : '',
      });
      setData(res);
      if (requestReview) {
        setReviewOpen(false);
        setReviewNote('');
        s.toast('İnceleme talebin iletildi.');
      }
    } catch (e) {
      s.toast((e as Error).message || 'Tutarlılık kontrolü yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="box stack-s" aria-label="İlan tutarlılık kontrolü">
      <div className="row between" style={{ gap: 10 }}>
        <div>
          <h3 style={{ fontSize: 16 }}>Yapay Zekâ İlan Tutarlılık Kontrolü</h3>
          <p className="small soft">Açıklama, alanlar, boya şeması, gösterge fotoğrafı ve fotoğraf benzerliğini karşılaştırır. Kesin hüküm vermez; yalnızca gözden kaçan çelişkileri gösterir.</p>
        </div>
        <button type="button" className="btn s sea" disabled={busy} onClick={() => void runCheck(false)}>
          <Icon n="spark" /> {busy ? 'Kontrol ediliyor…' : data ? 'Yeniden Kontrol Et' : 'Tutarlılık Kontrolü Yap'}
        </button>
      </div>

      {data ? (
        data.warnings.length === 0 ? (
          <Note kind="ok" icon="check">Kontrol edilen açıklama, alan ve fotoğraf kayıtlarında çelişki bulunmadı. (Bu bir ekspertiz veya kesin doğrulama rozeti değildir.)</Note>
        ) : (
          <div className="stack-s">
            {data.status === 'inceleme_istendi' ? (
              <Note icon="info">Bu uyarılar için insan/galeri incelemesi istendi. Ekibimiz notunu değerlendirecek.</Note>
            ) : null}
            <ul className="todo">
              {data.warnings.map((w) => (
                <li key={w.id}>
                  <Icon n={w.severity === 'uyari' ? 'warn' : 'info'} />
                  <span>
                    <span className="tag" style={{ marginInlineEnd: 6 }}>{SOURCE_LABELS[w.source] ?? w.source}</span>
                    {w.message}
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    {onJumpField ? (
                      <button type="button" className="btn s" onClick={() => onJumpField(w.field)}>Düzelt</button>
                    ) : null}
                    {w.allowReview ? (
                      <button type="button" className="btn s line" onClick={() => setReviewOpen(true)}>İnceleme İste</button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )
      ) : null}

      {reviewOpen ? (
        <div className="box stack-s">
          <p className="small b">İnceleme Talebi (ör. galeri ortak çekimi veya gösterge notu)</p>
          <Area
            label="Açıklaman"
            value={reviewNote}
            onChange={setReviewNote}
            maxLength={600}
            placeholder="Örn: Galeri stüdyo arka planı benzer görünebilir, araç şasi/kilometresi günceldir."
          />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn s main" disabled={busy} onClick={() => void runCheck(true)}>İnceleme Talebi Gönder</button>
            <button type="button" className="btn s line" onClick={() => setReviewOpen(false)}>Vazgeç</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function DiagnosticsSheet({
  listing,
  onClose,
  onUpdated,
}: {
  listing: Listing;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const s = useStore();
  const f = useLoad<SellerDiagnostics>(() => api.listingDiagnostics(listing.id), [listing.id]);
  const [win, setWin] = useState<'7' | '30'>('30');
  const [preview, setPreview] = useState<ImprovePreviewResponse | null>(null);
  const [prevBusy, setPrevBusy] = useState(false);
  const [applyBusy, setApplyBusy] = useState(false);
  const [useTitle, setUseTitle] = useState(true);
  const [useDesc, setUseDesc] = useState(true);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const openImprove = async () => {
    if (prevBusy) return;
    setPrevBusy(true);
    try {
      const p = await api.improveListingPreview(listing.id);
      setPreview(p);
      setEditTitle(p.suggestedTitle);
      setEditDesc(p.suggestedDescription);
      setUseTitle(true);
      setUseDesc(true);
    } catch (e) {
      s.toast((e as Error).message || 'Önizleme hazırlanamadı.');
    } finally {
      setPrevBusy(false);
    }
  };

  const applyImprove = async () => {
    if (applyBusy || (!useTitle && !useDesc)) return;
    setApplyBusy(true);
    try {
      await api.improveListingApply(listing.id, {
        ...(useTitle ? { title: editTitle } : {}),
        ...(useDesc ? { description: editDesc } : {}),
      });
      s.toast('Seçtiğin başlık/açıklama güncellendi (fiyat değiştirilmedi).');
      setPreview(null);
      onUpdated();
      await f.reload(true);
    } catch (e) {
      s.toast((e as Error).message || 'Değişiklik uygulanamadı.');
    } finally {
      setApplyBusy(false);
    }
  };

  const d = f.data;
  const stats = d ? (win === '7' ? d.last7d : d.last30d) : null;

  return (
    <Sheet wide title={`Arabam Neden Satılmıyor? — #${listing.id}`} onClose={onClose}>
      <Loading state={f}>
        {d && stats ? (
          <div className="stack" style={{ gap: 18 }}>
            <div className="row between" style={{ gap: 10 }}>
              <div>
                <p className="b">{listing.title || 'Başlıksız ilan'}</p>
                <p className="small soft num">{listing.price ? formatPrice(listing.price) : 'Fiyat yok'} · Yayında {d.daysLive} gün · Şeffaflık {d.clarityScore}/100</p>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button type="button" className={`chip${win === '7' ? ' on' : ''}`} onClick={() => setWin('7')}>Son 7 gün</button>
                <button type="button" className={`chip${win === '30' ? ' on' : ''}`} onClick={() => setWin('30')}>Son 30 gün</button>
              </div>
            </div>

            {d.lowSampleNote ? <Note icon="info">{d.lowSampleNote}</Note> : null}

            <dl className="figures" style={{ margin: 0 }}>
              <div><dd className="num">{nf.format(stats.uniqueViews)}</dd><dt>Tekil görüntüleme</dt></div>
              <div><dd className="num">{nf.format(stats.favorites)}</dd><dt>Favoriye ekleme</dt></div>
              <div><dd className="num">{nf.format(stats.threads)}</dd><dt>Başlayan görüşme</dt></div>
              <div><dd className="num">{nf.format(stats.phoneReveals)}</dd><dt>Numara gösterimi</dt></div>
              <div><dd className="num">{nf.format(stats.appointments)}</dd><dt>Randevu önerisi</dt></div>
            </dl>
            <p className="small soft" style={{ marginTop: -8 }}>{d.phoneRevealNote}</p>

            {d.priceBand ? (
              <Note icon="gauge">
                Emsal fiyat aralığı: <b>{formatPrice(d.priceBand.low)} – {formatPrice(d.priceBand.high)}</b> (orta {formatPrice(d.priceBand.mid)}). İlanın emsal ortasının %{Math.abs(d.priceBand.diffPct)} {d.priceBand.diffPct >= 0 ? 'üstünde' : 'altında'}.
              </Note>
            ) : null}

            <section className="stack-s">
              <h3>Öncelikli Öneriler (En Fazla 3)</h3>
              {d.suggestions.length ? (
                <ol className="stack-s" style={{ paddingInlineStart: 18 }}>
                  {d.suggestions.map((sg) => (
                    <li key={sg.id} className="box" style={{ padding: 12 }}>
                      <p className="b">{sg.title}</p>
                      <p className="small soft">{sg.detail}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <Note kind="ok" icon="check">Fotoğraf, açıklama ve fiyat konumun dengeli görünüyor.</Note>
              )}
            </section>

            <section className="box stack-s">
              <div className="row between" style={{ gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 16 }}>İlanımı İyileştir (Başlık ve Açıklama Önizlemesi)</h3>
                  <p className="small soft">Yalnızca onayladığın başlık/açıklama alanları güncellenir; fiyat asla otomatik değiştirilmez.</p>
                </div>
                <button type="button" className="btn s main" disabled={prevBusy} onClick={() => void openImprove()}>
                  <Icon n="spark" /> {prevBusy ? 'Hazırlanıyor…' : 'Önizleme Hazırla'}
                </button>
              </div>

              {preview ? (
                <div className="stack-s" style={{ marginTop: 8 }}>
                  <Note icon="info">{preview.note}</Note>
                  <Check checked={useTitle} onChange={setUseTitle}>Önerilen başlığı uygula</Check>
                  {useTitle ? <Text label="Yeni başlık önizlemesi" value={editTitle} onChange={setEditTitle} maxLength={90} /> : null}
                  <Check checked={useDesc} onChange={setUseDesc}>Önerilen açıklamayı uygula</Check>
                  {useDesc ? <Area label="Yeni açıklama önizlemesi" value={editDesc} onChange={setEditDesc} maxLength={5000} /> : null}
                  <div className="row" style={{ gap: 8 }}>
                    <button type="button" className="btn main s" disabled={applyBusy || (!useTitle && !useDesc)} onClick={() => void applyImprove()}>
                      <Icon n="check" /> {applyBusy ? 'Kaydediliyor…' : 'Seçilenleri Onayla ve Kaydet'}
                    </button>
                    <button type="button" className="btn line s" onClick={() => setPreview(null)}>Vazgeç (Değiştirme)</button>
                  </div>
                </div>
              ) : null}
            </section>

            <ConsistencyPanel listingId={listing.id} autoRun />
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}
