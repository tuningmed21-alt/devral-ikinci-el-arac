'use client';
import Link from 'next/link';
import { useState } from 'react';
import { attrsFor, formatAttr, panelSummary, type AttrValue } from '@/domain/attributes';
import { getCategory } from '@/domain/categories';
import { provinceName } from '@/domain/geo';
import { clarity } from '@/domain/rules';
import { formatPrice, nf } from '@/domain/text';
import { SELLER_TYPES, STATUS_LABEL, type Listing } from '@/domain/types';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { AiCompareResponse } from '@/client/types';
import { Member } from './auth';
import { Card, lastPrice } from './card';
import { PollCreatorSheet } from './community-views';
import { CompareCostSection } from './cost-calculator';
import { Ago, Check, Empty, Icon, Loading, Note, Place, Price, useLoad } from './ui';

function Note1({ id, value }: { id: number; value: string }) {
  const s = useStore(); const [v, set] = useState(value); const [saved, setSaved] = useState(value);
  return <input className="in" style={{ minHeight: 42, fontSize: 15 }} aria-label="Notun" placeholder="Kendine not ekle" maxLength={300} value={v} onChange={(e) => set(e.target.value)} onBlur={() => { if (v !== saved) void s.run(() => api.favorite(id, true, v), 'Not kaydedildi.').then((ok) => ok && setSaved(v)); }} />;
}
export const Thumb = ({ l }: { l: Pick<Listing, 'id' | 'photos'> }) => (l.photos[0] ? <img src={l.photos[0].thumb} alt="" loading="lazy" /> : <span className="noimg" />);
function Favs() {
  const s = useStore(); const f = useLoad(() => api.favorites()); const [pollOpen, setPollOpen] = useState(false); const items = f.data?.items.filter((l) => s.favs.has(l.id)) ?? [];
  return <div className="wrap sec stack mid"><h1>Favorilerin</h1><Loading state={f}>{items.length ? <><p className="soft">Fiyatı düşen veya satılan ilanları sana bildiririz. Notlarını yalnız sen görürsün.</p><div>{items.map((l) => { const was = lastPrice(l); return <article className="item" key={l.id}><Link href={`/ilan/${l.id}`} tabIndex={-1} aria-hidden="true"><Thumb l={l} /></Link><div className="stack-s"><div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><div><h3><Link href={`/ilan/${l.id}`}>{l.title}</Link></h3><Price value={l.price} was={was} /></div><button className="round" aria-label="Favorilerden çıkar" onClick={() => s.toggleFav(l.id)}><Icon n="trash" /></button></div>{l.status !== 'yayinda' ? <span className="tag warn" style={{ justifySelf: 'start' }}>{STATUS_LABEL[l.status]}</span> : <Place city={l.city} district={l.district} />}<Note1 id={l.id} value={f.data?.notes[l.id] ?? ''} /></div></article>; })}</div>{items.length > 1 ? <div className="row" style={{ gap: 10 }}><Link className="btn sea" href={`/karsilastir?ids=${items.slice(0, 4).map((l) => l.id).join(',')}`}><Icon n="compare" />İlk {Math.min(4, items.length)} ilanı karşılaştır</Link><button type="button" className="btn line" onClick={() => setPollOpen(true)}><Icon n="share" />Aile &amp; Arkadaş Oylaması Oluştur</button></div> : null}</> : <Empty art="hatch" title="Henüz favorin yok" action={<Link className="btn main" href="/ilanlar">İlanlara bak</Link>}>Beğendiğin ilanda kalbe dokun. Fiyatı düşerse haber veririz.</Empty>}</Loading>{pollOpen ? <PollCreatorSheet candidateListings={items} onClose={() => setPollOpen(false)} /> : null}</div>;
}
export const FavoritesView = () => <Member why="Favorilerin bütün cihazlarında görünsün diye üyeliğinde saklanır."><Favs /></Member>;

