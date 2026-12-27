'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { CATEGORIES, getCategory } from '@/domain/categories';
import { DEFAULT_MONETIZATION } from '@/domain/monetization';
import { panelSummary } from '@/domain/attributes';
import { formatDate, formatPhone, formatPlate, formatPrice, nf } from '@/domain/text';
import { STATUS_LABEL, type BuyerRequest } from '@/domain/types';
import { emptyQuery, queryHref } from '@/domain/query';
import { provinceName } from '@/domain/geo';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { AdminCase, AdminListing, AdminSettings, InvitePrefill } from '@/client/types';
import { Member } from './auth';
import { facts } from './card';
import { Ago, Area, Check, CityPick, Icon, Loading, Note, Num, Pick, Sheet, Text, useLoad } from './ui';
import { CategoryPick, noVehicle, VehicleFields, type Vehicle } from './vehicle';

const safeExternalUrl = (value: string) => {
  try { const u = new URL(value); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
};
const dmText = (name: string, vehicle: string, url: string) => `Merhaba${name ? ` ${name}` : ''}, ${vehicle || 'aracın'} için NeyeBinsem.com'da ücretsiz ilan vermek ister misin? Bilgileri önceden doldurduk; yalnızca kontrol edip onaylaman yeterli: ${url}\nİstemiyorsan linkteki “İlgilenmiyorum” düğmesine basabilirsin.\nDestek: ${new URL('/destek', url).href}`;

const requestHref = (r: BuyerRequest) => queryHref({
  ...emptyQuery(),
  realm: r.category ? null : r.realm,
  category: r.category || null,
  brands: r.brand ? [r.brand] : [],
  series: r.series ? [r.series] : [],
  ranges: {
    ...(r.yearMin !== null || r.yearMax !== null ? { yıl: [r.yearMin, r.yearMax] as [number | null, number | null] } : {}),
    ...(r.budgetMax !== null ? { fiyat: [null, r.budgetMax] as [number | null, number | null] } : {}),
    ...(r.kmMax !== null ? { km: [null, r.kmMax] as [number | null, number | null] } : {}),
  },
  enums: {
    ...(r.fuel ? { yakit: [r.fuel] } : {}),
    ...(r.gear ? { vites: [r.gear] } : {}),
  },
  cities: r.city ? [r.city] : [],
  districts: r.district ? [r.district] : [],
});

function Invites() {
  const s = useStore();
  const list = useLoad(() => api.admin.invites());
  const [v, setV] = useState<Vehicle>(noVehicle);
  const [price, setPrice] = useState<number | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const [city, setCity] = useState(0); const [district, setDistrict] = useState('');
  const [name, setName] = useState(''); const [src, setSrc] = useState(''); const [note, setNote] = useState('');
  const [made, setMade] = useState<{ url: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = (t: string) => { void navigator.clipboard.writeText(t).then(() => s.toast('Panoya kopyalandı.')); };
  const vehicleLabel = (f: InvitePrefill) => [f.year, f.brandName, f.seriesName].filter(Boolean).join(' ');
  const create = async () => {
    setBusy(true);
    const prefill: InvitePrefill = { category: v.category, brand: v.brand, series: v.series, brandName: v.brandName, seriesName: v.seriesName, year: v.year, price, usage, city, district };
    await s.run(async () => {
      const r = await api.admin.createInvite({ sourceUrl: src, contactName: name, note, prefill });
      setMade({ url: r.url, text: dmText(name, vehicleLabel(prefill), r.url) });
      setV(noVehicle); setPrice(null); setUsage(null); setName(''); setSrc(''); setNote('');
      await list.reload(true);
    }, 'Davet linki hazır.');
    setBusy(false);
  };
  const label = { gonderildi: 'Gönderildi', acildi: 'Açıldı', yayinlandi: 'Yayınlandı', reddetti: 'İstemedi' } as const;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <Note icon="shield">İlan sahibine kişisel link gönderilir. İlan yalnız sahibi kendi hesabıyla onay verip yayınlarsa sitede görünür; “İlgilenmiyorum” diyenlere tekrar yazılmaz. Fotoğrafları sahibi kendisi yükler.</Note>
      <section className="box stack">
        <h2>Yeni davet oluştur</h2>
        <div className="two">
          <Text label="Satıcının adı (isteğe bağlı)" value={name} onChange={setName} maxLength={120} />
          <Text label="Facebook ilan linki (kayıt için)" value={src} onChange={setSrc} maxLength={500} />
        </div>
        <CategoryPick value={v.category} onChange={(c) => setV({ ...noVehicle, category: c })} />
        {v.category ? <VehicleFields value={v} model={false} onChange={setV} /> : null}
        <div className="two">
          <Num label="Fiyat" unit="TL" value={price} onChange={setPrice} />
          <Num label="Kullanım" unit={v.category ? (getCategory(v.category)?.usage || 'km') : 'km'} value={usage} onChange={setUsage} />
          <CityPick city={city} district={district} onChange={(c, d) => { setCity(c); setDistrict(d); }} />
          <Text full label="İç not" value={note} onChange={setNote} maxLength={1000} />
        </div>
        <button className="btn main" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => void create()}><Icon n="send" />Davet linki oluştur</button>
        {made ? (
          <div className="note ok" style={{ display: 'grid', gap: 10 }}>
            <b>Hazır mesaj (satıcıya Messenger/WhatsApp’tan tek tek gönder):</b>
            <p className="prose small">{made.text}</p>
            <div className="row"><button className="btn s main" onClick={() => copy(made.text)}>Mesajı kopyala</button><button className="btn s line" onClick={() => copy(made.url)}>Yalnız linki kopyala</button></div>
          </div>
        ) : null}
      </section>
      <section className="stack">
        <h2>Davetler</h2>
        <Loading state={list}>
          {list.data?.length ? list.data.map((x) => (
            <article key={x.id} className="box stack-s">
              <div className="row between"><h3>{x.contactName || 'Adsız satıcı'} · {vehicleLabel(x.prefill) || getCategory(x.prefill.category ?? '')?.short || 'Taşıt'}</h3><span className={`tag ${x.status === 'yayinlandi' ? 'ok' : x.status === 'reddetti' ? 'bad' : x.status === 'acildi' ? 'warn' : ''}`}>{label[x.status]}</span></div>
              <p className="small soft"><Ago at={x.createdAt} />{x.openedAt ? ' · link açıldı' : ''}{x.sourceUrl && safeExternalUrl(x.sourceUrl) ? <> · <a className="link" href={safeExternalUrl(x.sourceUrl)} target="_blank" rel="noreferrer">kaynak</a></> : null}{x.listingId ? <> · <Link className="link" href={`/ilan/${x.listingId}`}>{x.listingTitle || 'ilan'}</Link></> : null}</p>
              <div className="row">
                <button className="btn s line" onClick={() => copy(dmText(x.contactName, vehicleLabel(x.prefill), `${location.origin}/davet/${x.token}`))}>Mesajı kopyala</button>
                {!x.listingId ? <button className="btn s bad" onClick={() => void s.run(async () => { await api.admin.deleteInvite(x.id); await list.reload(true); }, 'Davet silindi.')}>Sil</button> : null}
              </div>
            </article>
          )) : <p className="soft">Henüz davet yok.</p>}
        </Loading>
      </section>
    </div>
  );
}

