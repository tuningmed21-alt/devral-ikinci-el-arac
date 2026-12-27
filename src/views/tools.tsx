'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getAttr, usageLabel } from '@/domain/attributes';
import { CATEGORIES, getCategory } from '@/domain/categories';
import { artFor } from '@/domain/gorsel';
import { advise } from '@/domain/advise';
import { queryHref } from '@/domain/query';
import { formatDate, formatPhone, formatPrice, nf } from '@/domain/text';
import type { GarageDates, GarageVehicle, SearchResult, Valuation } from '@/domain/types';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { GarageInput } from '@/client/types';
import { Member, useForm } from './auth';
import { Card } from './card';
import { Comparables } from './detail';
import { CategoryGrid } from './home';
import { subscribeBrowserPush } from './assistant';
import { MonthlyCostCalculator } from './cost-calculator';
import { GarageOffersSheet } from './demand-views';
import { GaragePassportSheet } from './passport-views';
import { Area, Check, CityPick, Empty, Icon, Loading, Note, Num, Pick, Sheet, Shot, Text, useLoad, type IconName } from './ui';
import { CategoryPick, noVehicle, VehicleFields, type Vehicle } from './vehicle';

const Page = ({ title, sub, children, wide }: { title: string; sub?: string; children: ReactNode; wide?: boolean }) => <div className={`wrap sec stack${wide ? '' : ' mid'}`} style={{ gap: 26 }}><div><h1>{title}</h1>{sub ? <p className="soft" style={{ marginTop: 8, maxWidth: '62ch' }}>{sub}</p> : null}</div>{children}</div>;
const vehicleOk = (v: Vehicle) => !!(v.category && v.brand && v.series && v.year);

export function ValueResult({ v }: { v: Valuation }) {
  return <section className="box stack" aria-live="polite"><p className="soft">Bugünkü tahmini satış aralığı</p><p className="big"><span className="nowrap">{formatPrice(v.low)}</span> - <span className="nowrap">{formatPrice(v.high)}</span></p><p>Orta değer <b className="num">{formatPrice(v.mid)}</b>. Yayındaki {v.count} benzer ilana göre hesaplandı.</p><Comparables v={v} /><p className="small soft">İlan fiyatlarına dayanır, gerçekleşen satış fiyatı değildir. Taşıtın bakımı, hasarı ve donanımı sonucu değiştirir.</p></section>;
}
export function ValueView() {
  const s = useStore(); const [v, set] = useState<Vehicle>(noVehicle); const [usage, setUsage] = useState<number | null>(null); const [r, setR] = useState<{ v: Valuation | null } | null>(null); const [busy, setBusy] = useState(false); const c = getCategory(v.category);
  return <Page title="Taşıtının değerini öğren" sub="Üyelik gerekmez. Tahmin ilan fiyatlarına dayanır, gerçekleşmiş satış fiyatı değildir. Kullandığın bilgiler KVKK aydınlatma metninde açıklanır.">
    <div className="page-cover"><img src="/gorsel/sayfa-deger.webp" alt="" width={1280} height={720} /></div>
    <CategoryPick value={v.category} onChange={(x) => { set({ ...noVehicle, category: x }); setR(null); }} />
    {v.category ? <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await s.run(async () => setR({ v: (await api.valuation({ category: v.category, brand: v.brand, series: v.series, year: v.year!, usage })).valuation })); setBusy(false); }}><VehicleFields value={v} model={false} onChange={(x) => { set(x); setR(null); }} /><div className="two">{c?.usage ? <Num label={usageLabel(v.category)!} unit={c.usage} value={usage} onChange={setUsage} /> : null}</div><button className="btn main" style={{ justifySelf: 'start' }} disabled={!vehicleOk(v) || busy}>Değerini hesapla</button></form> : null}
    {r ? r.v ? <><ValueResult v={r.v} /><div className="row"><Link href="/ilan-ver" className="btn main">Ücretsiz ilan ver</Link><Link href="/garaj" className="btn">Garajıma ekle</Link></div></> : <Note icon="gauge">Bu seriden yeterli ilan olmadığı için güvenilir bir aralık veremiyoruz. Uydurma bir sayı göstermek yerine bunu söylemeyi tercih ettik. <Link className="link" href={`/ilanlar/${v.category}/${v.brand}`}>{v.brandName} ilanlarına bak</Link></Note> : null}
  </Page>;
}

