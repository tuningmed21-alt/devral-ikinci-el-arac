'use client';
/**
 * 18 — Dijital Araç Pasaportu arayüz bileşenleri:
 * - GaragePassportSheet (Garajım içinde zaman çizelgesi, özel erişimli belge yükleme, AI tarih/km önerisi, tek kullanımlık devir)
 * - PublicPassportSummarySection (ilan detayında yalnızca sahibinin seçtiği kişisel verisiz özet)
 * - PassportTransferPageView (/pasaport-devir/[token] alıcı önizleme ve tek kullanımlık kabul/ret)
 */
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { GaragePassportResponse, PassportTransferPreview, PublicPassportSummaryItem } from '@/client/types';
import { PASSPORT_KINDS, VERIFICATION_LEVEL_LABEL, type PassportKind } from '@/domain/passport';
import { formatDate, nf } from '@/domain/text';
import type { GarageVehicle } from '@/domain/types';
import { Member } from './auth';
import { shrink } from './sell';
import { Area, Check, Icon, Loading, Note, Num, Pick, Sheet, Text, useLoad } from './ui';

const kindLabel = (k: string) => PASSPORT_KINDS.find(([slug]) => slug === k)?.[1] ?? k;

export function GaragePassportSheet({ vehicle, onClose }: { vehicle: GarageVehicle; onClose: () => void }) {
  const s = useStore();
  const f = useLoad<GaragePassportResponse>(() => api.garagePassport(vehicle.id), [vehicle.id]);

  const [kind, setKind] = useState<PassportKind>('bakim');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [km, setKm] = useState<number | null>(vehicle.usage ?? null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [shareListingId, setShareListingId] = useState('');
  const [busy, setBusy] = useState(false);

  // Devir daveti
  const [transferIds, setTransferIds] = useState<number[]>([]);
  const [transferDays, setTransferDays] = useState<number | null>(3);
  const [createdTransfer, setCreatedTransfer] = useState<{ url: string; previewCount: number } | null>(null);

  const extractFromDoc = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const blob = await shrink(file);
      const res = await api.extractPassportDoc(vehicle.id, blob);
      if (res.suggestedDate) setEventDate(res.suggestedDate);
      if (res.suggestedKm !== null) setKm(res.suggestedKm);
      if (res.suggestedTitle && !title.trim()) setTitle(res.suggestedTitle);
      s.toast(res.message);
    } catch (e) {
      s.toast((e as Error).message || 'Belge okunamadı.');
    } finally {
      setBusy(false);
    }
  };

  const fullUrl = (path: string) => (typeof window !== 'undefined' ? `${window.location.origin}${path}` : path);

  return (
    <Sheet wide title={`Dijital Araç Pasaportu — ${vehicle.nickname || `${vehicle.brandName} ${vehicle.seriesName}`}`} onClose={onClose}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 18 }}>
            <Note icon="shield">{f.data.disclaimer}</Note>

            <section className="box stack-s">
              <div className="row between" style={{ gap: 10 }}>
                <h3 style={{ fontSize: 16 }}>Yeni Pasaport Kaydı Ekle</h3>
                <label className="btn s line" style={{ cursor: busy ? 'wait' : 'pointer' }}>
                  <input
                    type="file"
                    className="sr"
                    accept="image/*"
                    disabled={busy}
                    onChange={(e) => { const fl = e.target.files?.[0]; e.target.value = ''; void extractFromDoc(fl); }}
                  />
                  <Icon n="spark" /> Belgeden Tarih/Km Öner
                </label>
              </div>
              <div className="two">
                <Pick label="Kayıt türü" value={kind} empty={null} options={PASSPORT_KINDS} onChange={(v) => setKind(v as PassportKind)} />
                <Text label="İşlem tarihi" type="date" value={eventDate} onChange={setEventDate} />
                <Num label="Kilometre (isteğe bağlı)" unit="km" value={km} onChange={setKm} />
                <Text label="Kısa başlık *" value={title} onChange={setTitle} maxLength={140} placeholder="Örn: 60.000 km yağ ve filtre bakımı" />
              </div>
              <Area label="Kendine özel notlar (ilana veya yeni sahibe aktarılmaz)" value={notes} onChange={setNotes} maxLength={1000} />
              {f.data.myListings.length ? (
                <Pick
                  label="Kendi ilanında temiz özet olarak göster (isteğe bağlı)"
                  value={shareListingId}
                  empty="Paylaşma (yalnız bana özel)"
                  options={f.data.myListings.map((l) => [String(l.id), `#${l.id} · ${l.title}`] as const)}
                  onChange={setShareListingId}
                />
              ) : null}
              <button
                type="button"
                className="btn main s"
                style={{ justifySelf: 'start' }}
                disabled={busy || title.trim().length < 3}
                onClick={async () => {
                  setBusy(true);
                  await s.run(async () => {
                    await api.addPassportEntry(vehicle.id, {
                      kind,
                      eventDate,
                      km,
                      title: title.trim(),
                      notes: notes.trim(),
                      shareOnListingId: shareListingId ? Number(shareListingId) : null,
                    });
                    setTitle('');
                    setNotes('');
                    await f.reload(true);
                  }, 'Pasaport kaydı eklendi.');
                  setBusy(false);
                }}
              >
                <Icon n="plus" /> Kaydı Ekle
              </button>
            </section>

            <section className="stack-s">
              <h3>Zaman Çizelgesi ({f.data.entries.length} kayıt)</h3>
              {f.data.entries.length ? (
                f.data.entries.map((e) => (
                  <article key={e.id} className="box stack-s" style={{ padding: 13 }}>
                    <div className="row between" style={{ gap: 8 }}>
                      <div>
                        <span className="tag" style={{ marginInlineEnd: 6 }}>{kindLabel(e.kind)}</span>
                        <span className={`tag ${e.verificationLevel === 'dogrulandi' ? 'ok' : e.verificationLevel === 'belgeli' ? 'verified' : ''}`}>
                          {VERIFICATION_LEVEL_LABEL[e.verificationLevel]}
                        </span>
                      </div>
                      <span className="small soft num">{formatDate(e.eventDate)}{e.km !== null ? ` · ${nf.format(e.km)} km` : ''}</span>
                    </div>
                    <p className="b">{e.title}</p>
                    {e.notes ? <p className="small soft">Özel notun: {e.notes}</p> : null}
                    <div className="row" style={{ gap: 8 }}>
                      {e.hasDoc && e.docUrl ? (
                        <a className="btn s sea" href={e.docUrl} target="_blank" rel="noreferrer">Özel Belgeyi Aç</a>
                      ) : null}
                      <label className="btn s line" style={{ cursor: 'pointer' }}>
                        <input
                          type="file"
                          className="sr"
                          accept="image/*,application/pdf"
                          onChange={async (ev) => {
                            const fl = ev.target.files?.[0];
                            ev.target.value = '';
                            if (!fl) return;
                            await s.run(async () => {
                              const payload = fl.type === 'application/pdf' ? fl : await shrink(fl);
                              await api.uploadPassportDoc(vehicle.id, e.id, payload);
                              await f.reload(true);
                            }, 'Belge özel erişimli alana yüklendi.');
                          }}
                        />
                        {e.hasDoc ? 'Belgeyi Değiştir' : 'Fatura / Belge Ekle (Özel)'}
                      </label>
                      <button
                        type="button"
                        className="btn s line"
                        onClick={() => void s.run(async () => { await api.deletePassportEntry(vehicle.id, e.id); await f.reload(true); }, 'Kayıt ve eki silindi.')}
                      >
                        Sil
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <p className="small soft">Henüz pasaport kaydı eklemedin.</p>
              )}
            </section>

            <section className="box stack-s">
              <h3>Yeni Sahibine Özet Devri (Tek Kullanımlık Davet)</h3>
              <p className="small soft">
                Aktarım sırasında yalnız seçtiğin kayıtların kişisel verilerden arındırılmış özeti yeni sahibe geçer. Faturalar, iletişim bilgilerin, plaka/şasi ve özel notların asla aktarılmaz.
              </p>
              {f.data.entries.length ? (
                <div className="stack-s">
                  {f.data.entries.map((e) => (
                    <Check
                      key={`tr-${e.id}`}
                      checked={transferIds.includes(e.id)}
                      onChange={(on) => setTransferIds((cur) => (on ? [...cur, e.id] : cur.filter((x) => x !== e.id)))}
                    >
                      {formatDate(e.eventDate)} · {kindLabel(e.kind)}: {e.title}
                    </Check>
                  ))}
                </div>
              ) : null}
              <Num label="Davet geçerlilik süresi" unit="gün" value={transferDays} onChange={setTransferDays} />
              <button
                type="button"
                className="btn sea s"
                style={{ justifySelf: 'start' }}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await s.run(async () => {
                    const r = await api.createPassportTransfer(vehicle.id, { entryIds: transferIds, daysValid: Math.max(1, Math.min(7, transferDays ?? 3)) });
                    setCreatedTransfer({ url: r.url, previewCount: r.previewEntries.length });
                    await f.reload(true);
                  }, 'Tek kullanımlık pasaport devir daveti oluşturuldu.');
                  setBusy(false);
                }}
              >
                <Icon n="share" /> Tek Kullanımlık Devir Daveti Üret
              </button>
              {createdTransfer ? (
                <Note kind="ok" icon="check">
                  Devir bağlantısı hazır ({createdTransfer.previewCount} özet kayıt):{' '}
                  <button
                    type="button"
                    className="link"
                    onClick={() => { void navigator.clipboard?.writeText(fullUrl(createdTransfer.url)); s.toast('Bağlantı kopyalandı.'); }}
                  >
                    {fullUrl(createdTransfer.url)} (Kopyala)
                  </button>
                </Note>
              ) : null}

              {f.data.transfers.length ? (
                <div className="stack-s">
                  {f.data.transfers.map((tr) => (
                    <div key={tr.id} className="row between small" style={{ gap: 8 }}>
                      <span>{tr.entryCount} kayıt · Durum: <b>{tr.status}</b></span>
                      {tr.status === 'beklemede' ? (
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.cancelPassportTransfer(vehicle.id, tr.id); await f.reload(true); }, 'Davet iptal edildi.')}>İptal Et</button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}

export function PublicPassportSummarySection({ listingId }: { listingId: number }) {
  const f = useLoad<PublicPassportSummaryItem[]>(() => api.listingPassportSummary(listingId), [listingId]);
  const list = f.data ?? [];
  if (!list.length) return null;
  return (
    <section className="block stack-s">
      <h2>Dijital Araç Pasaportu Özeti (Satıcı Paylaşımı)</h2>
      <p className="small soft">Satıcının paylaşmayı seçtiği kişisel verisiz bakım özeti. Resmî sicil veya ekspertiz yerine geçmez.</p>
      <ul className="line">
        {list.map((e) => (
          <li key={e.id}>
            <b>{formatDate(e.eventDate)}</b>
            <span>
              <span className="tag" style={{ marginInlineEnd: 6 }}>{kindLabel(e.kind)}</span>
              {e.title}{e.km !== null ? ` (${nf.format(e.km)} km)` : ''} · <small className="soft">{VERIFICATION_LEVEL_LABEL[e.verificationLevel]}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TransferInner({ token }: { token: string }) {
  const s = useStore();
  const f = useLoad<PassportTransferPreview>(() => api.passportTransferPreview(token), [token]);
  const [done, setDone] = useState<'kabul' | 'red' | null>(null);
  const [busy, setBusy] = useState(false);

  if (done) {
    return (
      <div className="wrap sec mid stack">
        <Note kind={done === 'kabul' ? 'ok' : 'warn'} icon={done === 'kabul' ? 'check' : 'info'}>
          {done === 'kabul'
            ? 'Araç pasaportu özeti garajına aktarıldı. Bu davet tek kullanımlık olduğu için artık kapalı.'
            : 'Devir daveti reddedildi; garaj kayıtlarında değişiklik yapılmadı.'}
        </Note>
        <Link href="/garaj" className="btn main" style={{ justifySelf: 'start' }}>Garajıma Git</Link>
      </div>
    );
  }

  return (
    <div className="wrap sec mid stack" style={{ gap: 18 }}>
      <h1>Dijital Araç Pasaportu Devir Daveti</h1>
      <Loading state={f}>
        {f.data ? (
          <div className="box stack" style={{ gap: 16 }}>
            <Note icon="shield">{f.data.disclaimer}</Note>
            <div>
              <h2>{f.data.vehicle.year} {f.data.vehicle.brandName} {f.data.vehicle.seriesName}</h2>
              <p className="small soft">Aktarılacak temiz özet kayıt sayısı: <b>{f.data.entries.length}</b> · Geçerlilik: {new Date(f.data.expiresAt).toLocaleString('tr-TR')}</p>
            </div>
            {f.data.entries.length ? (
              <ul className="line">
                {f.data.entries.map((e, i) => (
                  <li key={i}>
                    <b>{formatDate(e.eventDate)}</b>
                    <span>{kindLabel(e.kind)} — {e.title}{e.km !== null ? ` (${nf.format(e.km)} km)` : ''}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {f.data.isSender ? (
              <Note icon="info">Bu daveti sen oluşturdun; yeni sahip kendi hesabıyla açıp onaylayabilir.</Note>
            ) : (
              <div className="row" style={{ gap: 10 }}>
                <button
                  type="button"
                  className="btn main"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await s.run(async () => {
                      await api.respondPassportTransfer(token, 'kabul');
                      setDone('kabul');
                    }, 'Pasaport özeti garajına eklendi.');
                    setBusy(false);
                  }}
                >
                  Kabul Et ve Garajıma Ekle
                </button>
                <button
                  type="button"
                  className="btn line"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await s.run(async () => {
                      await api.respondPassportTransfer(token, 'red');
                      setDone('red');
                    }, 'Davet reddedildi.');
                    setBusy(false);
                  }}
                >
                  Reddet
                </button>
              </div>
            )}
          </div>
        ) : null}
      </Loading>
    </div>
  );
}

export const PassportTransferPageView = ({ token }: { token: string }) => (
  <Member why="Araç pasaportu özetini devralmak için giriş yap."><TransferInner token={token} /></Member>
);