const TABS = [
  ['ozet', 'Özet'],
  ['veri', 'Veri ve Talepler'],
  ['davetler', 'Satıcı Davetleri'],
  ['ilanlar', 'İlanlar'],
  ['uyeler', 'Üyeler'],
  ['isletmeler', 'Galeriler'],
  ['basvurular', 'Başvurular'],
  ['katalog', 'Marka ve model'],
  ['ayarlar', 'Ayarlar'],
  ['kayitlar', 'Kayıtlar'],
] as const;
type Tab = (typeof TABS)[number][0];

function Ask({ title, text, label = 'Gerekçe', ok, bad, optional, onClose, onOk, extra }: { title: string; text?: string; label?: string; ok: string; bad?: boolean; optional?: boolean; onClose: () => void; onOk: (v: string) => Promise<boolean>; extra?: ReactNode }) {
  const [v, set] = useState(''); const [busy, setBusy] = useState(false);
  return <Sheet title={title} onClose={onClose} footer={<><button className="btn line" onClick={onClose}>Vazgeç</button><button className={`btn grow ${bad ? 'bad' : 'main'}`} disabled={busy || (!optional && v.trim().length < 5)} onClick={async () => { setBusy(true); if (await onOk(v)) onClose(); setBusy(false); }}>{ok}</button></>}><div className="stack">{text ? <p>{text}</p> : null}<Area label={label} value={v} onChange={set} maxLength={500} />{extra}</div></Sheet>;
}

function Summary() {
  const f = useLoad(() => api.admin.summary()); const d = f.data; const max = Math.max(1, ...(d?.days.map((x) => x.listings) ?? [1]));
  const stat = (n: number, l: string, tab: string, hot = false) => <Link href={`/yonetim?bolum=${tab}`} className={`stat${hot && n ? ' hot' : ''}`}><b className="num">{nf.format(n)}</b><span className="soft">{l}</span></Link>;
  return (
    <Loading state={f}>
      {d ? (
        <div className="stack" style={{ gap: 26 }}>
          <div className="stats">
            {stat(d.queue, 'inceleme bekliyor', 'ilanlar', true)}
            {stat(d.requests, 'açık alıcı talebi', 'veri', true)}
            {stat(d.dealers, 'galeri başvurusu', 'isletmeler', true)}
            {stat(d.legal, 'yasal başvuru', 'basvurular', true)}
            {stat(d.reports, 'ilan şikâyeti', 'basvurular', true)}
            {stat(d.support, 'destek isteği', 'basvurular')}
            {stat(d.live, 'yayında ilan', 'ilanlar')}
            {stat(d.users, 'aktif üye', 'uyeler')}
          </div>
          {d.warnings.length ? <section className="stack"><h2>Yapılandırma durumu</h2>{d.warnings.map((w) => <Note key={w} kind="warn" icon="warn">{w}</Note>)}</section> : null}
          <section className="stack"><h2>Son 14 günde yeni ilan</h2><div className="bars" role="img" aria-label="Günlere göre yeni ilan sayısı">{d.days.map((x) => <div key={x.day}><span className="num">{x.listings || ''}</span><i style={{ height: `${(x.listings / max) * 100}%` }} />{Number(x.day.slice(8))}</div>)}</div></section>
        </div>
      ) : null}
    </Loading>
  );
}