// ——— bana taşıt öner
type Q = { key: string; title: string; opts: [string, string][] };
const QS: Q[] = [
  { key: 'yer', title: 'Nerede kullanacaksın?', opts: [['sehir', 'Çoğunlukla şehir içi'], ['yol', 'Uzun yol'], ['arazi', 'Arazi ve kötü yol'], ['deniz', 'Denizde'], ['is', 'İş ve yük taşıma']] },
  { key: 'kisi', title: 'Genellikle kaç kişi olacaksınız?', opts: [['1', 'Tek başıma'], ['2', 'İki kişi'], ['4', 'Aile, 3-5 kişi'], ['7', '6 kişi ve üstü']] },
  { key: 'butce', title: 'En fazla ne kadar ayırabilirsin?', opts: [['150000', '150 bin TL'], ['500000', '500 bin TL'], ['1000000', '1 milyon TL'], ['2000000', '2 milyon TL'], ['5000000', '5 milyon TL'], ['0', 'Sınır yok']] },
  { key: 'onem', title: 'En çok neye önem veriyorsun?', opts: [['yakit', 'Yakıt masrafı az olsun'], ['kolay', 'Kullanması kolay olsun'], ['yeni', 'Yeni ve az kullanılmış olsun'], ['temiz', 'Boyasız, hasarsız olsun']] },
];
export function AdviseView() {
  const [a, set] = useState<Record<string, string>>({}); const [i, setI] = useState(0); const q = QS[i]; const picks = useMemo(() => (q ? [] : advise(a)), [q, a]);
  const logged = useRef(false);
  useEffect(() => { if (!q && !logged.current && Object.keys(a).length) { logged.current = true; api.advisorLog(a).catch(() => {}); } if (q) logged.current = false; }, [q, a]);
  const f = useLoad(() => Promise.all(picks.map((p) => api.search(queryHref(p.query)))), [picks]); const r = f.data as SearchResult[] | null;
  if (q) return <Page title="Bana taşıt öner"><div className="page-cover"><img src="/gorsel/sayfa-oneri.webp" alt="" width={1280} height={720} /></div><div className="steps" aria-hidden="true">{QS.map((x, k) => <i key={x.key} className={k <= i ? 'on' : ''} />)}</div><section className="stack"><h2>{q.title}</h2><div className="pick">{q.opts.map(([k, l]) => <button key={k} aria-pressed={a[q.key] === k} onClick={() => { set({ ...a, [q.key]: k }); setI(i + 1); }}>{l}</button>)}</div></section>{i ? <button className="btn line" style={{ justifySelf: 'start' }} onClick={() => setI(i - 1)}>Geri</button> : <p className="soft small">Dört soru, üyelik gerekmez.</p>}</Page>;
  return <Page title="Sana uygun olabilecekler" wide><div className="stack" style={{ gap: 40 }}>{f.error ? <Note kind="bad" icon="warn">Öneriler şu anda yüklenemedi. <button className="link" onClick={() => void f.reload()}>Yeniden dene</button></Note> : null}{picks.map((p, k) => { const res = r?.[k]; return <section key={p.title} className="stack"><div className="row" style={{ flexWrap: 'nowrap', gap: 16 }}><span style={{ width: 128, flex: 'none' }}><Shot art={artFor(p.query.category!, Object.fromEntries(Object.entries(p.query.enums).map(([x, v]) => [x, v[0]])))} /></span><div><h2>{p.title}</h2><p className="soft">{p.why}</p></div></div>{!res ? <p className="soft">{f.error ? 'Bu bölüm yüklenemedi.' : 'Yükleniyor…'}</p> : res.items.length ? <><div className="rail">{res.items.slice(0, 6).map((l) => <Card key={l.id} l={l} />)}</div><Link className="more" href={queryHref(p.query)}>{nf.format(res.total)} ilanın hepsi<Icon n="right" /></Link></> : <p className="soft">Şu anda bu ölçülere uyan ilan yok. <Link className="link" href={queryHref({ ...p.query, ranges: {}, flags: [] })}>Ölçüleri gevşetip bak</Link></p>}</section>; })}</div><button className="btn" style={{ justifySelf: 'start' }} onClick={() => { set({}); setI(0); }}>Baştan başla</button></Page>;
}