function AiCompareBox({ ids }: { ids: number[] }) {
  const [res, setRes] = useState<AiCompareResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async () => {
    if (busy || ids.length < 2) return;
    setBusy(true);
    setErr('');
    try {
      setRes(await api.compareWithAi(ids));
    } catch (e) {
      setErr((e as Error).message || 'Yapay zekâ karşılaştırması şu an yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ai-cmp-box stack" style={{ gap: 14 }}>
      <div className="row between" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className="ai-badge-ic"><Icon n="spark" /></span>
          <div>
            <h2 style={{ fontSize: 19 }}>Hangisini Alayım? — Yapay Zekâ Karar Asistanı</h2>
            <p className="soft small">Yakıt, bakım/parça maliyeti, ikinci el satış hızı ve fiyat avantajını senin için kıyaslasın.</p>
          </div>
        </div>
        <button type="button" className="btn main s" disabled={busy} onClick={() => void run()}>
          <Icon n="spark" />
          {busy ? 'Kıyaslanıyor…' : res ? 'Yeniden Kıyasla' : 'Yapay Zekâ Kıyaslasın'}
        </button>
      </div>
      {err ? <Note kind="bad" icon="warn">{err}</Note> : null}
      {res ? (
        <div className="stack" style={{ gap: 14 }}>
          <div className="ai-review-verdict">
            <strong>{res.ozetKarar}</strong>
          </div>
          <div className="ai-cmp-grid">
            {res.karsilastirma.map((k) => (
              <article key={k.id} className={`ai-cmp-card${res.kazananId === k.id ? ' win' : ''}`}>
                <div className="row between" style={{ gap: 6 }}>
                  <Link href={`/ilan/${k.id}`} className="b">{k.baslik}</Link>
                  {res.kazananId === k.id ? <span className="tag verified">Öne Çıkan</span> : null}
                </div>
                <p className="small"><b>Artı:</b> {k.arti}</p>
                <p className="small"><b>Dikkat:</b> {k.eksi}</p>
                <p className="small soft"><b>Kime uygun:</b> {k.kimIcinUygun}</p>
              </article>
            ))}
          </div>
          <div className="ai-cmp-scenarios">
            <div><small className="soft">Şehir içi &amp; Ekonomi</small><p className="small b">{res.senaryolar.sehirIciVeEkonomi}</p></div>
            <div><small className="soft">Uzun yol &amp; Aile</small><p className="small b">{res.senaryolar.uzunYolVeAile}</p></div>
            <div><small className="soft">İkinci Elde Hızlı Satış</small><p className="small b">{res.senaryolar.hizliIkinciElSatis}</p></div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function CompareView({ ids }: { ids: number[] }) {
  const s = useStore(); const list = (ids.length ? ids : s.compare).slice(0, 4); const [only, setOnly] = useState(false); const [pollOpen, setPollOpen] = useState(false); const f = useLoad(() => api.byIds(list), [list.join(',')]); const items = f.data ?? [];
  const cats = [...new Set(items.map((l) => l.category))]; const attrs = [...new Map(cats.flatMap((c) => attrsFor(c)).map((a) => [a.key, a])).values()].filter((a) => items.some((l) => l.attrs[a.key] !== undefined && l.attrs[a.key] !== ''));
  const rows: [string, (l: Listing) => string][] = [['Fiyat', (l) => formatPrice(l.price)], ['Model yılı', (l) => String(l.year)], ['Kullanım', (l) => (l.usage === null ? '-' : `${nf.format(l.usage)} ${getCategory(l.category)!.usage}`)], ['Marka ve seri', (l) => `${l.brandName} ${l.seriesName}`], ...(items.some((l) => l.modelName) ? [['Model', (l: Listing) => l.modelName ?? '-'] as [string, (l: Listing) => string]] : []), ...attrs.map((a) => [a.label, (l: Listing) => formatAttr(a, l.attrs[a.key] as AttrValue) || '-'] as [string, (l: Listing) => string]), ...(items.some((l) => Object.keys(l.panels).length) ? [['Boya ve değişen', (l: Listing) => panelSummary(l.panels) ?? '-'] as [string, (l: Listing) => string]] : []), ['Kimden', (l) => SELLER_TYPES[l.seller.type]], ['Şeffaflık karnesi', (l) => `${clarity(l).score}/100`], ['Konum', (l) => `${l.district}, ${provinceName(l.city)}`]];
  const table = rows.map(([k, fn]) => { const v = items.map(fn); return { k, v, diff: new Set(v).size > 1 }; }).filter((r) => !only || r.diff);
  return <div className="wrap sec stack" style={{ gap: 20 }}><h1>Karşılaştırma</h1>{!list.length ? <Empty art="suv" title="Karşılaştırılacak ilan seçmedin" action={<Link className="btn main" href="/ilanlar">İlanlara bak</Link>}>İlan sayfasındaki “Karşılaştır” düğmesiyle en fazla 4 taşıtı yan yana getirebilirsin.</Empty> : <Loading state={f}>
    {items.length >= 2 ? <AiCompareBox ids={items.map((x) => x.id)} /> : null}
    <div className="row between"><Check checked={only} onChange={setOnly}>Yalnız farkları göster</Check><div className="row" style={{ gap: 8 }}>{items.length >= 2 ? <button type="button" className="btn s sea" onClick={() => { if (!s.needLogin()) setPollOpen(true); }}><Icon n="share" />Aile &amp; Arkadaşlara Sor</button> : null}{ids.length ? null : <button className="btn s line" onClick={s.clearCompare}>Listeyi temizle</button>}</div></div>
    <div className="scroll"><table className="cmp"><thead><tr><th scope="col"><span className="sr">Özellik</span></th>{items.map((l) => <th scope="col" key={l.id}><div className="stack-s"><Link href={`/ilan/${l.id}`}>{l.photos[0] ? <img src={l.photos[0].thumb} alt="" style={{ aspectRatio: '4/3', objectFit: 'cover', borderRadius: 10, width: '100%', maxWidth: 230 }} /> : <span className="noimg" style={{ display: 'block', aspectRatio: '4/3', borderRadius: 10, width: '100%', maxWidth: 230, background: 'var(--panel)' }} />}</Link><Link href={`/ilan/${l.id}`} className="b">{l.title}</Link>{ids.length ? null : <button className="link small" onClick={() => s.toggleCompare(l.id)}>Çıkar</button>}</div></th>)}</tr></thead><tbody>{table.map((r) => <tr key={r.k} className={r.diff ? 'diff' : ''}><th scope="row">{r.k}</th>{r.v.map((x, i) => <td key={i} className="num">{x}</td>)}</tr>)}</tbody></table></div><p className="small soft">Kırmızı nokta, taşıtlar arasında fark olan satırları gösterir.</p>
    {items.length >= 2 ? <CompareCostSection items={items} /> : null}
  </Loading>}{pollOpen ? <PollCreatorSheet candidateListings={items} onClose={() => setPollOpen(false)} /> : null}</div>;
}
export function RecentRail() { const s = useStore(); const f = useLoad(() => api.byIds(s.recent), [s.recent.join(',')]); return f.data?.length && f.data.length > 2 ? <section className="sec wrap"><div className="head"><div><span className="eyebrow">Kaldığın Yerden</span><h2>Son baktıkların</h2></div></div><div className="rail">{f.data.map((l) => <Card key={l.id} l={l} />)}</div></section> : null; }

function Bell() {
  const s = useStore(); const f = useLoad(() => api.notices());
  const unread = (f.data ?? []).some((n) => !n.read);
  return <div className="wrap sec stack mid"><div className="row between"><h1>Bildirimler</h1>{unread ? <button className="btn s line" onClick={async () => { if (await s.run(() => api.readNotices())) await f.reload(true); }}>Tümünü okundu işaretle</button> : null}</div><Loading state={f}>{f.data?.length ? <ul>{f.data.map((n) => <li key={n.id} className="notice"><i className={n.read ? '' : 'new'} aria-hidden="true" /><div>{n.read ? null : <span className="sr">Yeni: </span>}<p className="b">{n.href ? <Link href={n.href}>{n.title}</Link> : n.title}</p><p className="soft">{n.body}</p><p className="small soft"><Ago at={n.at} /></p></div></li>)}</ul> : <Empty art="sailboat" title="Bildirimin yok">Kayıtlı aramana uygun ilan çıktığında, favorinin fiyatı düştüğünde veya ilanın onaylandığında burada görürsün.</Empty>}</Loading></div>;
}
export const NoticesView = () => <Member why="Bildirimlerini görmek için giriş yap."><Bell /></Member>;