function InsightsAndRequests() {
  const s = useStore();
  const ins = useLoad(() => api.admin.insights());
  const [st, setSt] = useState<'acik' | 'eslesti' | 'kapandi' | 'hepsi'>('acik');
  const reqs = useLoad(() => api.admin.requests(st), [st]);
  const d = ins.data;
  const setStatus = (id: number, status: 'acik' | 'eslesti' | 'kapandi') => s.run(async () => { await api.admin.updateRequest(id, status); await Promise.all([reqs.reload(true), ins.reload(true)]); }, 'Talep durumu güncellendi.');

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="box stack">
        <div className="row between">
          <div>
            <h2>A’dan Z’ye Veri Dışa Aktarım</h2>
            <p className="soft small">Toplanan tüm ilan, alıcı talebi, arama trendi, değerleme ve üye verilerini tek tıkla indir.</p>
          </div>
        </div>
        <div className="export-bar">
          <a className="btn main s" href={api.admin.exportDataUrl('hepsi')} download>Tüm Veriler (JSON)</a>
          <a className="btn sea s" href={api.admin.exportDataUrl('talepler')} download>Alıcı Talepleri (CSV)</a>
          <a className="btn line s" href={api.admin.exportDataUrl('aramalar')} download>Arama Trendleri (CSV)</a>
          <a className="btn line s" href={api.admin.exportDataUrl('ilanlar')} download>İlanlar (CSV)</a>
        </div>
      </section>

      <Loading state={ins}>
        {d ? (
          <>
            <div className="stats">
              <div className="stat"><b className="num">{nf.format(d.totals.searches30d)}</b><span className="soft">arama (30 gün)</span></div>
              <div className={`stat${d.totals.zeroSearches30d ? ' hot' : ''}`}><b className="num">{nf.format(d.totals.zeroSearches30d)}</b><span className="soft">karşılanmayan arama</span></div>
              <div className={`stat${d.totals.openRequests ? ' hot' : ''}`}><b className="num">{nf.format(d.totals.openRequests)}</b><span className="soft">açık alıcı talebi</span></div>
              <div className="stat"><b className="num">{nf.format(d.totals.valuations30d)}</b><span className="soft">değerleme sorgusu</span></div>
              <div className="stat"><b className="num">{nf.format(d.totals.advisor30d)}</b><span className="soft">öneri sihirbazı</span></div>
              <div className="stat"><b className="num">{nf.format((d.totals.events30d.phone ?? 0) + (d.totals.events30d.message ?? 0))}</b><span className="soft">telefon + mesaj dönüşüm</span></div>
            </div>

            <div className="two">
              <section className="box stack-s">
                <h3>En çok aranan markalar (30 gün)</h3>
                {d.topBrands.length ? (
                  <ul className="comps">{d.topBrands.map((x) => <li key={x.key}><span>{x.key}</span><b className="num">{nf.format(x.n)}</b></li>)}</ul>
                ) : <p className="soft small">Henüz arama verisi yok.</p>}
              </section>
              <section className="box stack-s">
                <h3>Aranıp bulunamayan fırsatlar (0 sonuç)</h3>
                {d.unmetDemand.length ? (
                  <ul className="comps">{d.unmetDemand.map((x, idx) => <li key={idx}><span>{x.q || [getCategory(x.category)?.short, x.brand].filter(Boolean).join(' · ') || 'Genel'}</span><b className="num">{nf.format(x.n)}</b></li>)}</ul>
                ) : <p className="soft small">Sıfır sonuçlu arama kaydı yok.</p>}
              </section>
            </div>

            <div className="two">
              <section className="box stack-s">
                <h3>İl bazlı talep yoğunluğu</h3>
                {d.topCities.length ? (
                  <ul className="comps">{d.topCities.map((x) => <li key={x.city}><span>{provinceName(x.city)}</span><b className="num">{nf.format(x.n)}</b></li>)}</ul>
                ) : <p className="soft small">Henüz il bazlı arama yok.</p>}
              </section>
              <section className="box stack-s">
                <h3>Değerlemede en çok sorgulananlar</h3>
                {d.topValuations.length ? (
                  <ul className="comps">{d.topValuations.map((x, idx) => <li key={idx}><span>{x.brand} {x.series} <small className="soft">ort. {x.avgYear}</small></span><b className="num">{nf.format(x.n)}</b></li>)}</ul>
                ) : <p className="soft small">Henüz değerleme kaydı yok.</p>}
              </section>
            </div>
          </>
        ) : null}
      </Loading>

      <section className="stack">
        <div className="row between">
          <h2>Alıcı Taşıt Talepleri</h2>
          <div className="brands">
            {([['acik', 'Açık'], ['eslesti', 'Eşleşti'], ['kapandi', 'Kapandı'], ['hepsi', 'Hepsi']] as const).map(([k, l]) => (
              <button key={k} className="chip" aria-pressed={st === k} onClick={() => setSt(k)}>{l}</button>
            ))}
          </div>
        </div>
        <Loading state={reqs}>
          {reqs.data?.length ? reqs.data.map((r) => (
            <article key={r.id} className="box stack-s">
              <div className="row between">
                <h3>#{r.id} · {getCategory(r.category)?.short ?? r.category} {[r.brandName, r.seriesName].filter(Boolean).join(' ')}</h3>
                <span className={`tag ${r.status === 'acik' ? 'warn' : r.status === 'eslesti' ? 'ok' : ''}`}>{r.status === 'acik' ? 'Açık' : r.status === 'eslesti' ? 'Eşleşti' : 'Kapandı'}</span>
              </div>
              <p className="small num">
                {r.budgetMax ? <><b>Bütçe:</b> en çok {formatPrice(r.budgetMax)} · </> : null}
                {r.yearMin || r.yearMax ? <><b>Yıl:</b> {r.yearMin ?? '-'} – {r.yearMax ?? '-'} · </> : null}
                {r.kmMax ? <><b>Kullanım:</b> maks {nf.format(r.kmMax)} · </> : null}
                {r.city ? <>{r.district ? `${r.district}, ` : ''}{provinceName(r.city)}</> : 'Tüm Türkiye'}
              </p>
              {r.notes ? <p className="prose small">{r.notes}</p> : null}
              <p className="small soft num">
                <b>{r.contactName}</b>
                {r.contactPhone ? <> · <a className="link" href={`tel:${r.contactPhone}`}>{formatPhone(r.contactPhone)}</a></> : null}
                {r.contactEmail ? <> · <a className="link" href={`mailto:${r.contactEmail}`}>{r.contactEmail}</a></> : null}
                {' · '}<Ago at={r.createdAt} />
              </p>
              <div className="row">
                <a className="btn s sea" href={requestHref(r)} target="_blank" rel="noreferrer">Uygun ilanları gör</a>
                {r.status !== 'eslesti' ? <button className="btn s main" onClick={() => void setStatus(r.id, 'eslesti')}>Eşleşti işaretle</button> : null}
                {r.status !== 'kapandi' ? <button className="btn s line" onClick={() => void setStatus(r.id, 'kapandi')}>Kapat</button> : null}
                {r.status !== 'acik' ? <button className="btn s" onClick={() => void setStatus(r.id, 'acik')}>Yeniden aç</button> : null}
              </div>
            </article>
          )) : <p className="soft">Bu durumda alıcı talebi yok.</p>}
        </Loading>
      </section>
    </div>
  );
}

