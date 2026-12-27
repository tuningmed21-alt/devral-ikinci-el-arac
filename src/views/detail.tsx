'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { attrsFor, formatAttr, getAttr, optLabel, PANELS, PANEL_STATES, panelSummary, usageLabel, type AttrValue } from '@/domain/attributes';
import { getCategory, REALM_NAMES } from '@/domain/categories';
import { provinceName } from '@/domain/geo';
import { RATING_LABELS } from '@/domain/price';
import { checklist, clarity, SAFETY_TIPS } from '@/domain/rules';
import { formatDate, formatPrice, nf } from '@/domain/text';
import { REPORT_REASONS, SELLER_TYPES, STATUS_LABEL, type Listing, type PriceRating, type Valuation } from '@/domain/types';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { DetailData, ListingAiReview } from '@/client/types';
import { Card, lastPrice } from './card';
import { MonthlyCostCalculator } from './cost-calculator';
import { OwnerQaSection, PhotoPinAskSheet, PublicPhotoPinsSection } from './community-views';
import { WaitlistBox } from './offers-process';
import { PublicPassportSummarySection } from './passport-views';
import { PromoVideoSheet } from './promo-video';
import { Scheme, SchemeKey } from './scheme';
import { listingToShareInput, SocialSharePanel, SocialShareSheet } from './social-share';
import { Ago, Area, Check, Icon, Note, Pick, Place, Sheet } from './ui';

/** Boydan boya film şeridi: telefonda tek tek, geniş ekranda yan yana; kırpma yok denecek kadar az */
function Gallery({ l, isOwner }: { l: Listing; isOwner: boolean }) {
  const [i, set] = useState(0); const [full, setFull] = useState(false); const [pinOpen, setPinOpen] = useState(false); const ref = useRef<HTMLUListElement>(null); const n = l.photos.length; const s = useStore(); const on = s.favs.has(l.id);
  const go = (k: number) => { const e = ref.current; const t = e?.children[(k + n) % n] as HTMLElement | undefined; if (e && t) e.scrollTo({ left: t.offsetLeft - parseFloat(getComputedStyle(e).scrollPaddingInlineStart || '0'), behavior: 'smooth' }); };
  const mark = () => { const e = ref.current!; const end = e.scrollLeft + e.clientWidth >= e.scrollWidth - 4; const ks = [...e.children] as HTMLElement[]; set(end && e.scrollLeft > 4 ? n - 1 : ks.reduce((b, c, k) => (Math.abs(c.offsetLeft - e.scrollLeft) < Math.abs(ks[b]!.offsetLeft - e.scrollLeft) ? k : b), 0)); };
  if (!n) return <div className="wrap" style={{ paddingTop: 20 }}><Note icon="camera">Bu ilanda fotoğraf yok.</Note></div>;
  return (
    <div className="gal" onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); } }}>
      <ul ref={ref} tabIndex={0} aria-label="Fotoğraflar" onScroll={mark}>{l.photos.map((p, k) => <li key={p.id}><img src={p.url} alt={p.alt || `${l.title}, ${k + 1}. fotoğraf`} width={1200} height={900} loading={k > 1 ? 'lazy' : 'eager'} fetchPriority={k ? 'auto' : 'high'} onClick={() => setFull(true)} /></li>)}</ul>
      <button className="heart" aria-pressed={on} aria-label={on ? 'Favorilerden çıkar' : 'Favorilere ekle'} onClick={() => s.toggleFav(l.id)}><Icon n="heart" /></button>
      <div className="wrap strip">
        {n > 1 ? <div className="thumbs">{l.photos.map((p, k) => <button key={p.id} aria-label={`${k + 1}. fotoğraf`} aria-current={k === i || undefined} onClick={() => go(k)}><img src={p.thumb} alt="" loading="lazy" width={800} height={600} /></button>)}</div> : <span />}
        <div className="row" style={{ gap: 8 }}>
          {!isOwner && l.status === 'yayinda' ? <button type="button" className="btn s line" onClick={() => { if (!s.needLogin()) setPinOpen(true); }}><Icon n="pin" />Bu Noktayı Sor</button> : null}
          {n > 1 ? <><span className="no num">{i + 1} / {n}</span><button className="round arrow" aria-label="Önceki fotoğraf" onClick={() => go(i - 1)}><Icon n="left" /></button><button className="round arrow" aria-label="Sonraki fotoğraf" onClick={() => go(i + 1)}><Icon n="right" /></button></> : null}
        </div>
      </div>
      {pinOpen && l.photos[i] ? <PhotoPinAskSheet listingId={l.id} photo={l.photos[i]!} onClose={() => setPinOpen(false)} /> : null}
      {full ? <div className="lightbox" role="dialog" aria-modal="true" aria-label="Fotoğraflar" onClick={() => setFull(false)} onKeyDown={(e) => { if (e.key === 'Escape') setFull(false); }}><button className="round" aria-label="Kapat" autoFocus><Icon n="x" /></button><div>{l.photos.map((p) => <img key={p.id} src={p.url} alt={p.alt} />)}</div></div> : null}
    </div>
  );
}

