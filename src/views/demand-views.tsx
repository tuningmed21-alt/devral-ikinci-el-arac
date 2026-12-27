'use client';
/**
 * Faz 2 topluluk & eşleşme arayüzleri:
 * - 03: ListingDemandSheet (satıcı -> "Aracımı arayanlar") + MyRequestsSection (alıcı -> izin/öneri yönetimi)
 * - 11: GarageOffersSheet (garaj sahibi -> "Satılık değil ama teklife açığım" + özel ilgi kutusu)
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { GarageMatchItem } from '@/client/types';
import { PROVINCES_AZ, provinceName } from '@/domain/geo';
import { formatPrice, nf } from '@/domain/text';
import type { GarageVehicle, Listing } from '@/domain/types';
import { Ago, Area, Check, Icon, Loading, Note, Num, Pick, Sheet, Text, useLoad } from './ui';

export function ListingDemandSheet({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const s = useStore();
  const f = useLoad(() => api.listingDemand(listing.id), [listing.id]);
  const [noteByReq, setNoteByReq] = useState<Record<number, string>>({});
  const [busyReq, setBusyReq] = useState<number | null>(null);

  const propose = async (requestId: number) => {
    setBusyReq(requestId);
    const ok = await s.run(async () => {
      await api.proposeToRequest(listing.id, requestId, noteByReq[requestId] ?? '');
      await f.reload(true);
    }, 'İlan önerin alıcıya anonim olarak iletildi. Kabul ederse mesajlaşma açılır.');
    if (ok) setNoteByReq((cur) => ({ ...cur, [requestId]: '' }));
    setBusyReq(null);
  };

  const renderList = (items: NonNullable<typeof f.data>['exact'], label: string) => (
    <section className="stack-s">
      <h3>{label} ({items.length})</h3>
      {items.length ? (
        <div className="stack-s">
          {items.map((r) => (
            <div key={r.requestId} className="box stack-s" style={{ padding: 12 }}>
              <div className="row between" style={{ gap: 8 }}>
                <b>{r.brandLabel}</b>
                <span className={`tag ${r.matchKind === 'tam' ? 'ok' : ''}`}>{r.matchKind === 'tam' ? 'Tam eşleşme' : 'Yakın eşleşme'}</span>
              </div>
              <p className="small soft num">
                {[
                  r.budgetMax ? `Bütçe: en çok ${formatPrice(r.budgetMax)}` : 'Bütçe açık',
                  r.yearMin || r.yearMax ? `Yıl: ${r.yearMin ?? '?'}–${r.yearMax ?? '?'}` : '',
                  r.kmMax ? `En çok ${nf.format(r.kmMax)} km` : '',
                  r.cityLabel ?? '',
                  r.fuel,
                  r.gear,
                ].filter(Boolean).join(' · ')}
              </p>
              {r.proposalStatus ? (
                <span className="tag ok">Öneri durumu: {r.proposalStatus}</span>
              ) : r.canPropose && listing.status === 'yayinda' ? (
                <div className="row" style={{ gap: 8 }}>
                  <input
                    className="in"
                    style={{ minHeight: 36, fontSize: 13.5, flex: 1 }}
                    placeholder="Kısa not (isteğe bağlı, telefon/link yazma)"
                    maxLength={250}
                    value={noteByReq[r.requestId] ?? ''}
                    onChange={(e) => setNoteByReq((cur) => ({ ...cur, [r.requestId]: e.target.value }))}
                  />
                  <button type="button" className="btn s main" disabled={busyReq === r.requestId} onClick={() => void propose(r.requestId)}>
                    {busyReq === r.requestId ? 'Gönderiliyor…' : 'İlanımı Öner'}
                  </button>
                </div>
              ) : (
                <p className="small soft">{listing.status !== 'yayinda' ? 'Öneri göndermek için ilan yayında olmalı.' : 'Üyeliksiz talep: doğrulanmış iletişim akışı olmadan öneri gönderilemez.'}</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="small soft">Bu grupta izinli aktif talep yok.</p>
      )}
    </section>
  );

  return (
    <Sheet wide title={`Aracımı Arayanlar — #${listing.id}`} onClose={onClose}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 16 }}>
            <Note icon="shield">
              Yalnızca eşleşme ve iletişim izni vermiş <b>{f.data.uniqueBuyerCount}</b> tekil aktif alıcı talebi anonim özet olarak gösterilir. Alıcıların ad, e-posta, telefon ve adres bilgisi asla paylaşılmaz.
            </Note>
            {renderList(f.data.exact, 'Tam Eşleşen Talepler')}
            {renderList(f.data.close, 'Yakın Eşleşen Talepler')}
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}

export function MyRequestsSection() {
  const s = useStore();
  const router = useRouter();
  const f = useLoad(() => api.myRequests());
  const [garageReqId, setGarageReqId] = useState<number | null>(null);
  const [garageMatches, setGarageMatches] = useState<GarageMatchItem[] | null>(null);
  const [inquireTarget, setInquireTarget] = useState<GarageMatchItem | null>(null);
  const [offerPrice, setOfferPrice] = useState<number | null>(null);
  const [offerMsg, setOfferMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const openGarageMatches = async (reqId: number) => {
    setGarageReqId(reqId);
    setGarageMatches(null);
    try {
      setGarageMatches(await api.requestGarageMatches(reqId));
    } catch (e) {
      s.toast((e as Error).message || 'Eşleşen garaj araçları alınamadı.');
    }
  };

  return (
    <section className="stack" style={{ gap: 18, marginTop: 20 }}>
      <div className="row between">
        <h2>Taşıt Taleplerim ve Gelen İlan Önerileri</h2>
        <Link className="btn s line" href="/talep">Yeni Talep Bırak</Link>
      </div>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 16 }}>
            {f.data.proposals.length ? (
              <div className="stack-s">
                <h3>Satıcılardan Gelen Öneriler</h3>
                {f.data.proposals.map((p) => (
                  <article key={p.id} className="box stack-s" style={{ padding: 14 }}>
                    <div className="row between" style={{ gap: 10 }}>
                      <div>
                        <Link href={`/ilan/${p.listingId}`} className="b link">{p.title}</Link>
                        <p className="small soft num">{formatPrice(p.price)} · {p.year} · {p.district}, {provinceName(p.city)}</p>
                      </div>
                      <span className={`tag ${p.status === 'kabul' ? 'ok' : ''}`}>{p.status === 'kabul' ? 'Kabul edildi' : 'Yanıt bekliyor'}</span>
                    </div>
                    {p.message ? <p className="small">Satıcı notu: {p.message}</p> : null}
                    {p.status === 'beklemede' ? (
                      <div className="row" style={{ gap: 8 }}>
                        <button type="button" className="btn s main" onClick={() => void s.run(async () => { const r = await api.respondProposal(p.id, 'kabul'); await f.reload(true); if (r.threadId) router.push(`/mesajlar?g=${r.threadId}`); }, 'Öneri kabul edildi, mesajlaşma açıldı.')}>Kabul Et ve Mesajlaş</button>
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.respondProposal(p.id, 'red'); await f.reload(true); }, 'Öneri reddedildi.')}>Reddet</button>
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.respondProposal(p.id, 'engelle'); await f.reload(true); }, 'Satıcı engellendi.')}>Engelle</button>
                      </div>
                    ) : p.threadId ? (
                      <Link className="btn s sea" style={{ justifySelf: 'start' }} href={`/mesajlar?g=${p.threadId}`}>Mesajlara Git</Link>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}

            {f.data.requests.length ? (
              <div className="stack-s">
                <h3>Aktif Taleplerim ({f.data.requests.length})</h3>
                {f.data.requests.map((r) => (
                  <div key={r.id} className="box stack-s" style={{ padding: 14 }}>
                    <div className="row between" style={{ gap: 10 }}>
                      <b>#{r.id} · {[r.brandName, r.seriesName].filter(Boolean).join(' ') || r.category}</b>
                      <span className="small soft"><Ago at={r.createdAt} /></span>
                    </div>
                    <p className="small soft num">
                      {[r.budgetMax ? `En çok ${formatPrice(r.budgetMax)}` : '', r.yearMin ? `${r.yearMin}+` : '', r.city ? provinceName(r.city) : ''].filter(Boolean).join(' · ') || 'Genel kriter'}
                    </p>
                    <Check checked={r.allowSellerMatch} onChange={(v) => void s.run(async () => { await api.setRequestConsent(r.id, v); await f.reload(true); }, v ? 'Satıcı eşleşme izni açıldı.' : 'Satıcı eşleşme izni kaldırıldı; bekleyen öneriler iptal edildi.')}>
                      Uygun aracı olan satıcılar bu talebimi anonim görüp ilan önerebilsin (istediğin an kapatabilirsin)
                    </Check>
                    <div className="row" style={{ gap: 8 }}>
                      <button type="button" className="btn s line" onClick={() => void openGarageMatches(r.id)}>
                        <Icon n="garage" /> Teklife Açık Garaj Araçlarına Bak
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small soft">Henüz kayıtlı taşıt talebin yok.</p>
            )}
          </div>
        ) : null}
      </Loading>

      {garageReqId !== null ? (
        <Sheet wide title={`Teklife Açık Anonim Garaj Araçları (Talep #${garageReqId})`} onClose={() => { setGarageReqId(null); setInquireTarget(null); }}>
          {garageMatches === null ? (
            <span className="loading-pulse" role="status">Eşleşen garaj araçları taranıyor…</span>
          ) : garageMatches.length === 0 ? (
            <Note icon="garage">Şu anda bu talebine uyan ve teklife açık garaj taşıtı bulunmuyor.</Note>
          ) : (
            <div className="stack-s">
              <Note icon="shield">Bu araçlar kamuya açık ilan değildir; sahipleri yalnızca izin verdikleri temel bilgileri anonim paylaşır.</Note>
              {garageMatches.map((g) => (
                <div key={g.garageId} className="box stack-s" style={{ padding: 12 }}>
                  <div className="row between" style={{ gap: 8 }}>
                    <b>{g.brandName} {g.seriesName}</b>
                    {g.locationLabel ? <span className="tag">{g.locationLabel}</span> : null}
                  </div>
                  <p className="small soft num">{[g.year ? `${g.year} model` : '', g.usage !== null ? `${nf.format(g.usage)} km` : ''].filter(Boolean).join(' · ') || 'Kısıtlı bilgi'}</p>
                  {g.myInquiryStatus ? (
                    <span className="tag ok">Özel teklif durumu: {g.myInquiryStatus}</span>
                  ) : (
                    <button type="button" className="btn s main" style={{ justifySelf: 'start' }} onClick={() => { setInquireTarget(g); setOfferPrice(null); setOfferMsg(''); }}>Özel İlgi / Teklif İlet</button>
                  )}
                </div>
              ))}

              {inquireTarget ? (
                <div className="box stack-s">
                  <h3>{inquireTarget.brandName} {inquireTarget.seriesName} İçin Özel İlgi Teklifi</h3>
                  <Num label="Tahmini teklifin (isteğe bağlı)" unit="TL" value={offerPrice} onChange={setOfferPrice} />
                  <Area label="Mesajın *" value={offerMsg} onChange={setOfferMsg} maxLength={600} placeholder="Aracınızla ilgileniyorum, satmayı düşünürseniz..." />
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn s main"
                      disabled={busy || offerMsg.trim().length < 5}
                      onClick={async () => {
                        setBusy(true);
                        const ok = await s.run(async () => {
                          await api.inquireGarage(inquireTarget.garageId, { offerPrice, message: offerMsg, requestId: garageReqId });
                          setInquireTarget(null);
                          setGarageMatches(await api.requestGarageMatches(garageReqId));
                        }, 'Özel ilgi talebin garaj sahibine iletildi.');
                        setBusy(false);
                        if (!ok) return;
                      }}
                    >
                      {busy ? 'Gönderiliyor…' : 'Teklifi Gönder'}
                    </button>
                    <button type="button" className="btn s line" onClick={() => setInquireTarget(null)}>Vazgeç</button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </Sheet>
      ) : null}
    </section>
  );
}

export function GarageOffersSheet({ vehicle, onClose, onSaved }: { vehicle: GarageVehicle; onClose: () => void; onSaved: () => void }) {
  const s = useStore();
  const f = useLoad(() => api.garageInquiries(vehicle.id), [vehicle.id]);
  const [openToOffers, setOpenToOffers] = useState(Boolean(vehicle.openToOffers));
  const [city, setCity] = useState<number>(vehicle.city ?? 0);
  const [minPrice, setMinPrice] = useState<number | null>(vehicle.minExpectedPrice ?? null);
  const [sf, setSf] = useState(vehicle.offerShareFields ?? { brandSeries: true, year: true, usage: true, region: true });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    await s.run(async () => {
      await api.setGarageOffers(vehicle.id, { openToOffers, city: city || null, minExpectedPrice: minPrice, shareFields: sf });
      onSaved();
      await f.reload(true);
    }, openToOffers ? 'Teklife açık modu kaydedildi (kamuya açık ilan oluşturulmaz).' : 'Teklife açık modu kapatıldı.');
    setSaving(false);
  };

  return (
    <Sheet wide title={`Satılık Değil Ama Teklife Açığım — ${vehicle.nickname || `${vehicle.brandName} ${vehicle.seriesName}`}`} onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <Note icon="shield">
          Bu seçenek varsayılan olarak kapalıdır ve aracını herkese açık ilana <b>dönüştürmez</b>. Adın, telefonun, plakan ve özel belgelerin hiçbir zaman paylaşılmaz. Gerçekten satmaya karar verirsen normal <Link className="link" href="/ilan-ver">ilan verme</Link> akışından geçersin.
        </Note>

        <Check checked={openToOffers} onChange={setOpenToOffers}>
          <b>İzinli alıcı talepleriyle anonim eşleştir ve özel teklif almaya aç</b>
        </Check>

        <div className="box stack-s">
          <p className="b small">Alıcıların Görebileceği Alanlar (Önizleme)</p>
          <Check checked={sf.brandSeries} onChange={(v) => setSf({ ...sf, brandSeries: v })}>Marka ve seri ({vehicle.brandName} {vehicle.seriesName})</Check>
          <Check checked={sf.year} onChange={(v) => setSf({ ...sf, year: v })}>Model yılı ({vehicle.year})</Check>
          <Check checked={sf.usage} onChange={(v) => setSf({ ...sf, usage: v })}>Kullanım / km ({vehicle.usage !== null ? nf.format(vehicle.usage) : 'belirtilmemiş'})</Check>
          <Check checked={sf.region} onChange={(v) => setSf({ ...sf, region: v })}>Genel konum (dar grupta bölge adına toplulaştırılır)</Check>
          <div className="two" style={{ marginTop: 8 }}>
            <Pick label="Bulunduğu il (isteğe bağlı)" value={city ? String(city) : ''} empty="Belirtme" options={PROVINCES_AZ.map((p) => [String(p.code), p.name] as const)} onChange={(v) => setCity(Number(v) || 0)} />
            <Num label="Aklındaki asgari tutar (gizli eşleşme için)" unit="TL" value={minPrice} onChange={setMinPrice} placeholder="Alıcıya gösterilmez" />
          </div>
          <button type="button" className="btn main s" style={{ justifySelf: 'start' }} disabled={saving} onClick={() => void save()}>
            {saving ? 'Kaydediliyor…' : 'Tercihleri Kaydet'}
          </button>
        </div>

        <Loading state={f}>
          {f.data ? (
            <div className="stack-s">
              <p className="b">Şu an bu araca uygun izinli alıcı talebi sayısı: <span className="tag ok">{f.data.matchedBuyerCount} tekil alıcı</span></p>
              <h3>Özel Teklif Kutusu ({f.data.inquiries.length})</h3>
              {f.data.inquiries.length ? (
                f.data.inquiries.map((inq) => (
                  <div key={inq.id} className="box stack-s" style={{ padding: 12 }}>
                    <div className="row between" style={{ gap: 8 }}>
                      <b>{inq.buyerInitials} {inq.offerPrice ? `· ${formatPrice(inq.offerPrice)}` : ''}</b>
                      <span className={`tag ${inq.status === 'kabul' ? 'ok' : inq.status === 'sikayet' ? 'bad' : ''}`}>{inq.status}</span>
                    </div>
                    <p className="small">{inq.message}</p>
                    {inq.status === 'beklemede' ? (
                      <div className="row" style={{ gap: 6 }}>
                        <button type="button" className="btn s main" onClick={() => void s.run(async () => { await api.respondGarageInquiry(vehicle.id, inq.id, 'kabul'); await f.reload(true); }, 'Olumlu yanıt kaydedildi.')}>Kabul Et</button>
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.respondGarageInquiry(vehicle.id, inq.id, 'red'); await f.reload(true); }, 'Teklif reddedildi.')}>Reddet</button>
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.respondGarageInquiry(vehicle.id, inq.id, 'kapat'); await f.reload(true); }, 'Teklif kapatıldı.')}>Kapat</button>
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.respondGarageInquiry(vehicle.id, inq.id, 'sikayet'); await f.reload(true); }, 'Şikâyet kaydedildi.')}>Şikâyet Et</button>
                      </div>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="small soft">Henüz özel teklif gelmedi.</p>
              )}
            </div>
          ) : null}
        </Loading>
      </div>
    </Sheet>
  );
}

// Re-export Text to prevent unused import warning if needed
export { Text };