function Listings() {
  const s = useStore(); const [st, setSt] = useState('incelemede'); const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [page, setPage] = useState(1); const f = useLoad(() => api.admin.listings(st, term, page), [st, term, page]); const [no, setNo] = useState<{ x: AdminListing; remove: boolean } | null>(null);
  return <div className="stack"><form className="row" onSubmit={(e) => { e.preventDefault(); setPage(1); setTerm(q); }}><div style={{ width: 210 }}><Pick label="Durum" empty={null} value={st} onChange={(v) => { setSt(v); setPage(1); }} options={[...Object.entries(STATUS_LABEL), ['hepsi', 'Hepsi']]} /></div><div className="grow"><Text label="İlan no, başlık veya e-posta" value={q} onChange={setQ} /></div><button className="btn" style={{ alignSelf: 'end' }}>Ara</button></form>
    <Loading state={f}>{f.data?.length ? f.data.map((x) => { const l = x.listing; const odd = x.market && (l.price < x.market * 0.6 || l.price > x.market * 1.7); return <article key={l.id} className="box stack"><div className="row" style={{ gap: 8 }}>{l.photos.slice(0, 6).map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.thumb} alt="" style={{ width: 112, aspectRatio: '4/3', objectFit: 'cover', borderRadius: 8 }} loading="lazy" /></a>)}</div>
      <div><h3><Link href={`/ilan/${l.id}`}>{l.title}</Link></h3><p className="num"><b>{formatPrice(l.price)}</b> <span className="soft">{facts(l).join(', ')}, {provinceName(l.city)}</span></p></div>
      <p className="prose small" style={{ maxHeight: 140, overflow: 'auto' }}>{l.description}</p>
      <div className="row"><span className={`tag ${l.verification === 'dogrulandi' ? 'ok' : l.verification === 'beklemede' ? 'warn' : ''}`}>{{ dogrulandi: 'EİDS doğrulandı', beklemede: 'EİDS beklemede', gerekmez: 'EİDS gerekmez', ornek: 'Kayıt' }[l.verification]}</span>{l.plate ? <span className="tag num">{formatPlate(l.plate)}</span> : null}{panelSummary(l.panels) ? <span className="tag">{panelSummary(l.panels)}</span> : null}{odd ? <span className="tag warn">Emsal ortası {formatPrice(x.market!)}</span> : null}{x.openCases ? <span className="tag bad">{x.openCases} açık şikâyet</span> : null}<span className="small soft num">{x.email}{x.phone ? `, ${formatPhone(x.phone)}` : ''}</span></div>{l.rejectReason ? <p className="small soft">Gerekçe: {l.rejectReason}</p> : null}
      <div className="row">{l.status === 'incelemede' ? <button className="btn main s" onClick={() => void s.run(async () => { await api.admin.approve(l.id); await f.reload(true); }, 'İlan yayına alındı.')}><Icon n="check" />Onayla</button> : null}{!['reddedildi', 'kaldirildi', 'taslak'].includes(l.status) ? <button className="btn s" onClick={() => setNo({ x, remove: false })}>Düzeltme iste</button> : null}{l.status !== 'kaldirildi' ? <button className="btn s bad" onClick={() => setNo({ x, remove: true })}>Kaldır</button> : null}</div></article>; }) : <p className="soft">Bu durumda ilan yok.</p>}
      <div className="row between"><button className="btn s line" disabled={page < 2} onClick={() => setPage(page - 1)}>Önceki</button><button className="btn s line" disabled={(f.data?.length ?? 0) < 30} onClick={() => setPage(page + 1)}>Sonraki</button></div></Loading>
    {no ? <Ask title={no.remove ? 'İlanı kaldır' : 'Düzeltme iste'} text={no.x.listing.title} ok={no.remove ? 'Kaldır' : 'Gönder'} bad={no.remove} label="Satıcıya gidecek gerekçe" onClose={() => setNo(null)} onOk={(r) => s.run(async () => { await api.admin.reject(no.x.listing.id, r, no.remove); await f.reload(true); }, 'Satıcıya bildirildi.')} /> : null}</div>;
}