/** Hesaba giren ilanlar; telefonda da okunabilsin diye tablo yerine satır */
export const Comparables = ({ v }: { v: Valuation }) => <ul className="comps">{v.comparables.map((c) => <li key={c.id}><span><Link className="link" href={`/ilan/${c.id}`}>{c.title}</Link><small className="soft num">{c.year}{c.usage === null ? '' : `, kullanım ${nf.format(c.usage)}`}</small></span><b className="num nowrap">{formatPrice(c.price)}</b></li>)}</ul>;
export function PriceBlock({ rating }: { rating: PriceRating }) {
  if (rating.level === 0) return <Note icon="gauge">{rating.reason}</Note>;
  const v = rating.valuation; const pos = Math.max(4, Math.min(96, 50 + rating.diff * 200)); const pct = Math.round(Math.abs(rating.diff) * 100);
  return (
    <div className="stack">
      <div className="gauge"><div className="row between"><b>{RATING_LABELS[rating.level]}</b><span className="soft small num">{pct < 1 ? 'Emsal ortasıyla aynı' : `Emsal ortasının %${pct} ${rating.diff < 0 ? 'altında' : 'üstünde'}`}</span></div>
        <div className="scale" role="img" aria-label={`${RATING_LABELS[rating.level]}. Beklenen aralık ${formatPrice(v.low)} ile ${formatPrice(v.high)}`}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k === rating.level ? 'on' : ''} />)}<b style={{ left: `${pos}%` }} /></div><div className="ends"><span>Daha ucuz</span><span className="num">Beklenen: {formatPrice(v.low)} - {formatPrice(v.high)}</span><span>Daha pahalı</span></div></div>
      {rating.level === 1 ? <Note kind="warn" icon="warn">Bu fiyat benzerlerinin çok altında. İyi bir fırsat olabilir, ama dolandırıcılar da düşük fiyat kullanır. Taşıtı görmeden para gönderme.</Note> : null}
      <details className="fold"><summary>{v.count} benzer ilana göre hesaplandı<Icon n="down" /></summary><Comparables v={v} /><p className="small soft" style={{ marginTop: 10 }}>Sitedeki aynı serinin yakın yıllardaki ilanlarını yıl ve kullanım farkına göre eşitleyip ortancasını alıyoruz. Bu bir ekspertiz değildir, satıcı fiyatı kendisi belirler.</p></details>
    </div>
  );
}
function Ring({ score }: { score: number }) { const c = 2 * Math.PI * 28; return <svg className="ring" viewBox="0 0 66 66" role="img" aria-label={`Yüzde ${score}`}><circle cx="33" cy="33" r="28" stroke="var(--mist)" /><circle cx="33" cy="33" r="28" stroke={score >= 75 ? 'var(--ok)' : score >= 50 ? '#e0a020' : 'var(--cone)'} strokeDasharray={`${(c * score) / 100} ${c}`} strokeLinecap="round" transform="rotate(-90 33 33)" /><text x="33" y="39">{score}</text></svg>; }