// ——— garaj
const DATES: [keyof GarageDates, string][] = [['muayene', 'Muayene bitişi'], ['sigorta', 'Trafik sigortası bitişi'], ['kasko', 'Kasko bitişi'], ['bakim', 'Sonraki bakım']];
const daysTo = (d: string) => Math.ceil((Date.parse(`${d}T23:59:59`) - Date.now()) / 86400_000);
function GarageSheet({ g, onClose, onDone }: { g: GarageVehicle | null; onClose: () => void; onDone: () => void }) {
  const f = useForm(); const [v, set] = useState<Vehicle>(g ? { ...g } : noVehicle); const [usage, setUsage] = useState(g?.usage ?? null); const [nick, setNick] = useState(g?.nickname ?? ''); const [dates, setDates] = useState<GarageDates>(g?.dates ?? {}); const c = getCategory(v.category);
  return <Sheet title={g ? 'Taşıtı düzenle' : 'Garaja ekle'} onClose={onClose} footer={<button className="btn main block" disabled={!vehicleOk(v) || f.busy} onClick={() => void f.submit(async () => { const b: GarageInput = { category: v.category, brand: v.brand, series: v.series, model: v.model, brandName: v.brandName, seriesName: v.seriesName, year: v.year!, usage, attrs: g?.attrs ?? {}, nickname: nick, dates }; await api.saveGarage(g?.id ?? null, b); onDone(); onClose(); })}>Kaydet</button>}><div className="stack">{f.error ? <Note kind="bad" icon="warn">{f.error}</Note> : null}<Pick label="Kategori" value={v.category} options={CATEGORIES.map((x) => [x.slug, x.name] as const)} onChange={(x) => set({ ...noVehicle, category: x })} />{v.category ? <VehicleFields value={v} onChange={set} /> : null}{c?.usage ? <Num label={usageLabel(v.category)!} unit={c.usage} value={usage} onChange={setUsage} /> : null}<Text label="Takma adı" value={nick} onChange={setNick} maxLength={40} placeholder="Örneğin: Bizim beyaz" /><div className="two">{DATES.map(([k, l]) => <Text key={k} label={l} type="date" value={dates[k] ?? ''} onChange={(x) => setDates({ ...dates, [k]: x || undefined })} />)}</div><p className="small soft">Tarihlerden 14 ve 3 gün önce hatırlatırız.</p></div></Sheet>;
}
function GarageItem({ g, edit, remove, onOffers, onPassport, onToggleQa }: { g: GarageVehicle; edit: () => void; remove: () => void; onOffers: () => void; onPassport: () => void; onToggleQa: (v: boolean) => void }) {
  const f = useLoad(() => api.valuation({ category: g.category, brand: g.brand, series: g.series, year: g.year, usage: g.usage }), [g]); const v = f.data?.valuation;
  return <article className="box stack"><div className="row" style={{ flexWrap: 'nowrap', gap: 18 }}><span style={{ width: 140, flex: 'none' }}><Shot art={artFor(g.category, g.attrs)} /></span><div className="grow"><div className="row between" style={{ gap: 8 }}><h2>{g.nickname || `${g.brandName} ${g.seriesName}`}</h2>{g.openToOffers ? <span className="tag ok">Teklife açık</span> : null}</div><p className="soft num">{g.year} {g.brandName} {g.seriesName}{g.usage !== null ? `, ${nf.format(g.usage)} ${getCategory(g.category)?.usage}` : ''}</p></div></div>
    {v ? <p>Tahmini değeri <b className="num">{formatPrice(v.low)} - {formatPrice(v.high)}</b></p> : f.loading ? null : <p className="soft small">Bu seriden yeterli ilan olunca değer aralığı burada görünür.</p>}
    <ul className="ticks">{DATES.filter(([k]) => g.dates[k]).map(([k, l]) => { const d = daysTo(g.dates[k]!); return <li key={k}><Icon n={d < 0 ? 'warn' : 'calendar'} className={d < 0 ? '' : 'n'} /><span>{l}: {formatDate(g.dates[k]!)} <span className={`tag ${d < 0 ? 'bad' : d <= 14 ? 'warn' : ''}`}>{d < 0 ? 'Süresi geçti' : d === 0 ? 'Bugün' : `${d} gün kaldı`}</span></span></li>; })}</ul>
    <Check checked={Boolean(g.qaOptIn)} onChange={onToggleQa}>Bu modeli soran alıcılara gönüllü deneyim bildirimi al (“Bu arabayı kullananlara sor”)</Check>
    <MonthlyCostCalculator category={g.category} fuelAttr={g.attrs.yakit} compact />
    <div className="row"><button className="btn s" onClick={edit}>Düzenle</button><button className="btn s sea" onClick={onPassport}><Icon n="shield" />Dijital Pasaport</button><button className="btn s line" onClick={onOffers}>{g.openToOffers ? 'Teklif Kutusu' : 'Teklife Açığım'}</button><button className="btn s line" onClick={remove}>Çıkar</button><Link className="btn s line" href="/ilan-ver">Satışa çıkar</Link></div></article>;
}
function Garage() {
  const s = useStore(); const f = useLoad(() => api.garage()); const [sheet, setSheet] = useState<GarageVehicle | 'yeni' | null>(null); const [offersOf, setOffersOf] = useState<GarageVehicle | null>(null); const [passportOf, setPassportOf] = useState<GarageVehicle | null>(null); const add = <button className="btn main" onClick={() => setSheet('yeni')}><Icon n="plus" />Taşıt ekle</button>;
  return <Page title="Garajım" sub="Taşıtlarının değerini izle; muayene, sigorta ve bakım tarihlerini kaçırma."><div className="page-cover"><img src="/gorsel/sayfa-garaj.webp" alt="" width={1280} height={720} /></div><Loading state={f}>{f.data?.length ? <><div className="stack" style={{ gap: 18 }}>{f.data.map((g) => <GarageItem key={g.id} g={g} edit={() => setSheet(g)} onOffers={() => setOffersOf(g)} onPassport={() => setPassportOf(g)} onToggleQa={(v) => void s.run(async () => { await api.setGarageQaOptIn(g.id, v); await f.reload(true); }, v ? 'Model soruları bildirimi açıldı.' : 'Model soruları bildirimi kapatıldı.')} remove={() => void s.run(async () => { await api.deleteGarage(g.id); await f.reload(true); }, 'Garajdan çıkarıldı.')} />)}</div><div>{add}</div></> : <Empty art="classic" title="Garajın boş" action={add}>Taşıtını ekle, değerini ve tarihlerini buradan izle.</Empty>}</Loading>{sheet ? <GarageSheet g={sheet === 'yeni' ? null : sheet} onClose={() => setSheet(null)} onDone={() => void f.reload(true)} /> : null}{offersOf ? <GarageOffersSheet vehicle={offersOf} onClose={() => setOffersOf(null)} onSaved={() => void f.reload(true)} /> : null}{passportOf ? <GaragePassportSheet vehicle={passportOf} onClose={() => setPassportOf(null)} /> : null}</Page>;
}
export const GarageView = () => <Member why="Garajın yalnız sana görünür, bu yüzden üyelik gerekiyor."><Garage /></Member>;