function Users() {
  const s = useStore(); const [q, setQ] = useState(''); const [t, setT] = useState(''); const f = useLoad(() => api.admin.users(t), [t]); const [ask, setAsk] = useState<string | null>(null); const act = (id: string, a: string, r = '') => s.run(async () => { await api.admin.userAction(id, a, r); await f.reload(true); }, 'Kaydedildi.');
  return <div className="stack"><form className="row" onSubmit={(e) => { e.preventDefault(); setT(q); }}><div className="grow"><Text label="Ad, e-posta veya telefon" value={q} onChange={setQ} /></div><button className="btn" style={{ alignSelf: 'end' }}>Ara</button></form><Loading state={f}><div className="scroll"><table><thead><tr><th>Üye</th><th>Doğrulama</th><th>İlan</th><th>Üyelik</th><th>İşlem</th></tr></thead><tbody>{f.data?.map((u) => <tr key={u.id}><td><b>{u.name}</b> {u.hasGoogle ? <span className="tag ok">Google</span> : null}<br /><span className="small soft">{u.email}<br />{u.phone ? formatPhone(u.phone) : ''}</span></td><td className="small">{[u.emailVerified && 'e-posta', u.phoneVerified && 'telefon', u.identityVerified && 'kimlik'].filter(Boolean).join(', ') || 'yok'}</td><td className="num">{u.live}</td><td className="small">{formatDate(u.createdAt)}<br />{{ user: 'Üye', moderator: 'Moderatör', admin: 'Yönetici' }[u.role]}{u.status === 'suspended' ? <span className="tag bad">Askıda</span> : null}</td><td><div className="row">{u.role === 'admin' ? null : <>{u.status === 'suspended' ? <button className="btn s" onClick={() => void act(u.id, 'ac')}>Aç</button> : <button className="btn s bad" onClick={() => setAsk(u.id)}>Askıya al</button>}{s.user?.role === 'admin' ? <button className="btn s line" onClick={() => void act(u.id, u.role === 'moderator' ? 'uye' : 'moderator')}>{u.role === 'moderator' ? 'Moderatörlükten çıkar' : 'Moderatör yap'}</button> : null}</>}</div></td></tr>)}</tbody></table></div></Loading>{ask ? <Ask title="Üyeliği askıya al" text="Üyenin oturumları kapanır, ilanları durdurulur." ok="Askıya al" bad onClose={() => setAsk(null)} onOk={(r) => act(ask, 'askiya-al', r)} /> : null}</div>;
}