function Report({ id, onClose }: { id: number; onClose: () => void }) {
  const s = useStore(); const [why, setWhy] = useState(''); const [body, setBody] = useState('');
  return <Sheet title="İlanı bildir" onClose={onClose} footer={<button className="btn main block" disabled={!why} onClick={async () => { if (await s.run(() => api.openCase({ kind: 'sikayet', listingId: id, subject: why, body }), 'Bildirimin ulaştı. İnceleyip gereğini yapacağız.')) onClose(); }}>Gönder</button>}><div className="stack"><Pick label="Neden" value={why} onChange={setWhy} options={REPORT_REASONS} /><Area label="Eklemek istediğin" value={body} onChange={setBody} maxLength={2000} hint="Zorunlu değil. Kendi kimlik veya kart bilgini yazma." /><p className="small soft">Kişilik hakkı ya da telif gibi yasal bir başvuru için <Link className="link" href="/hukuka-aykiri-icerik">hukuka aykırı içerik formunu</Link> kullan.</p></div></Sheet>;
}
const READY = ['Merhaba, taşıt hâlâ satılık mı?', 'Hafta sonu görebilir miyim?', 'Uzaktan canlı görüntülü araç incelemesi yapabilir miyiz?', 'Gizli pazarlık başlatabilir miyiz?', 'Takas düşünür müsün?'];
function MessageSheet({ l, onClose }: { l: Listing; onClose: () => void }) {
  const s = useStore(); const router = useRouter(); const [body, set] = useState(READY[0]!); const [busy, setBusy] = useState(false);
  return <Sheet title={`${l.seller.dealer?.name ?? l.seller.name} için mesaj`} onClose={onClose} footer={<button className="btn main block" disabled={busy || body.trim().length < 2} onClick={async () => { setBusy(true); let id = ''; const ok = await s.run(async () => { id = (await api.startThread(l.id, body)).id; }); setBusy(false); if (ok) router.push(`/mesajlar?g=${id}`); }}><Icon n="send" />Gönder</button>}>
    <div className="stack"><div className="brands">{READY.map((r) => <button key={r} className={`chip${r === body ? ' on' : ''}`} onClick={() => set(r)}>{r}</button>)}</div><Area label="Mesajın" value={body} onChange={set} maxLength={2000} /><Note icon="shield">{SAFETY_TIPS[0]}</Note></div></Sheet>;
}
function Checklist({ category }: { category: string }) {
  const [done, set] = useState<string[]>([]);
  return <div className="stack">{checklist(category).map((g) => <fieldset key={g.title} className="stack-s"><legend className="b" style={{ marginBottom: 8 }}>{g.title}</legend>{g.items.map((x) => <Check key={x} checked={done.includes(x)} onChange={(v) => set(v ? [...done, x] : done.filter((y) => y !== x))}>{x}</Check>)}</fieldset>)}</div>;
}

function AiListingReviewBox({ listingId }: { listingId: number }) {
  const [review, setReview] = useState<ListingAiReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const analyze = async () => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      setReview(await api.analyzeListing(listingId));
    } catch (e) {
      setErr((e as Error).message || 'Yapay zekâ özeti şu an alınamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="block ai-review-box">
      <div className="row between" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className="ai-badge-ic"><Icon n="gauge" /></span>
          <div>
            <h2>Ekspertiz ve emsal değerlendirmesi</h2>
            <p className="soft small">Fiyatı emsallerle, kilometreyi yaşıyla ve açıklamadaki teknik bilgileri karşılaştırır.</p>
          </div>
        </div>
        {!review ? (
          <button type="button" className="btn main s" disabled={busy} onClick={() => void analyze()}>
            {busy ? 'İnceleniyor…' : 'Değerlendirmeyi çalıştır'}
          </button>
        ) : null}
      </div>

      {err ? <Note kind="bad" icon="warn">{err}</Note> : null}

      {review ? (
        <div className="stack" style={{ marginTop: 14, gap: 14 }}>
          <div className="ai-review-verdict">
            <strong>{review.kararBaslik}</strong>
            <p>{review.fiyatYorumu}</p>
          </div>
          <div className="two">
            <div className="ai-review-col ok">
              <h3>Öne Çıkan Artılar</h3>
              <ul className="ticks small">
                {review.artilar.map((a) => <li key={a}><Icon n="check" className="y" /><span>{a}</span></li>)}
              </ul>
            </div>
            <div className="ai-review-col warn">
              <h3>Dikkat Edilmesi Gerekenler</h3>
              <ul className="ticks small">
                {review.dikkatEdilecekler.map((d) => <li key={d}><Icon n="warn" className="n" /><span>{d}</span></li>)}
              </ul>
            </div>
          </div>
          <div className="ai-review-qs">
            <h3>Satıcıyı Aradığında Mutlaka Sorman Gereken 3 Soru</h3>
            <ol>
              {review.saticiyaSorular.map((q) => <li key={q}>{q}</li>)}
            </ol>
          </div>
          <p className="small soft">Bu özet ilan verilerine dayalı yapay zekâ yorumudur; fiziksel TSE oto ekspertizi yerine geçmez.</p>
        </div>
      ) : null}
    </section>
  );
}