export const CategoriesView = ({ counts }: { counts: Record<string, number> }) => <Page title="Bütün kategoriler" wide><section className="stack"><h2>Kara taşıtları</h2><CategoryGrid realm="kara" counts={counts} /></section><section className="stack"><h2>Deniz taşıtları</h2><CategoryGrid realm="deniz" counts={counts} /></section></Page>;

// ——— güvenli alışveriş
const SAFE: [IconName, string, string[]][] = [
  ['search', 'İlana bakarken', ['Fiyat emsallerinin çok altındaysa nedenini sor. Dolandırıcılar düşük fiyatla acele ettirir.', '“Yetki doğrulandı” işareti, ilanı verenin o taşıtı satma yetkisi olduğunu gösterir. Taşıtın kusursuz olduğunu göstermez.', 'Şeffaflık karnesinde eksik görünenleri satıcıya sor.']],
  ['calendar', 'Görmeye giderken', ['Gündüz ve kalabalık bir yerde buluş, yanına birini al.', 'Şasi numarasını ruhsatla karşılaştır, bağımsız bir ekspertize götür.', 'İlan sayfasındaki kontrol listesini kullan, kara ve deniz taşıtları için ayrıdır.']],
  ['shield', 'Öderken', ['Taşıtı görmeden kapora, rezervasyon veya kargo ücreti gönderme.', 'Noterler telefonla işlem yapmaz ve “güvenli kapora” diye bir sistemleri yoktur.', 'Kara taşıtlarında devri noterde yap, ödemede noterdeki resmî güvenli ödeme sistemini kullan.']],
  ['compass', 'Deniz taşıtında', ['Devir liman başkanlığında veya noterde yapılır. Bağlama kütüğü kaydındaki sahibin satıcı olduğunu doğrula.', 'Kayıtta rehin ya da haciz olup olmadığını devirden hemen önce sorgulat.', 'Gövdeyi karada gör, seyir denemesi yapmadan anlaşma.']],
];
export const SafetyView = () => <Page title="Güvenli alışveriş" sub="Taşıt dolandırıcılıklarının çoğu birkaç basit kontrolle önlenir."><div className="page-cover"><img src="/gorsel/orta-guven.webp" alt="" width={1280} height={720} /></div><div className="stack" style={{ gap: 18 }}>{SAFE.map(([i, t, xs]) => <section key={t} className="safe"><span className="safe-ic"><Icon n={i} /></span><div className="stack-s"><h2>{t}</h2><ul className="dots-l">{xs.map((x) => <li key={x}>{x}</li>)}</ul></div></section>)}</div><Note kind="warn" icon="warn">Para gönderdiysen hemen bankanı ara, sonra 112’yi arayarak ya da karakola veya savcılığa giderek şikâyetçi ol. İlanı da bize bildir, yayından kaldıralım.</Note><div className="row"><Link className="btn sea" href="/destek">Destek iste</Link></div></Page>;