function Dealers() {
  const s = useStore(); const f = useLoad(() => api.admin.dealers()); const [ask, setAsk] = useState<{ id: string; a: 'reddet' | 'askiya-al' } | null>(null); const act = (id: string, a: string, n = '') => s.run(async () => { await api.admin.dealerAction(id, a, n); await f.reload(true); }, 'Kaydedildi.');
  return <div className="stack"><Note icon="shield">Onaylamadan önce yetki belgesini Bakanlığın İkinci El Motorlu Kara Taşıtı Ticareti Bilgi Sistemi üzerinden kontrol et.</Note><Loading state={f}>{f.data?.length ? f.data.map((d) => <article key={d.id} className="box stack-s"><div className="row between"><h3>{d.tradeName}</h3><span className={`tag ${d.status === 'onayli' ? 'ok' : d.status === 'beklemede' ? 'warn' : 'bad'}`}>{{ beklemede: 'Bekliyor', onayli: 'Onaylı', reddedildi: 'Geri gönderildi', askida: 'Askıda' }[d.status]}</span></div><p>{d.legalName}</p><p className="small soft num">Yetki belgesi {d.licenseNo}, vergi no {d.taxNo}, {d.address}, {d.district}/{provinceName(d.city)}, {formatPhone(d.phone)}, {d.email}</p><p className="small soft">Son belge kontrolü: {d.licenseCheckedAt ? formatDate(d.licenseCheckedAt) : 'yapılmadı'}</p><div className="row">{d.status !== 'onayli' ? <button className="btn s main" onClick={() => void act(d.id, 'onayla')}>Belgeyi kontrol ettim, onayla</button> : <><button className="btn s" onClick={() => void act(d.id, 'kontrol')}>Belge bugün kontrol edildi</button><button className="btn s bad" onClick={() => setAsk({ id: d.id, a: 'askiya-al' })}>Askıya al</button></>}{d.status === 'beklemede' ? <button className="btn s" onClick={() => setAsk({ id: d.id, a: 'reddet' })}>Geri gönder</button> : null}</div></article>) : <p className="soft">Başvuru yok.</p>}</Loading>{ask ? <Ask title={ask.a === 'reddet' ? 'Başvuruyu geri gönder' : 'Galeriyi askıya al'} ok="Kaydet" bad onClose={() => setAsk(null)} onOk={(n) => act(ask.id, ask.a, n)} /> : null}</div>;
}

const hoursLeft = (at: string, h: number) => Math.floor(h - (Date.now() - Date.parse(at)) / 3600_000);
function Cases() {
  const s = useStore(); const [k, set] = useState<'yasal' | 'sikayet' | 'destek'>('yasal'); const f = useLoad(() => api.admin.cases(k), [k]); const [ask, setAsk] = useState<AdminCase | null>(null); const [reply, setReply] = useState(true);
  return <div className="stack"><div className="brands">{([['yasal', 'Yasal'], ['sikayet', 'İlan şikâyetleri'], ['destek', 'Destek']] as const).map(([x, l]) => <button key={x} className="chip" aria-pressed={k === x} onClick={() => set(x)}>{l}</button>)}</div>{k === 'yasal' ? <Note kind="warn" icon="warn">Mahkeme veya kurum kararıyla gelen erişim engelleme ve kaldırma talepleri en geç 4 saat içinde yerine getirilmeli.</Note> : null}<Loading state={f}>{f.data?.length ? f.data.map((c) => { const h = hoursLeft(c.at, 24); return <article key={c.id} className="box stack-s"><div className="row between"><h3>{c.subject}</h3><span className={`tag ${c.status === 'kapandi' ? '' : k === 'yasal' && h < 0 ? 'bad' : 'warn'}`}>{{ acik: 'Açık', islemde: 'İşlemde', kapandi: 'Kapandı' }[c.status]}</span></div><p className="small soft">No {c.id}, <Ago at={c.at} />, {c.name || 'adsız'}{c.email ? `, ${c.email}` : ''}{c.phone ? `, ${c.phone}` : ''}</p>{c.listingId ? <p><Link className="link" href={`/ilan/${c.listingId}`}>{c.listingTitle}</Link>{c.listingStatus ? ` (${STATUS_LABEL[c.listingStatus as keyof typeof STATUS_LABEL]})` : ''}</p> : null}{c.url ? <p className="small soft" style={{ overflowWrap: 'anywhere' }}>{c.url}</p> : null}{c.body ? <p className="prose">{c.body}</p> : null}{c.resolution ? <p className="small"><b>Sonuç:</b> {c.resolution}</p> : null}{c.status !== 'kapandi' ? <div className="row">{c.status === 'acik' ? <button className="btn s" onClick={() => void s.run(async () => { await api.admin.updateCase(c.id, 'islemde', '', false); await f.reload(true); })}>İşleme al</button> : null}<button className="btn s main" onClick={() => setAsk(c)}>Sonuçlandır</button></div> : null}</article>; }) : <p className="soft">Bekleyen başvuru yok.</p>}</Loading>{ask ? <Ask title="Başvuruyu sonuçlandır" label="Sonuç" ok="Kapat" onClose={() => setAsk(null)} extra={ask.email ? <Check checked={reply} onChange={setReply}>Sonucu başvurana e-posta ile gönder</Check> : null} onOk={(r) => s.run(async () => { await api.admin.updateCase(ask.id, 'kapandi', r, reply && !!ask.email); await f.reload(true); }, 'Başvuru kapandı.')} /> : null}</div>;
}