export function DetailView({ data }: { data: DetailData }) {
  const { listing: l, rating, similar, isOwner } = data; const s = useStore(); const c = getCategory(l.category)!; const [sheet, setSheet] = useState<'bildir' | 'mesaj' | 'liste' | 'video' | 'paylas' | null>(null); const [phone, setPhone] = useState<{ phone: string | null; tel?: string; note?: string } | null>(null);
  const { seen, needLogin, run } = s; const live = l.status === 'yayinda';
  useEffect(() => { seen(l.id); if (live) api.view(l.id).catch(() => {}); document.body.classList.add('has-contact'); return () => document.body.classList.remove('has-contact'); }, [l.id, live, seen]);
  const attrs = attrsFor(l.category); const val = (k: string) => formatAttr(getAttr(k)!, l.attrs[k] as AttrValue);
  const keys: [string, string][] = [['Model yılı', String(l.year)], ...(l.usage !== null ? [[usageLabel(l.category) ?? 'Kullanım', `${nf.format(l.usage)} ${c.usage}`] as [string, string]] : []), ...(['boy', 'yakit', 'vites', 'menzil', 'yatak', 'motor_hacmi', 'kapasite', 'kadro', 'jant', 'guc'] as const).filter((k) => l.attrs[k] !== undefined && attrs.some((a) => a.key === k)).map((k) => [getAttr(k)!.label, val(k)] as [string, string])].slice(0, 6) as [string, string][];
  const spec = attrs.filter((a) => a.type !== 'multi' && a.type !== 'bool' && l.attrs[a.key] !== undefined && l.attrs[a.key] !== ''); const equip = attrs.filter((a) => a.type === 'multi').flatMap((a) => ((l.attrs[a.key] as string[] | undefined) ?? []).map((v) => optLabel(a, v))); const flags = attrs.filter((a) => a.type === 'bool' && l.attrs[a.key]);
  const card = clarity(l); const was = lastPrice(l); const panels = panelSummary(l.panels); const missing = PANELS.filter(([k]) => !l.panels[k]).length;
  const share = () => setSheet('paylas');
  const reveal = () => run(async () => setPhone(await api.phone(l.id)));
  return (
    <><Gallery l={l} isOwner={isOwner} />
    <div className="wrap detail">
      <header className="full lead"><ol className="crumbs"><li><Link href={`/ilanlar/${c.realm}`}>{REALM_NAMES[c.realm]}</Link></li><li><Link href={`/ilanlar/${c.slug}`}>{c.name}</Link></li><li><Link href={`/ilanlar/${c.slug}/${l.brand}`}>{l.brandName}</Link></li><li><Link href={`/ilanlar/${c.slug}/${l.brand}/${l.series}`}>{l.seriesName}</Link></li></ol>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          {l.isUrgent && live ? <span className="tag urgent"><Icon n="bolt" />Acil satılık</span> : null}
          {live && l.merits?.map((m) => (
            <span key={m.key} className={`merit-badge ${m.key}`} title={m.detail}>
              <i className="merit-dot" aria-hidden="true" />
              <b>{m.label}</b>
              <small>{m.detail}</small>
            </span>
          ))}
          {l.dealStage === 'gorusme_suruyor' && live ? <span className="tag warn">Görüşme sürüyor</span> : null}
        </div>
        <h1 style={{ marginTop: 8 }}>{l.title}</h1>
        <p className="soft"><Place city={l.city} district={l.district} />{l.publishedAt ? <>, <Ago at={l.publishedAt} /> yayımlandı</> : null}</p>
        {!live ? <div style={{ marginTop: 14 }}><Note kind="warn" icon="info">{l.status === 'satildi' ? 'Bu taşıt satıldı.' : `Bu ilan herkese açık değil. Durumu: ${STATUS_LABEL[l.status]}.`}</Note></div> : null}</header>
      <dl className="figures full">{keys.slice(0, 4).map(([k, v]) => <div key={k}><dd className="num">{v}</dd><dt>{k}</dt></div>)}</dl>
      <div className="story">
        <div className="only-phone">{Offer()}</div>
        <section className="block"><h2>Açıklama</h2><p className="prose">{l.description}</p></section>
        <section className="block"><h2>Bilgiler</h2><dl className="spec"><div><dt>Marka</dt><dd>{l.brandName}</dd></div><div><dt>Seri</dt><dd>{l.seriesName}</dd></div>{l.modelName ? <div><dt>Model</dt><dd>{l.modelName}</dd></div> : null}{spec.map((a) => <div key={a.key}><dt>{a.label}</dt><dd>{val(a.key)}</dd></div>)}{flags.map((a) => <div key={a.key}><dt>{a.label}</dt><dd>Evet</dd></div>)}</dl></section>
        {equip.length ? <section className="block"><h2>Donanım</h2><ul className="equip">{equip.map((e) => <li key={e}><Icon n="check" />{e}</li>)}</ul></section> : null}
        {c.panels ? <section className="block"><h2>Boya ve değişen</h2>{panels ? <div className="scheme"><Scheme value={l.panels} /><div className="stack"><p style={{ fontSize: 19 }} className="b">{panels}</p><ul className="ticks">{PANELS.filter(([k]) => l.panels[k] && l.panels[k] !== 'orijinal').map(([k, name]) => <li key={k}>{name}: {PANEL_STATES.find(([x]) => x === l.panels[k])?.[1].toLocaleLowerCase('tr-TR')}</li>)}</ul>{missing ? <p className="soft small">{missing} parça belirtilmemiş.</p> : null}<SchemeKey /><p className="soft small">Satıcının beyanıdır, ekspertizle doğrulat.</p></div></div> : <Note>Satıcı boya ve değişen bilgisini doldurmamış. Mesajla sorabilirsin.</Note>}</section> : null}
        <section className="block"><h2>Fiyat değerlendirmesi</h2><PriceBlock rating={rating} /></section>
        <section className="block"><MonthlyCostCalculator category={l.category} fuelAttr={l.attrs.yakit} compact /></section>
        {live ? <AiListingReviewBox listingId={l.id} /> : null}
        <PublicPassportSummarySection listingId={l.id} />
        <PublicPhotoPinsSection listing={l} />
        <OwnerQaSection listing={l} />
        {live ? <section className="block"><SocialSharePanel compact item={listingToShareInput(l)} title="Bu ilanı sosyal ağlarda paylaş" /></section> : null}
        <section className="block"><h2>Değişiklik geçmişi</h2><ul className="line">{l.publishedAt ? <li><b>{formatDate(l.publishedAt)}</b><span>İlan yayımlandı{l.changes.find((x) => x.field === 'price') ? `, fiyat ${formatPrice(l.changes.find((x) => x.field === 'price')!.from)}` : ''}</span></li> : null}{l.changes.map((x, i) => <li key={i}><b>{formatDate(x.at)}</b><span className="num">{x.field === 'price' ? `Fiyat ${formatPrice(x.from)} iken ${formatPrice(x.to)} oldu` : `${usageLabel(l.category)} ${nf.format(x.from)} iken ${nf.format(x.to)} olarak düzeltildi`}</span></li>)}</ul></section>
        <section className="block"><div className="score"><Ring score={card.score} /><div><h2>Şeffaflık karnesi</h2><p className="soft">İlanın ne kadar açık bilgi verdiğini gösterir, taşıtın durumunu ölçmez.</p></div></div><ul className="ticks">{card.items.map((x) => <li key={x.text}><Icon n={x.ok ? 'check' : 'x'} className={x.ok ? 'y' : 'n'} /><span className={x.ok ? '' : 'soft'}>{x.text}<span className="sr">{x.ok ? ': tamam' : ': eksik'}</span></span></li>)}</ul></section>
      </div>
      <aside className="asidebox"><div className="only-desk">{Offer()}</div>
        <div className="aside-card stack"><div className="seller"><span className="avatar" aria-hidden="true">{(l.seller.dealer?.name ?? l.seller.name).replace(/[^\p{L} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toLocaleUpperCase('tr-TR')}</span><div><p className="b">{l.seller.dealer ? <Link href={`/galeri/${l.seller.dealer.slug}`} className="link">{l.seller.dealer.name}</Link> : l.seller.name}</p><p className="soft small">{SELLER_TYPES[l.seller.type]}, üyelik {new Date(l.seller.since).getFullYear()}</p></div></div>
          <ul className="ticks">{l.seller.dealer ? <li><Icon n="shield" className="y" />Yetki belgesi: {l.seller.dealer.licenseNo}</li> : null}<li><Icon n={l.seller.phoneVerified ? 'check' : 'info'} className={l.seller.phoneVerified ? 'y' : 'n'} />{l.seller.phoneVerified ? 'Telefonu doğrulandı' : 'Platform içi güvenli mesajlaşma aktif'}</li>{l.verification === 'dogrulandi' ? <li><Icon n="shield" className="y" />İlan yetkisi EİDS ile doğrulandı</li> : null}</ul></div>
        <div className="aside-card stack-s"><h3>Güvende kal</h3><ul className="ticks small">{SAFETY_TIPS.slice(0, 3).map((t) => <li key={t}><Icon n="warn" className="n" />{t}</li>)}</ul><button className="btn s line" style={{ marginTop: 6 }} onClick={() => setSheet('liste')}><Icon n="list" />Bakarken neye dikkat etmeli?</button></div>
        <div className="row between small soft num" style={{ paddingInline: 4 }}><span>İlan no: {l.id} · {nf.format(l.views)} görüntüleme</span><button className="link" onClick={() => setSheet('bildir')}>İlanı bildir</button></div></aside>
      {similar.length ? <section className="full stack" style={{ marginTop: 12 }}><div className="head" style={{ marginBottom: 4 }}><div><span className="eyebrow">Önerilenler</span><h2>Benzer taşıtlar</h2></div></div><div className="rail">{similar.map((x) => <Card key={x.id} l={x} />)}</div></section> : null}
      <div className="contact only-phone">{Actions()}</div>
      {sheet === 'bildir' ? <Report id={l.id} onClose={() => setSheet(null)} /> : null}{sheet === 'mesaj' ? <MessageSheet l={l} onClose={() => setSheet(null)} /> : null}{sheet === 'liste' ? <Sheet title="Görmeye giderken" onClose={() => setSheet(null)} footer={<button className="btn block" onClick={() => window.print()}><Icon n="print" />Yazdır</button>}><Checklist category={l.category} /></Sheet> : null}{sheet === 'video' ? <PromoVideoSheet listing={l} onClose={() => setSheet(null)} /> : null}{sheet === 'paylas' ? <SocialShareSheet item={listingToShareInput(l)} onClose={() => setSheet(null)} /> : null}
    </div></>
  );
  function Actions() {
    if (isOwner) return <><Link className="btn sea" href={`/ilan-ver?id=${l.id}`}>İlanı düzenle</Link>{live && l.photos.length > 0 ? <button type="button" className="btn main" onClick={() => setSheet('video')}><Icon n="camera" />Tanıtım videosu</button> : null}</>; if (!live) return <Link className="btn" href={`/ilanlar/${c.slug}/${l.brand}`}>Benzer ilanlara bak</Link>;
    return <>{phone ? phone.phone ? <a className="btn sea num" href={`tel:${phone.tel}`}><Icon n="phone" />{phone.phone}</a> : <span className="small" style={{ flex: 1 }}>{phone.note}</span> : <button className="btn sea" onClick={reveal}><Icon n="phone" />Numarayı göster</button>}<button className="btn main" onClick={() => { if (!needLogin()) setSheet('mesaj'); }}><Icon n="chat" />Mesaj yaz</button></>;
  }
  function Offer() {
    const on = s.favs.has(l.id); const cmp = s.compare.includes(l.id);
    return <div className="offer stack"><div><p className="big">{formatPrice(l.price)}</p>{was && was !== l.price ? <p className={was > l.price ? 'drop' : 'soft'}>{was > l.price ? `${formatPrice(was - l.price)} indi` : `${formatPrice(l.price - was)} arttı`}, önceki {formatPrice(was)}</p> : null}</div>
      {rating.level ? <p className="row" style={{ gap: 8 }}><Icon n="gauge" /><b>{rating.label}</b></p> : null}{!l.publishedAt ? <p className="soft small">Henüz yayımlanmadı</p> : null}{c.eids && l.attrs.serh === 'yok' ? <p className="soft small">Rehin veya haciz yok (satıcı beyanı)</p> : null}
      <div className="acts only-desk">{Actions()}</div>
      {live ? <WaitlistBox listing={l} /> : null}
      <div className="tools"><button onClick={() => s.toggleFav(l.id)} aria-pressed={on}><Icon n="heart" />{on ? 'Favoride' : 'Favori'}</button><button onClick={() => s.toggleCompare(l.id)} aria-pressed={cmp}><Icon n="compare" />{cmp ? 'Eklendi' : 'Karşılaştır'}</button><button onClick={share}><Icon n="share" />Paylaş</button><button onClick={() => window.print()}><Icon n="print" />Yazdır</button></div></div>;
  }
}
export const detailTitle = (l: Listing) => `${l.title}, ${l.year}, ${formatPrice(l.price)} - ${provinceName(l.city)}`;