export function CaseView({ kind }: { kind: 'destek' | 'yasal' }) {
  const s = useStore(); const f = useForm(); const [done, setDone] = useState<number | null>(null); const [v, set] = useState({ name: '', email: '', phone: '', subject: '', url: '', body: '' }); const up = (k: keyof typeof v) => (x: string) => set((o) => ({ ...o, [k]: x })); const law = kind === 'yasal';
  if (done !== null) return <Page title="Başvurun ulaştı"><Note kind="ok" icon="check">Başvuru numaran <b>{done}</b>. Yanıtı e-posta ile göndereceğiz.</Note></Page>;
  return <Page title={law ? 'Hukuka aykırı içerik bildir' : 'Destek'} sub={law ? 'Kişilik hakkı, telif, marka veya kişisel veri ihlali gibi yasal başvurular için. Resmî makam yazıları da buradan iletilebilir.' : 'Sorununu yaz, e-posta ile yanıtlayalım.'}><form className="stack" onSubmit={(e) => { e.preventDefault(); void f.submit(async () => { const r = await api.openCase({ kind, ...v, email: v.email || s.user?.email }); setDone(r.number); }); }}>{f.error ? <Note kind="bad" icon="warn">{f.error}</Note> : null}
    <div className="two"><Text label={law ? 'Adın soyadın veya kurum' : 'Adın'} value={v.name} onChange={up('name')} autoComplete="name" maxLength={120} /><Text label="E-posta" type="email" value={v.email || s.user?.email || ''} onChange={up('email')} autoComplete="email" error={f.fields.email} />{law ? <Text label="Telefon" type="tel" value={v.phone} onChange={up('phone')} autoComplete="tel" maxLength={20} /> : null}{law ? <Text label="İçeriğin adresi veya ilan numarası" value={v.url} onChange={up('url')} maxLength={500} /> : null}</div>
    {law ? <Pick label="Başvuru türü" value={v.subject} onChange={up('subject')} options={['Kişilik hakkı ihlali', 'Telif veya marka ihlali', 'Kişisel verilerim (KVKK)', 'Taşıt bana ait, iznim yok', 'Resmî makam talebi', 'Başka'].map((x) => [x, x] as const)} error={f.fields.subject} /> : <Text label="Konu" value={v.subject} onChange={up('subject')} maxLength={160} error={f.fields.subject} />}
    <Area label={law ? 'Neden hukuka aykırı olduğunu açıkla' : 'Neler oldu?'} value={v.body} onChange={up('body')} error={f.fields.body} /><p className="small soft">Yazdıkların yalnız başvurunu sonuçlandırmak için kullanılır, ayrıntısı <Link className="link" href="/sayfa/aydinlatma-metni">aydınlatma metninde</Link>. Kimlik numaranı veya kart bilgini yazma.</p><button className="btn main" style={{ justifySelf: 'start' }} disabled={f.busy}>Gönder</button></form></Page>;
}