function Catalog() {
  const s = useStore(); const [cat, setCat] = useState('otomobil'); const [path, setPath] = useState<{ id: number; name: string }[]>([]); const parent = path[path.length - 1]?.id ?? null; const f = useLoad(() => api.admin.catalog(cat, parent), [cat, parent]); const [add, setAdd] = useState(false); const [q, setQ] = useState('');
  const names = ['Marka', 'Seri', 'Model'][path.length] ?? ''; const list = f.data?.filter((x) => x.name.toLocaleLowerCase('tr-TR').includes(q.toLocaleLowerCase('tr-TR'))) ?? [];
  return <div className="stack"><div className="two"><Pick label="Kategori" empty={null} value={cat} options={CATEGORIES.map((c) => [c.slug, c.name] as const)} onChange={(v) => { setCat(v); setPath([]); }} /><Text label={`${names} ara`} value={q} onChange={setQ} /></div><ol className="crumbs"><li><button className="link" onClick={() => setPath([])}>Markalar</button></li>{path.map((p, i) => <li key={p.id}><button className="link" onClick={() => setPath(path.slice(0, i + 1))}>{p.name}</button></li>)}</ol><button className="btn s main" style={{ justifySelf: 'start' }} onClick={() => setAdd(true)}><Icon n="plus" />{names} ekle</button>
    <Loading state={f}><ul>{list.map((x) => <li key={x.id} className="srch" style={{ paddingBlock: 9 }}><div>{path.length < 2 ? <button className="link" onClick={() => { setPath([...path, { id: x.id, name: x.name }]); setQ(''); }}>{x.name}</button> : x.name} <span className="small soft">{x.children ? `${x.children} alt kayıt` : ''}</span></div><Check checked={x.active} onChange={(v) => void s.run(async () => { await api.admin.updateCatalog(x.id, { active: v }); await f.reload(true); })}>Listede görünsün</Check></li>)}</ul></Loading>{add ? <Ask title={`${names} ekle`} label="Her satıra bir ad" ok="Ekle" optional onClose={() => setAdd(false)} onOk={(v) => s.run(async () => { const r = await api.admin.addCatalog(cat, parent, v); s.toast(`${r.added} kayıt eklendi.`); await f.reload(true); })} /> : null}</div>;
}

