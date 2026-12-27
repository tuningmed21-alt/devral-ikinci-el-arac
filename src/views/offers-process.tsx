'use client';
/**
 * Faz 3 arayüz bileşenleri:
 * - 02: ListingTradeSheet (Karşılıklı & Üçlü Takas tercihleri, canlı döngüler ve bağımsız onaylar)
 * - 04: SecretBargainSheet (Süreli gizli pazarlık, sabit adım eşleştirme, sıfır tutar sızıntısı)
 * - 19: WaitlistBox ("Görüşme sürüyor" durumu ve kaporasız "Satılmazsa sıradaki benim" bekleme sırası)
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { ListingTradeResponse, SecretBargainResponse, WaitlistStatusResponse } from '@/client/types';
import { CATEGORIES } from '@/domain/categories';
import { PROVINCES_AZ } from '@/domain/geo';
import { formatPrice, nf } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { Check, Icon, Loading, Note, Num, Sheet, Text, useLoad } from './ui';

export function ListingTradeSheet({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const s = useStore();
  const f = useLoad<ListingTradeResponse>(() => api.listingTrade(listing.id), [listing.id]);
  const [init, setInit] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [cats, setCats] = useState<string[]>([]);
  const [brandsText, setBrandsText] = useState('');
  const [seriesText, setSeriesText] = useState('');
  const [yearMin, setYearMin] = useState<number | null>(null);
  const [kmMax, setKmMax] = useState<number | null>(null);
  const [cities, setCities] = useState<number[]>([]);
  const [maxCashPay, setMaxCashPay] = useState<number | null>(0);
  const [minCashReceive, setMinCashReceive] = useState<number | null>(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!f.data || init) return;
    const p = f.data.preference;
    setEnabled(p.enabled);
    setCats(p.acceptedCategories);
    setBrandsText(p.acceptedBrands.join(', '));
    setSeriesText(p.acceptedSeries.join(', '));
    setYearMin(p.yearMin);
    setKmMax(p.kmMax);
    setCities(p.cities);
    setMaxCashPay(p.maxCashPay);
    setMinCashReceive(p.minCashReceive);
    setInit(true);
  }, [f.data, init]);

  const splitList = (raw: string) => raw.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

  const savePrefs = async () => {
    setSaving(true);
    await s.run(async () => {
      await api.saveListingTrade(listing.id, {
        enabled,
        acceptedCategories: cats,
        acceptedBrands: splitList(brandsText),
        acceptedSeries: splitList(seriesText),
        yearMin,
        kmMax,
        cities,
        maxCashPay: maxCashPay ?? 0,
        minCashReceive: minCashReceive ?? 0,
      });
      await f.reload(true);
    }, 'Takas tercihlerin kaydedildi.');
    setSaving(false);
  };

  return (
    <Sheet wide title={`Akıllı İkili ve Üçlü Takas — #${listing.id}`} onClose={onClose}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 18 }}>
            <Note icon="shield">{f.data.disclaimer}</Note>

            <section className="box stack-s">
              <Check checked={enabled} onChange={setEnabled}><b>Takasa açık — karşılıklı (2’li) ve üçlü (3’lü) eşleşmelere katıl</b></Check>
              <div className="stack-s">
                <p className="small b">Kabul edilen kategoriler (boş bırakırsan hepsi kabul)</p>
                <div className="brands">
                  {CATEGORIES.slice(0, 12).map((c) => (
                    <button
                      key={c.slug}
                      type="button"
                      className={`chip${cats.includes(c.slug) ? ' on' : ''}`}
                      onClick={() => setCats((cur) => (cur.includes(c.slug) ? cur.filter((x) => x !== c.slug) : [...cur, c.slug]))}
                    >
                      {c.short}
                    </button>
                  ))}
                </div>
              </div>
              <div className="two">
                <Text label="İstediğin markalar (virgülle, boş = fark etmez)" value={brandsText} onChange={setBrandsText} placeholder="Örn: fiat, renault, volkswagen" />
                <Text label="İstediğin seriler (virgülle, boş = fark etmez)" value={seriesText} onChange={setSeriesText} placeholder="Örn: egea, clio, golf" />
                <Num label="En düşük model yılı" plain value={yearMin} onChange={setYearMin} placeholder="Örn. 2018" />
                <Num label="En fazla km" unit="km" value={kmMax} onChange={setKmMax} placeholder="Örn. 150.000" />
                <Num label="Üstüne ödeyebileceğin en fazla fark" unit="TL" value={maxCashPay} onChange={setMaxCashPay} />
                <Num label="Üstüne almak istediğin en az fark" unit="TL" value={minCashReceive} onChange={setMinCashReceive} />
              </div>
              <div className="stack-s">
                <p className="small b">Tercih edilen iller (boş = tüm Türkiye)</p>
                <div className="brands">
                  {[34, 6, 35, 21, 7, 16, 1, 27].map((code) => {
                    const p = PROVINCES_AZ.find((x) => x.code === code);
                    if (!p) return null;
                    return (
                      <button
                        key={code}
                        type="button"
                        className={`chip${cities.includes(code) ? ' on' : ''}`}
                        onClick={() => setCities((cur) => (cur.includes(code) ? cur.filter((x) => x !== code) : [...cur, code]))}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="button" className="btn main s" style={{ justifySelf: 'start' }} disabled={saving} onClick={() => void savePrefs()}>
                {saving ? 'Kaydediliyor…' : 'Takas Koşullarını Kaydet'}
              </button>
            </section>

            <section className="stack-s">
              <h3>Canlı İkili ve Üçlü Takas Eşleşmeleri ({f.data.matches.length})</h3>
              {f.data.matches.length ? (
                f.data.matches.map((m) => (
                  <div key={m.cycleKey} className="box stack-s" style={{ padding: 14 }}>
                    <div className="row between" style={{ gap: 8 }}>
                      <span className={`tag ${m.kind === 'uclu' ? 'ok' : ''}`}>{m.kind === 'uclu' ? 'Üçlü Kapalı Döngü (3 Araç)' : 'Karşılıklı İkili Takas'}</span>
                      <span className="small soft num">Net nakit dengesi: {formatPrice(m.balancedSum)}</span>
                    </div>
                    <ul className="ticks small">
                      {m.legs.map((leg) => (
                        <li key={`${leg.give.id}-${leg.receive.id}`}>
                          <span>
                            <b>{leg.give.title}</b> ({formatPrice(leg.give.price)}) → <b>{leg.receive.title}</b> ({formatPrice(leg.receive.price)})
                            {' · '}
                            {leg.cashDelta === 0 ? 'Başabaş' : leg.cashDelta > 0 ? `+${formatPrice(leg.cashDelta)} ödeme` : `${formatPrice(Math.abs(leg.cashDelta))} nakit alım`}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="btn s sea"
                      style={{ justifySelf: 'start' }}
                      onClick={() => void s.run(async () => {
                        await api.proposeTrade(m.kind, m.legs.map((x) => x.give.id));
                        await f.reload(true);
                      }, 'Takas teklifi tüm taraflara gönderildi.')}
                    >
                      Takas Teklifi Başlat
                    </button>
                  </div>
                ))
              ) : (
                <p className="small soft">Şu an tüm tarafların koşullarını karşılıklı sağlayan canlı takas döngüsü bulunmuyor.</p>
              )}
            </section>

            {f.data.proposals.length ? (
              <section className="stack-s">
                <h3>Takas Tekliflerin ({f.data.proposals.length})</h3>
                {f.data.proposals.map((pr) => {
                  const myLeg = pr.legs.find((x) => x.mine);
                  return (
                    <div key={pr.id} className="box stack-s" style={{ padding: 14 }}>
                      <div className="row between" style={{ gap: 8 }}>
                        <b>#{pr.id} · {pr.kind === 'uclu' ? 'Üçlü Takas' : 'İkili Takas'}</b>
                        <span className={`tag ${pr.status === 'onaylandi' ? 'ok' : ['reddedildi', 'gecersiz', 'iptal'].includes(pr.status) ? 'warn' : ''}`}>{pr.status}</span>
                      </div>
                      <ul className="ticks small">
                        {pr.legs.map((leg, i) => (
                          <li key={i}>
                            <span>
                              {leg.mine ? <b>Sen: </b> : 'Katılımcı: '}
                              {leg.giveTitle} → {leg.receiveTitle} ({leg.cashDelta === 0 ? 'farksız' : leg.cashDelta > 0 ? `+${formatPrice(leg.cashDelta)} ödeme` : `${formatPrice(Math.abs(leg.cashDelta))} alım`}) · <i>{leg.decision}</i>
                            </span>
                          </li>
                        ))}
                      </ul>
                      {pr.status === 'beklemede' && myLeg?.decision === 'beklemede' ? (
                        <div className="row" style={{ gap: 8 }}>
                          <button type="button" className="btn s main" onClick={() => void s.run(async () => { await api.decideTrade(pr.id, 'kabul'); await f.reload(true); }, 'Onayın kaydedildi.')}>Kabul Et</button>
                          <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.decideTrade(pr.id, 'red'); await f.reload(true); }, 'Teklif reddedildi.')}>Reddet</button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ) : null}
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}

export function SecretBargainSheet({
  threadId,
  role,
  onClose,
  onChanged,
}: {
  threadId: string;
  role: 'alici' | 'satici';
  onClose: () => void;
  onChanged?: () => void;
}) {
  const s = useStore();
  const f = useLoad<SecretBargainResponse>(() => api.threadBargain(threadId), [threadId]);
  const [amount, setAmount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const runAction = async (fn: () => Promise<SecretBargainResponse>, okMsg?: string) => {
    setBusy(true);
    await s.run(async () => {
      await fn();
      await f.reload(true);
      onChanged?.();
    }, okMsg);
    setBusy(false);
  };

  const b = f.data?.bargain;

  return (
    <Sheet title="Gizli Pazarlık (Çift Taraflı Kapalı Teklif)" onClose={onClose}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 16 }}>
            <Note icon="shield">
              {f.data.disclosure} Adım aralığı: <b className="num">{formatPrice(f.data.stepSize)}</b>. Kalan 24 saatlik tur hakkı: <b>{f.data.attemptsLeft}</b>.
            </Note>

            {!b || ['uyusmadi', 'iptal', 'reddedildi', 'suresi_doldu', 'onaylandi'].includes(b.status) ? (
              <div className="stack-s">
                {b?.status === 'uyusmadi' ? <Note kind="warn" icon="info">Önceki turda ortak fiyat bulunamadı. Hiçbir tutar karşı tarafa gösterilmedi.</Note> : null}
                {b?.status === 'onaylandi' && b.proposedPrice ? <Note kind="ok" icon="check">Önceki turda <b className="num">{formatPrice(b.proposedPrice)}</b> iki tarafça onaylandı (bağlayıcı olmayan ön mutabakat).</Note> : null}
                {b?.status === 'suresi_doldu' ? <Note icon="info">Önceki pazarlık turunun süresi doldu.</Note> : null}
                {b?.status === 'iptal' ? <Note icon="info">Önceki pazarlık turu geri çekildi veya ilan fiyatı değişti.</Note> : null}
                <button
                  type="button"
                  className="btn main block"
                  disabled={busy || f.data.attemptsLeft <= 0}
                  onClick={() => void runAction(() => api.startBargain(threadId), 'Gizli pazarlık turu başlatıldı.')}
                >
                  <Icon n="shield" /> Yeni Gizli Pazarlık Turu Başlat
                </button>
              </div>
            ) : null}

            {b?.status === 'acik' ? (
              <div className="box stack-s">
                <p className="b">Tur #{b.roundNo} · İlan fiyatı: <span className="num">{formatPrice(b.listingPriceSnapshot)}</span></p>
                <p className="small soft">
                  {b.iSubmitted ? 'Sen gizli tutarını girdin. ' : 'Henüz tutar girmedin. '}
                  {b.otherSubmitted ? 'Karşı taraf da tutarını girdi.' : 'Karşı tarafın girişi bekleniyor.'}
                </p>
                <Num
                  label={role === 'alici' ? 'Ödeyebileceğin EN YÜKSEK tutar (tam sayı TL)' : 'Kabul edeceğin EN DÜŞÜK tutar (tam sayı TL)'}
                  unit="TL"
                  value={amount}
                  onChange={setAmount}
                  placeholder="Örn. 960.000"
                />
                <div className="row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn main grow"
                    disabled={busy || !amount || amount < 1000}
                    onClick={() => void runAction(() => api.submitBargain(threadId, amount!), 'Gizli tutarın şifreli olarak kaydedildi.')}
                  >
                    {b.iSubmitted ? 'Gizli Tutarımı Güncelle' : 'Gizli Tutarımı Gönder'}
                  </button>
                  <button
                    type="button"
                    className="btn line"
                    disabled={busy}
                    onClick={() => void runAction(() => api.withdrawBargain(threadId), 'Pazarlık geri çekildi.')}
                  >
                    Geri Çek
                  </button>
                </div>
              </div>
            ) : null}

            {b?.status === 'eslesti' && b.proposedPrice ? (
              <div className="box stack-s">
                <p className="small soft">İki tarafın aralığına uyan bağlayıcı olmayan ortak fiyat önerisi:</p>
                <p className="big num">{formatPrice(b.proposedPrice)}</p>
                <p className="small soft">
                  Senin onayın: <b>{b.iApproved ? 'Onayladın' : 'Bekliyor'}</b> · Karşı taraf: <b>{b.otherApproved ? 'Onayladı' : 'Bekliyor'}</b>
                </p>
                {!b.iApproved ? (
                  <div className="row" style={{ gap: 8 }}>
                    <button type="button" className="btn main grow" disabled={busy} onClick={() => void runAction(() => api.approveBargain(threadId, true), 'Öneriyi onayladın.')}>Öneriyi Onayla</button>
                    <button type="button" className="btn line" disabled={busy} onClick={() => void runAction(() => api.approveBargain(threadId, false), 'Öneri reddedildi.')}>Reddet</button>
                  </div>
                ) : (
                  <Note kind="ok" icon="check">Onayın kaydedildi; karşı taraf da onaylayınca sohbete ön mutabakat notu eklenir.</Note>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}

export function WaitlistBox({ listing }: { listing: Listing }) {
  const s = useStore();
  const router = useRouter();
  const f = useLoad<WaitlistStatusResponse>(() => api.waitlistStatus(listing.id), [listing.id]);
  const [busy, setBusy] = useState(false);

  const d = f.data;
  if (!d || d.listingStatus !== 'yayinda') return null;

  // Görüşme sürüyor değilse ve kimse sırada değilse satıcıya sadece küçük kontrol göster, alıcıyı kalabalık etme
  if (!d.isOwner && d.dealStage !== 'gorusme_suruyor' && !d.myStatus) return null;

  return (
    <div className="box stack-s" style={{ padding: 13 }} aria-label="Görüşme durumu ve bekleme sırası">
      <div className="row between" style={{ gap: 8 }}>
        <span className={`tag ${d.dealStage === 'gorusme_suruyor' ? 'warn' : 'ok'}`}>
          {d.dealStage === 'gorusme_suruyor' ? 'Görüşme sürüyor' : 'Görüşmeye açık'}
        </span>
        <span className="small soft num">{nf.format(d.queueCount)} kişi sırada</span>
      </div>

      {d.isOwner ? (
        <div className="stack-s">
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn s line"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await s.run(async () => {
                  await api.setDealStage(listing.id, d.dealStage === 'gorusme_suruyor' ? 'acik' : 'gorusme_suruyor');
                  await f.reload(true);
                }, d.dealStage === 'gorusme_suruyor' ? 'Görüşme durumu “Açık” yapıldı.' : 'İlan “Görüşme sürüyor” olarak işaretlendi.');
                setBusy(false);
              }}
            >
              {d.dealStage === 'gorusme_suruyor' ? 'Görüşmeyi Açığa Al' : '“Görüşme Sürüyor” İşaretle'}
            </button>
            {d.queueCount > 0 ? (
              <button
                type="button"
                className="btn s sea"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await s.run(async () => {
                    const r = await api.advanceWaitlist(listing.id);
                    s.toast(r.message);
                    await f.reload(true);
                  });
                  setBusy(false);
                }}
              >
                Sıradaki Alıcıyı Çağır
              </button>
            ) : null}
          </div>
          <p className="small soft">Satılmazsa tek dokunuşla sıradaki tek alıcıya bildirim gönderebilirsin; diğer alıcıların bilgileri paylaşılmaz.</p>
        </div>
      ) : (
        <div className="stack-s">
          {d.myStatus === 'cagrildi' ? (
            <>
              <Note kind="ok" icon="bell">
                <b>Sıra sende!</b> Önceki görüşme sonuçlanmadı. {d.respondUntil ? `${new Date(d.respondUntil).toLocaleString('tr-TR')} tarihine kadar yanıt verebilirsin.` : `${d.respondWindowHours} saat yanıt süren var.`}
              </Note>
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn s main"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await s.run(async () => {
                      const r = await api.respondWaitlist(listing.id, 'ilgileniyor');
                      await f.reload(true);
                      if (r.threadId) router.push(`/mesajlar?g=${r.threadId}`);
                    }, 'Satıcıya bildirildi, görüşme açıldı.');
                    setBusy(false);
                  }}
                >
                  İlgileniyorum
                </button>
                <button
                  type="button"
                  className="btn s line"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await s.run(async () => {
                      await api.respondWaitlist(listing.id, 'vazgecti');
                      await f.reload(true);
                    }, 'Sıradan ayrıldın, sonraki alıcıya geçildi.');
                    setBusy(false);
                  }}
                >
                  Vazgeçtim
                </button>
              </div>
            </>
          ) : d.myStatus === 'sirada' || d.myStatus === 'ilgileniyor' ? (
            <div className="row between" style={{ gap: 8 }}>
              <span className="small b">
                {d.myStatus === 'ilgileniyor' ? 'Çağrıya olumlu döndün.' : `Bekleme sırasındasın · Sıran: #${d.myPosition}`}
              </span>
              <button
                type="button"
                className="btn s line"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await s.run(async () => {
                    await api.leaveWaitlist(listing.id);
                    await f.reload(true);
                  }, 'Bekleme sırasından ayrıldın.');
                  setBusy(false);
                }}
              >
                Sıradan Çık
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn s sea"
              disabled={busy}
              onClick={async () => {
                if (s.needLogin()) return;
                setBusy(true);
                await s.run(async () => {
                  const r = await api.joinWaitlist(listing.id);
                  s.toast(`Sıraya eklendin (#${r.position}). Kapora gerekmez.`);
                  await f.reload(true);
                });
                setBusy(false);
              }}
            >
              <Icon n="bell" /> Satılmazsa Sıradaki Benim (Kaporasız)
            </button>
          )}
          <p className="small soft">{d.disclaimer}</p>
        </div>
      )}
    </div>
  );
}

// unused link safeguard
export { Link };