// ——— A'dan Z'ye Ücretsiz Taşıt Talebi ("Aradığın taşıtı bulamadın mı?")
export function BuyerRequestView() {
  const s = useStore(); const f = useForm();
  const [done, setDone] = useState<number | null>(null);
  const [v, setV] = useState<Vehicle>(noVehicle);
  const [yearMin, setYearMin] = useState<number | null>(null);
  const [yearMax, setYearMax] = useState<number | null>(null);
  const [budgetMax, setBudgetMax] = useState<number | null>(null);
  const [kmMax, setKmMax] = useState<number | null>(null);
  const [fuel, setFuel] = useState(''); const [gear, setGear] = useState('');
  const [city, setCity] = useState(0); const [district, setDistrict] = useState('');
  const [notes, setNotes] = useState('');
  // Alanlar boş bırakılabilsin diye null başlar: kullanıcı yazmazsa hesabındaki bilgi görünür, silerse silinmiş kalır
  const [contactName, setContactName] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState<string | null>(null);
  const [notifyPush, setNotifyPush] = useState(true);
  const [allowSellerMatch, setAllowSellerMatch] = useState(false);
  const [pushState, setPushState] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>('idle');
  const shownName = contactName ?? (s.user ? `${s.user.firstName} ${s.user.lastName}` : '');
  const shownPhone = contactPhone ?? (s.user?.phone ? formatPhone(s.user.phone) : '');
  const shownEmail = contactEmail ?? (s.user?.email ?? '');
  const yakitOpts = getAttr('yakit')?.options ?? [];
  const vitesOpts = getAttr('vites')?.options ?? [];

  if (done !== null) {
    return (
      <Page title="Talebin ve araç alarmın alındı">
        <div className="box stack" style={{ alignItems: 'start' }}>
          <Note kind="ok" icon="check">
            Ücretsiz taşıt talebin <b>#{done}</b> numarasıyla kaydedildi. Kriterlerine uygun bir taşıt ilana girdiği anda otomatik olarak <b>“Evet! İstediğiniz araç şu an ilanlarda”</b> bildirimi gönderilecek.
            {pushState === 'granted' ? ' Bu cihazda anlık uygulama bildirimi de aktif edildi.' : ''}
          </Note>
          <div className="row">
            <Link className="btn main" href="/ilanlar">İlanlara göz at</Link>
            <button className="btn line" onClick={() => { setDone(null); setPushState('idle'); setV(noVehicle); setNotes(''); setContactName(null); setContactPhone(null); setContactEmail(null); }}>Yeni talep bırak</button>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page title="Ücretsiz taşıt talebi ve alarmı bırak" sub="Aradığın otomobil, SUV, motosiklet, ticari araç veya tekneyi kriterlerinle yaz. Uygun bir araç ilana düştüğü an otomatik olarak “Evet! İstediğiniz araç şu an ilanlarda” bildirimi gönderilir.">
      <form className="box stack" style={{ gap: 22 }} onSubmit={(e) => {
        e.preventDefault();
        void f.submit(async () => {
          const r = await api.createRequest({
            category: v.category, brand: v.brand, series: v.series, brandName: v.brandName, seriesName: v.seriesName,
            yearMin, yearMax, budgetMax, kmMax, fuel, gear,
            city: city || null, district, notes,
            contactName: shownName,
            contactPhone: shownPhone,
            contactEmail: shownEmail,
            notifyApp: true,
            notifyPush,
            notifyWhatsapp: false,
            allowSellerMatch,
          });
          if (notifyPush) {
            const st = await subscribeBrowserPush(r.id);
            setPushState(st);
          }
          setDone(r.id);
        });
      }}>
        {f.error ? <Note kind="bad" icon="warn">{f.error}</Note> : null}
        <section className="stack">
          <h2>1. Ne tür bir taşıt arıyorsun?</h2>
          <CategoryPick value={v.category} onChange={(c) => setV({ ...noVehicle, category: c })} />
          {v.category ? <VehicleFields value={v} model={false} onChange={setV} /> : null}
        </section>
        <section className="stack">
          <h2>2. Bütçe ve teknik beklentin</h2>
          <div className="two">
            <Num label="En fazla bütçe" unit="TL" value={budgetMax} onChange={setBudgetMax} placeholder="Örn. 1.250.000" />
            <Num label="En fazla kullanım" unit={getCategory(v.category)?.usage || 'km'} value={kmMax} onChange={setKmMax} placeholder="Örn. 120.000" />
            <Num label="En düşük model yılı" plain value={yearMin} onChange={setYearMin} placeholder="Örn. 2018" />
            <Num label="En yüksek model yılı" plain value={yearMax} onChange={setYearMax} placeholder="Örn. 2025" />
            <Pick label="Yakıt tercihi" value={fuel} onChange={setFuel} options={yakitOpts} empty="Fark etmez" />
            <Pick label="Vites tercihi" value={gear} onChange={setGear} options={vitesOpts} empty="Fark etmez" />
            <CityPick city={city} district={district} onChange={(c, d) => { setCity(c); setDistrict(d); }} />
          </div>
          <Area label="Ek notların (boya, donanım, renk, takas vb.)" value={notes} onChange={setNotes} maxLength={2000} placeholder="Örn. Ağır hasar kayıtsız, sunroof veya otomatik vites tercih ederim..." />
        </section>
        <section className="stack">
          <h2>3. Sana nasıl ulaşalım?</h2>
          <div className="two">
            <Text label="Adın soyadın *" value={shownName} onChange={setContactName} error={f.fields.contactName} autoComplete="name" />
            <Text label="Cep telefonun" type="tel" inputMode="tel" value={shownPhone} onChange={setContactPhone} error={f.fields.contactPhone} placeholder="05xx xxx xx xx" autoComplete="tel" />
            <Text full label="E-posta adresin" type="email" value={shownEmail} onChange={setContactEmail} error={f.fields.contactEmail} autoComplete="email" />
          </div>
          <div className="stack-s">
            <Check checked={notifyPush} onChange={setNotifyPush}>Uygulamadan ve telefonumdan/tarayıcımdan anlık bildirim gönder (“Evet! İstediğiniz araç şu an ilanlarda”)</Check>
            <Check checked={allowSellerMatch} onChange={setAllowSellerMatch}>Uygun taşıtı olan satıcılar bu talebimi anonim özet olarak görüp sistem üzerinden ilan önerebilsin (iletişim bilgilerim paylaşılmaz; istediğimde kapatabilirim)</Check>
          </div>
          <p className="small soft">Bilgilerin yalnız uygun taşıt eşleştirme ve bilgilendirme amacıyla kullanılır. <Link className="link" href="/sayfa/aydinlatma-metni">KVKK aydınlatma metni</Link>.</p>
        </section>
        <button className="btn main" style={{ justifySelf: 'start' }} disabled={f.busy || !v.category}><Icon n="send" />{f.busy ? 'Gönderiliyor…' : 'Ücretsiz talebi kaydet'}</button>
      </form>
    </Page>
  );
}