function Settings() {
  const s = useStore(); const f = useLoad(() => api.admin.settings()); const [e, set] = useState<AdminSettings | null>(null);
  const v = e ?? (f.data ? { ...DEFAULT_MONETIZATION, ...f.data } : null);
  const up = (x: Partial<AdminSettings>) => set({ ...v!, ...x });
  return (
    <Loading state={f}>
      {v ? (
        <div className="stack" style={{ gap: 28 }}>
          <form className="box stack" style={{ gap: 22 }} onSubmit={(x) => { x.preventDefault(); void s.run(() => api.admin.saveSettings(v), 'Ayarlar kaydedildi.'); }}>
            <section className="stack">
              <h2>Genel yayın kuralları</h2>
              <div className="two">
                <Num label="İlan süresi" unit="gün" value={v.listingDays} onChange={(n) => up({ listingDays: n ?? 0 })} />
                <Num label="İlan başına fotoğraf" value={v.maxPhotos} onChange={(n) => up({ maxPhotos: n ?? 0 })} />
                <Text label="6 ay ve 6.000 km kuralının bitişi" type="date" value={v.newVehicleRuleUntil} onChange={(x) => up({ newVehicleRuleUntil: x })} hint="Boş bırakırsan kural uygulanmaz." />
                <Text label="Üst duyuru" value={v.announcement} onChange={(x) => up({ announcement: x })} maxLength={200} hint="Bütün sayfaların üstünde görünür" />
              </div>
            </section>

            <section className="stack" style={{ borderTop: '1px solid var(--mist)', paddingTop: 18 }}>
              <div className="row between">
                <h2>Gelir ve Paket Hazırlığı</h2>
                <span className={`tag ${v.monetizationEnabled ? 'warn' : 'ok'}`}>
                  {v.monetizationEnabled ? 'Ücretli paketler açık' : 'Şu an kapalı · %100 Ücretsiz Lansman Modu'}
                </span>
              </div>
              <Note icon="info">
                Şu anda platform büyüme döneminde <b>%100 ücretsiz</b> çalışır. İleride gelir modeline geçmek istediğinde aşağıdaki hedef paket fiyatlarını belirleyip tek kutuyla devreye alabilirsin.
              </Note>
              <Check checked={!!v.monetizationEnabled} onChange={(on) => up({ monetizationEnabled: on })}>
                Ücretli vitrin ve kurumsal galeri paketlerini etkinleştir (Kapalı tutulduğunda tüm özellikler ücretsizdir)
              </Check>
              <div className="two">
                <Num label="Vitrin / Öne Çıkan İlan (7 gün)" unit="TL" value={v.featuredListingTry ?? DEFAULT_MONETIZATION.featuredListingTry} onChange={(n) => up({ featuredListingTry: n ?? 0 })} />
                <Num label="Galeri PRO Aylık Vitrin" unit="TL" value={v.dealerProMonthlyTry ?? DEFAULT_MONETIZATION.dealerProMonthlyTry} onChange={(n) => up({ dealerProMonthlyTry: n ?? 0 })} />
                <Num label="Yetkili Bayi / Kurumsal Aylık Paket" unit="TL" value={v.dealerEnterpriseMonthlyTry ?? DEFAULT_MONETIZATION.dealerEnterpriseMonthlyTry} onChange={(n) => up({ dealerEnterpriseMonthlyTry: n ?? 0 })} />
                <Num label="Alıcı Talebi Eşleşme Paketi" unit="TL" value={v.buyerLeadPackTry ?? DEFAULT_MONETIZATION.buyerLeadPackTry} onChange={(n) => up({ buyerLeadPackTry: n ?? 0 })} />
              </div>
              <Check checked={!!v.partnerLeadsEnabled} onChange={(on) => up({ partnerLeadsEnabled: on })}>
                Ekspertiz, sigorta ve taşıt kredisi iş ortağı yönlendirme modülünü hazır tut
              </Check>
            </section>

            <button className="btn main" style={{ justifySelf: 'start' }}>Kaydet</button>
          </form>
        </div>
      ) : null}
    </Loading>
  );
}

function Logs() {
  const f = useLoad(() => api.admin.audit()); const [day, set] = useState(''); const url = day ? api.admin.accessLogUrl(day) : null;
  return <div className="stack" style={{ gap: 26 }}><section className="stack"><h2>İşlem kaydı</h2><p className="soft">5651 sayılı Kanun kapsamında saklanan kayıtlar. Yalnız yetkili makam talebinde indir.</p><div className="row"><div style={{ width: 200 }}><Text label="Gün" type="date" value={day} onChange={set} /></div>{url ? <a className="btn" style={{ alignSelf: 'end' }} href={url} download>İndir</a> : null}</div></section><section className="stack"><h2>Yönetim hareketleri</h2><Loading state={f}><div className="scroll"><table><thead><tr><th>Zaman</th><th>Kim</th><th>İşlem</th><th>Kayıt</th></tr></thead><tbody>{f.data?.map((a) => <tr key={a.id}><td className="small nowrap">{new Date(a.at).toLocaleString('tr-TR')}</td><td className="small">{a.actor}</td><td>{a.action}</td><td className="small soft">{a.entity} {a.entityId.slice(0, 12)}</td></tr>)}</tbody></table></div></Loading></section></div>;
}

function Panel({ tab }: { tab: Tab }) {
  const s = useStore(); const role = s.user!.role; const adminOnly = tab === 'veri' || tab === 'ayarlar' || tab === 'kayitlar';
  if (role === 'user' || (role === 'moderator' && adminOnly)) return <div className="wrap sec"><Note kind="bad" icon="warn">Bu sayfa yalnız site yöneticilerine açık.</Note></div>;
  const tabs = role === 'admin' ? TABS : TABS.filter(([k]) => k !== 'veri' && k !== 'ayarlar' && k !== 'kayitlar');
  const V = { ozet: Summary, veri: InsightsAndRequests, davetler: Invites, ilanlar: Listings, uyeler: Users, isletmeler: Dealers, basvurular: Cases, katalog: Catalog, ayarlar: Settings, kayitlar: Logs }[tab];
  return <div className="wrap side"><nav className="tabs" aria-label="Yönetim">{tabs.map(([k, l]) => <Link key={k} href={`/yonetim?bolum=${k}`} aria-current={k === tab ? 'page' : undefined}>{l}</Link>)}</nav><div className="stack" style={{ gap: 20, alignContent: 'start' }}><h1>{TABS.find(([k]) => k === tab)![1]}</h1><V /></div></div>;
}

export const AdminView = ({ tab }: { tab: string | null }) => <Member why="Yönetim için giriş yap."><Panel tab={TABS.some(([k]) => k === tab) ? (tab as Tab) : 'ozet'} /></Member>;
