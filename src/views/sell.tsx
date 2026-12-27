'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { attrsFor, PANELS, PANEL_STATES, panelSummary, usageLabel, type Attr, type AttrValue, type Attrs, type PanelMap } from '@/domain/attributes';
import { getCategory } from '@/domain/categories';
import type { Issue } from '@/domain/rules';
import { formatPlate, formatPrice, nf } from '@/domain/text';
import { STATUS_LABEL, type Listing, type Photo, type Valuation } from '@/domain/types';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import { ApiError, type DraftInput } from '@/client/types';
import { CodeForm, Member } from './auth';
import { Scheme, SchemeKey } from './scheme';
import { Area, Check, CityPick, Icon, Note, Num, Pick, Sheet, Text } from './ui';
import { CategoryPick, noVehicle, VehicleFields, type Vehicle } from './vehicle';
import { factConflict, parseFacts, parseListingFacts, suggestTitle } from '@/domain/quick';
import type { VisionVehicle } from '@/client/types';
import { provinceName } from '@/domain/geo';
import { fold } from '@/domain/text';
import { VoiceMicButton } from './voice';
import { GuidedPhotoModal } from './photo-guide';
import { ListingTradeSheet } from './offers-process';
import { ConsistencyPanel } from './seller-insights';
import { SocialPublishPreSelector, SocialSharePanel, triggerSocialShare, type SocialPlatformId } from './social-share';

function UrgentToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`urgent-toggle${checked ? ' on' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="urgent-toggle-ic"><Icon n="bolt" /></span>
      <span className="urgent-toggle-text">
        <b>Acil satılık olarak işaretle</b>
        <small>İlanında Acil satılık etiketi görünür ve ayrı listede öne çıkar</small>
      </span>
      <span className="tag urgent">{checked ? 'Açık' : 'Kapalı'}</span>
    </label>
  );
}

function ExpertiseScanner({ onPanels }: { onPanels: (panels: PanelMap, note: string) => void }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const blob = await shrink(file);
      const res = await api.analyzeExpertise(blob);
      if (res.status !== 'tamam' || !res.filledCount) {
        s.toast(res.message || 'Ekspertiz raporu okunamadı.');
        return;
      }
      const msg = `Ekspertiz raporundan ${res.filledCount} parça otomatik işaretlendi (${res.summary}).${res.tramerNote ? ` Not: ${res.tramerNote}` : ''} İstediğin parçaya dokunup düzeltebilirsin.`;
      setNote(msg);
      onPanels(res.panels, msg);
    } catch (e) {
      s.toast((e as Error).message || 'Ekspertiz fotoğrafı analiz edilemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="expertise-box stack-s">
      <div className="row between" style={{ gap: 10 }}>
        <div>
          <b className="small">Ekspertiz Kâğıdından Otomatik Boya–Değişen İşaretle</b>
          <p className="small soft">Ekspertiz şemanın fotoğrafını yükle; yapay zekâ kaput, tavan, kapı ve çamurlukları şemaya otomatik işlesin.</p>
        </div>
        <label className={`btn s ${busy ? 'line' : 'sea'}`} style={{ cursor: busy ? 'wait' : 'pointer' }}>
          <input
            type="file"
            className="sr"
            accept="image/*"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void pick(f);
            }}
          />
          <Icon n="spark" />
          {busy ? 'Rapor Okunuyor…' : 'Ekspertiz Fotoğrafı Yükle'}
        </label>
      </div>
      {note ? <Note kind="ok" icon="check">{note}</Note> : null}
    </div>
  );
}

const STEPS = ['Taşıt', 'Özellikler', 'Fotoğraflar', 'Fiyat ve açıklama', 'Kontrol'] as const;
const FIELD_STEP: Record<string, number> = { category: 0, brand: 0, series: 0, year: 0, photos: 2, title: 3, description: 3, price: 3, email: 4, phone: 4, eids: 4 };

export function AttrFields({ attrs, value, onChange, errors }: { attrs: Attr[]; value: Attrs; onChange: (v: Attrs) => void; errors: Record<string, string> }) {
  const set = (k: string, v: AttrValue | null) => { const n = { ...value }; if (v === null || v === '' || v === false || (Array.isArray(v) && !v.length)) delete n[k]; else n[k] = v; onChange(n); };
  return <>{attrs.map((a) => { const v = value[a.key]; const p = { label: a.label, error: errors[a.key], hint: a.help };
    if (a.type === 'enum') return <Pick key={a.key} {...p} value={(v as string) ?? ''} options={a.options!} onChange={(x) => set(a.key, x)} />;
    if (a.type === 'int' || a.type === 'dec') return <Num key={a.key} {...p} unit={a.unit} decimal={a.type === 'dec'} value={(v as number) ?? null} onChange={(x) => set(a.key, x)} />;
    if (a.type === 'bool') return <div key={a.key} style={{ alignSelf: 'center' }}><Check checked={!!v} onChange={(x) => set(a.key, x)}>{a.label}</Check></div>;
    if (a.type === 'multi') { const on = (v as string[]) ?? []; return <fieldset key={a.key} className="field full"><legend className="lab b" style={{ marginBottom: 8 }}>{a.label}</legend><div className="brands">{a.options!.map(([k, l]) => <button type="button" key={k} className="chip" aria-pressed={on.includes(k)} onClick={() => set(a.key, on.includes(k) ? on.filter((x) => x !== k) : [...on, k])}>{l}</button>)}</div></fieldset>; }
    return <Text key={a.key} {...p} type={a.type === 'date' ? 'date' : 'text'} value={(v as string) ?? ''} onChange={(x) => set(a.key, x)} maxLength={80} />; })}</>;
}
/** Telefon fotoğraflarını yüklemeden önce küçültür: hem hızlı yüklenir hem sunucunun 4,5 MB sınırına takılmaz */
export async function shrink(file: File): Promise<Blob> {
  try { const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.86)); if (b) return b; } catch { /* tarayıcı açamadıysa özgün dosya gider */ }
  if (file.size > 4_200_000) throw new Error(`${file.name} açılamadı. JPEG veya PNG olarak yeniden dene.`); return file;
}
function Photos({ id, category, photos, onChange }: { id: number; category: string; photos: Photo[]; onChange: (p: Photo[]) => void }) {
  const s = useStore(); const [left, setLeft] = useState(0); const [guide, setGuide] = useState(false); const now = useRef(photos); now.current = photos;
  const add = async (files: File[]) => { setLeft(files.length); for (const f of files) { await s.run(async () => { const p = await api.uploadPhoto(id, await shrink(f)); onChange((now.current = [...now.current, p])); }); setLeft((n) => n - 1); } };
  const addGuided = async (blob: Blob, angle: string, masked: boolean) => { const p = await api.uploadPhoto(id, blob, { angle, masked }); onChange((now.current = [...now.current, p])); };
  const move = (i: number, d: number) => { const n = [...photos]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x!); onChange(n); void s.run(() => api.orderPhotos(id, n.map((p) => p.id))); };
  return <div className="stack"><div className="row between" style={{ gap: 10 }}><p className="soft">İlk fotoğraf kapaktır. Ön, arka, iki yan, iç mekân ve gösterge fotoğrafı alıcının işini kolaylaştırır. Konum bilgisi fotoğraftan silinir.</p><button type="button" className="btn s sea" onClick={() => setGuide(true)}><Icon n="camera" />Rehberli Çekim &amp; Maskeleme</button></div>
    <div className="ups">{photos.map((p, i) => <figure key={p.id}><img src={p.thumb} alt={`${i + 1}. fotoğraf`} />{i === 0 ? <span className="tag solid" style={{ position: 'absolute', top: 6, left: 6 }}>Kapak</span> : p.angleTag ? <span className="tag" style={{ position: 'absolute', top: 6, left: 6 }}>{p.angleTag}</span> : null}<button type="button" className="x" aria-label={`${i + 1}. fotoğrafı sil`} onClick={() => void s.run(async () => { await api.deletePhoto(id, p.id); onChange(photos.filter((x) => x.id !== p.id)); })}><Icon n="x" /></button><div className="mv">{i ? <button type="button" aria-label="Öne al" onClick={() => move(i, -1)}><Icon n="left" /></button> : null}{i < photos.length - 1 ? <button type="button" aria-label="Geriye al" onClick={() => move(i, 1)}><Icon n="right" /></button> : null}</div></figure>)}
      <label className="add"><input type="file" className="sr" accept="image/*" multiple disabled={left > 0} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void add(f); }} /><Icon n="camera" />{left ? `${left} yükleniyor…` : 'Fotoğraf ekle'}</label></div>
    {guide ? <GuidedPhotoModal category={category} existingPhotos={photos} onUpload={addGuided} onClose={() => setGuide(false)} /> : null}</div>;
}
const verifyCopy = { deneme: 'Bu kurulum deneme modunda, e-Devlet yerine örnek bir yanıt kullanılır.', canli: 'e-Devlet’e yönlendirileceksin. Taşıtın ruhsat sahibi sensen veya yetkin varsa birkaç saniyede tamamlanır.', kapali: 'Bakanlık bağlantısı henüz açılmadı. İlanın taslak olarak durur, bağlantı açılınca devam edebilirsin.' };

function Wizard({ id: startId, notice, davet }: { id: number | null; notice: { ok: boolean; text: string } | null; davet?: string | null }) {
  const s = useStore(); const router = useRouter(); const top = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(startId); const [step, setStep] = useState(notice ? 4 : 0); const [v, setV] = useState<Vehicle>(noVehicle); const [usage, setUsage] = useState<number | null>(null); const [city, setCity] = useState(0); const [district, setDistrict] = useState(''); const [attrs, setAttrs] = useState<Attrs>({}); const [panels, setPanels] = useState<PanelMap>({}); const [plate, setPlate] = useState('');
  const [title, setTitle] = useState(''); const [desc, setDesc] = useState(''); const [price, setPrice] = useState<number | null>(null); const [isUrgent, setIsUrgent] = useState(false); const [photos, setPhotos] = useState<Photo[]>([]); const [flagged, setErrors] = useState<Record<string, string>>({}); const [issues, setIssues] = useState<Issue[]>([]); const [mode, setMode] = useState<'kapali' | 'deneme' | 'canli'>('kapali'); const [listing, setListing] = useState<Listing | null>(null);
  const [busy, setBusy] = useState(false); const [ready, setReady] = useState(!startId); const [val, setVal] = useState<Valuation | null>(null); const [panel, setPanel] = useState<string | null>(null); const [tradeOpen, setTradeOpen] = useState(false); const [verify, setVerify] = useState<'email' | 'phone' | null>(null); const [phone, setPhone] = useState(''); const [phoneSent, setPhoneSent] = useState(false); const [done, setDone] = useState<false | 'yayinda' | 'incelemede'>(false);
  const [consent, setConsent] = useState(!davet);
  const [autoPlatforms, setAutoPlatforms] = useState<SocialPlatformId[]>([]);
  const togglePlatform = (pid: SocialPlatformId) => setAutoPlatforms((cur) => (cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid]));
  useEffect(() => { if (!davet || startId) return; api.invite(davet).then((r) => { const f = r.prefill; if (f.category) setV({ ...noVehicle, category: f.category, brand: f.brand ?? '', series: f.series ?? '', brandName: f.brandName ?? '', seriesName: f.seriesName ?? '', year: f.year ?? null }); if (f.usage != null) setUsage(f.usage); if (f.price != null) setPrice(f.price); if (f.city) { setCity(f.city); setDistrict(f.district ?? ''); } }, () => {}); }, [davet, startId]);
  const cat = getCategory(v.category); const all = useMemo(() => attrsFor(v.category), [v.category]);
  const load = async (n: number, fill: boolean) => { const r = await api.myListing(n); const l = r.listing; setListing(l); setIssues(r.issues); setMode(r.eids); setPhotos(l.photos); if (fill) { setV({ category: l.category, brand: l.brand, series: l.series, model: l.model, year: l.year, brandName: l.brandName, seriesName: l.seriesName }); setUsage(l.usage); setCity(l.city); setDistrict(l.district); setAttrs(l.attrs); setPanels(l.panels); setPlate(l.plate ? formatPlate(l.plate) : ''); setTitle(l.title); setDesc(l.description); setPrice(l.price || null); setIsUrgent(Boolean(l.isUrgent)); } };
  useEffect(() => { if (startId) void s.run(() => load(startId, true)).then(() => setReady(true)); }, [startId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step === 3 && v.year && v.series) api.valuation({ category: v.category, brand: v.brand, series: v.series, year: v.year, usage }).then((r) => setVal(r.valuation), () => {}); }, [step, v, usage]);
  const go = (n: number) => { setStep(n); setErrors({}); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' })); };
  const save = async () => { const b: DraftInput = { category: v.category, brand: v.brand, series: v.series, model: v.model, year: v.year!, title: title.trim(), description: desc.trim(), price: price ?? 0, usage, city, district, attrs, panels, plate: plate.trim() || null, isUrgent }; const r = await api.saveListing(id, b, davet); setId(r.id); return r.id; };
  const missing = () => {
    const e: Record<string, string> = {};
    if (step === 0) { if (!v.category) e.category = 'Kategori seç.'; if (!v.brand) e.brand = 'Marka seç.'; if (!v.series) e.series = 'Seri seç.'; if (!v.year) e.year = 'Yıl seç.'; }
    if (step === 1) {
      if (!city) e.city = 'İl seç.'; if (!district) e.district = 'İlçe seç.';
      if (cat?.usage === 'km' && usage === null) e.usage = 'Kilometreyi yaz.';
      // Teknik/donanım ayrıntıları yayımlama için genel olarak zorunlu değildir; sunucu yalnız özel kuralları denetler.
    }
    return e;
  };
  const next = async () => {
    const e = missing(); if (step === 1 && !title) setTitle(`${v.year} ${v.brandName} ${v.seriesName}`.replace(' Diğer', ''));
    setErrors(e); if (Object.keys(e).length) { s.toast('İşaretli alanları tamamla.'); return; }
    if (step === 0) return go(1);
    setBusy(true); try { const n = await save(); if (step === 3) await load(n, false); go(step + 1); } catch (x) { if (x instanceof ApiError) setErrors(x.fields); s.toast((x as Error).message); } finally { setBusy(false); }
  };
  // Alan doldurulunca uyarısı hemen kalkar; sunucudan gelen uyarı yeni denemeye kadar kalır
  const open = missing(); const errors = Object.fromEntries(Object.entries(flagged).filter(([k, t]) => open[k] === t || !/ (seç|yaz)\.$/.test(t)));
  const submit = async () => { setBusy(true); const n = id!; const editing = listing && ['yayinda', 'incelemede'].includes(listing.status); let st: 'yayinda' | 'incelemede' = listing?.status === 'yayinda' ? 'yayinda' : 'incelemede'; const ok = await s.run(async () => { if (!editing) { const r = await api.submitListing(n) as { status?: 'yayinda' | 'incelemede' }; if (r?.status) st = r.status; } }); setBusy(false); if (ok) setDone(st); else void load(n, false).catch(() => {}); };
  const eids = () => s.run(async () => { const { url } = await api.startEids(id!); if (/^https?:/.test(url) || url.startsWith('/api/')) location.href = url; else router.push(url); });
  if (!ready) return <div className="wrap sec"><span role="status" className="soft">İlan açılıyor…</span></div>;
  if (done) return (
    <div className="wrap sec">
      <div className="mid stack" style={{ gap: 20 }}>
        <div className="auth-card stack" style={{ textAlign: 'center', justifyItems: 'center' }}>
          <Icon n="check" className="huge" />
          <h1>{done === 'yayinda' ? 'İlanın yayında' : 'İlanın incelemede'}</h1>
          <p className="soft">{done === 'yayinda' ? 'İlanın yayına alındı. Alıcılar şu anda görüntüleyebilir ve sana mesaj yazabilir.' : 'Kontrol tamamlandığında yayına alınır ve sana bildirim göndeririz.'}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            {done === 'yayinda' && id ? <Link className="btn main" href={`/ilan/${id}`}>İlanı aç</Link> : null}
            <Link className={`btn ${done === 'yayinda' ? 'line' : 'main'}`} href="/hesabim">İlanlarım</Link>
          </div>
        </div>
        {id ? (
          <SocialSharePanel
            showCardPreview
            item={{
              id,
              title: title || `${v.year ?? ''} ${v.brandName} ${v.seriesName}`.trim(),
              year: v.year,
              price,
              usage,
              city,
              district,
              thumb: photos[0]?.url ?? photos[0]?.thumb ?? null,
              isUrgent,
            }}
          />
        ) : null}
      </div>
    </div>
  );
  const stop = issues.filter((i) => i.level === 'engel'), warn = issues.filter((i) => i.level === 'uyari'); const verified = listing?.verification === 'dogrulandi'; const locked = verified;
  const need = all.filter((a) => a.required), more = all.filter((a) => !a.required && a.type !== 'multi'), equip = all.filter((a) => a.type === 'multi');
  return (
    <div className="wrap sec mid stack" style={{ gap: 22 }} ref={top}>
      <div>
        <span className="eyebrow">Ücretsiz İlan Studio</span>
        <h1>{startId ? 'İlanı düzenle' : 'Ücretsiz ilan ver'}</h1>
        <ol className="stepper" aria-label="İlan verme adımları">
          {STEPS.map((x, i) => (
            <li key={x} className={`stepper-item${i === step ? ' active' : i < step ? ' done' : ''}`} aria-current={i === step ? 'step' : undefined}>
              <span className="stepper-num">{i < step ? <Icon n="check" className="ic" /> : i + 1}</span>
              <span className="stepper-label">{x}</span>
            </li>
          ))}
        </ol>
      </div>
      {notice && step === 4 ? <Note kind={notice.ok ? 'ok' : 'bad'} icon={notice.ok ? 'shield' : 'warn'}>{notice.text}</Note> : null}
      <div className="box stack" style={{ gap: 24 }}>
      {step === 0 ? <><section className="stack"><h2>Ne satıyorsun?</h2>{locked ? <Note icon="shield">Yetkisi doğrulanmış ilanda marka, seri ve yıl değiştirilemez.</Note> : <CategoryPick value={v.category} onChange={(c) => { if (c !== v.category) { setV({ ...noVehicle, category: c }); setAttrs({}); setPanels({}); } }} />}{errors.category ? <p className="err">{errors.category}</p> : null}</section>{v.category && !locked ? <section className="stack"><h2>Hangi model?</h2><VehicleFields value={v} onChange={setV} errors={errors} /></section> : null}{v.category ? <Note kind="ok" icon="check">Tüm kategorilerde ilan vermek %100 ücretsizdir. Taslağını oluşturup doğrulamaları tamamladıktan sonra ilanını ücretsiz yayımlayabilirsin.</Note> : null}</> : null}
      {step === 1 ? <>
        <section className="stack"><h2>Temel bilgiler</h2><div className="two">{cat?.usage ? <Num label={`${usageLabel(v.category)}${cat.usage === 'km' ? ' *' : ''}`} unit={cat.usage} value={usage} onChange={setUsage} error={errors.usage} /> : null}<AttrFields attrs={need} value={attrs} onChange={setAttrs} errors={errors} />{cat?.eids && !locked ? <Text label={mode === 'kapali' ? 'Plaka (isteğe bağlı)' : 'Plaka'} value={plate} onChange={setPlate} placeholder="34 ABC 123" error={errors.plate} hint="İlanda herkese gösterilmez, şifreli saklanır." maxLength={15} /> : null}</div></section>
        <section className="stack"><h2>Taşıt nerede?</h2><div className="two"><CityPick city={city} district={district} onChange={(c, d) => { setCity(c); setDistrict(d); }} errors={errors} /></div></section>
        {cat?.panels ? <section className="stack"><h2>Boya ve değişen</h2><ExpertiseScanner onPanels={(p) => setPanels((cur) => ({ ...cur, ...p }))} /><p className="soft">Parçaya dokun, durumunu seç.</p><div className="scheme"><Scheme value={panels} onPick={setPanel} /><div className="stack"><p className="b">{panelSummary(panels) ?? 'Henüz işaretlenmedi'}</p><SchemeKey /><button type="button" className="btn s" onClick={() => setPanels(Object.fromEntries(PANELS.map(([k]) => [k, panels[k] ?? 'orijinal'])))}>Kalan parçalar orijinal</button></div></div></section> : null}
        {equip.length ? <section className="two"><AttrFields attrs={equip} value={attrs} onChange={setAttrs} errors={errors} /></section> : null}
        <section className="stack"><h2>Ek bilgiler</h2><p className="soft">Zorunlu değil. Doldurdukça ilanının şeffaflık karnesi yükselir.</p><div className="two"><AttrFields attrs={more} value={attrs} onChange={setAttrs} errors={errors} /></div></section></> : null}
      {step === 2 && id ? <Photos id={id} category={v.category} photos={photos} onChange={setPhotos} /> : null}
      {step === 3 ? <><section className="stack"><Num label="Satış fiyatı" unit="TL" value={price} onChange={setPrice} error={errors.price} />{val ? <Note icon="gauge">Sitedeki {val.count} benzer ilana göre {formatPrice(val.low)} ile {formatPrice(val.high)} arası beklenir. <button type="button" className="link" onClick={() => setPrice(val.mid)}>{formatPrice(val.mid)} yaz</button></Note> : null}<UrgentToggle checked={isUrgent} onChange={setIsUrgent} />{attrs.takas && id && listing ? <Note icon="compare">Takasa açık seçili: <button type="button" className="link" onClick={() => setTradeOpen(true)}>İkili / üçlü takas koşullarını şimdi belirle</button></Note> : null}</section><Text label="İlan başlığı" value={title} onChange={setTitle} maxLength={90} error={errors.title} hint={`${title.length}/90. Örnek: 2019 Fiat Egea 1.4 Fire Easy, servis bakımlı`} /><div className="row between"><span className="small soft">Yazmakla uğraşma, konuşarak ilanını yazdır:</span><VoiceMicButton label="Konuşarak Açıklama Yaz" onText={(txt) => setDesc(txt)} /></div><Area label="Açıklama" value={desc} onChange={setDesc} maxLength={5000} error={errors.description} hint={`${nf.format(desc.length)}/5.000. Bakım, masraf, kusur ve satış nedenini yaz. Telefon numarası ve bağlantı yazma.`} /></> : null}
      {step === 4 && listing ? <>
        <section className="box stack"><div className="item" style={{ border: 0, padding: 0 }}>{photos[0] ? <img src={photos[0].thumb} alt="" /> : <span className="noimg" />}<div className="stack-s"><h3>{listing.title || 'Başlık yok'}</h3><p className="price">{listing.price ? formatPrice(listing.price) : 'Fiyat yok'}</p><p className="soft small">{listing.year}{listing.usage !== null ? `, ${nf.format(listing.usage)} ${cat?.usage}` : ''}, {photos.length} fotoğraf</p></div></div>{listing.status !== 'taslak' ? <p className="small soft">Durum: {STATUS_LABEL[listing.status]}{listing.rejectReason ? `. ${listing.rejectReason}` : ''}</p> : null}</section>
        {stop.length ? <section className="stack"><h2>Yayından önce tamamla</h2><ul className="todo">{stop.map((i) => <li key={i.field + i.text}><Icon n="warn" /><span>{i.text}</span>{i.field === 'email' ? <button className="btn s sea" onClick={() => setVerify('email')}>Doğrula</button> : i.field === 'phone' ? <button className="btn s sea" onClick={() => setVerify('phone')}>Doğrula</button> : i.field === 'eids' ? (mode !== 'kapali' && !stop.some((x) => ['plate', 'phone', 'email'].includes(x.field)) ? <button className="btn s sea" onClick={eids}>e-Devlet ile doğrula</button> : null) : <button className="btn s" onClick={() => go(FIELD_STEP[i.field] ?? 1)}>Düzelt</button>}</li>)}</ul>{stop.some((i) => i.field === 'eids') ? <p className="soft small">{verifyCopy[mode]}</p> : null}</section> : <Note kind="ok" icon="check">Her şey tamam! {verified ? 'İlan yetkin doğrulandı. ' : ''}Gönderdiğinde ilanının durumu kontrol edilir; yayına alınır veya inceleme kuyruğuna gider.</Note>}
        {warn.length ? <section className="stack"><h2>İstersen güçlendir</h2><ul className="todo soft">{warn.map((i) => <li key={i.field + i.text}><Icon n="info" /><span>{i.text}</span>{i.field === 'phone' || i.field === 'email' ? <Link className="btn s line" href="/hesabim?bolum=bilgiler">Profil</Link> : i.field === 'eids' ? null : <button className="btn s line" onClick={() => go(FIELD_STEP[i.field] ?? 1)}>Aç</button>}</li>)}</ul></section> : null}
        <ConsistencyPanel listingId={listing.id} autoRun onJumpField={(fld) => go(FIELD_STEP[fld] ?? 1)} />
        <SocialPublishPreSelector selected={autoPlatforms} onToggle={togglePlatform} />
        {davet ? <section className="box stack-s"><Check checked={consent} onChange={setConsent}>Bu taşıtın sahibi veya satış yetkilisi benim. Bilgilerimin ve fotoğraflarımın bu ilan için NeyeBinsem.com’da ücretsiz yayınlanmasına onay veriyorum.</Check><p className="small soft">Onayını istediğin an İlanlarım sayfasından ilanı silerek geri alabilirsin. <Link className="link" href="/sayfa/aydinlatma-metni" target="_blank">KVKK aydınlatma metni</Link></p></section> : null}</> : null}
      <div className="row between barline">{step ? <button className="btn line" onClick={() => go(step - 1)} disabled={busy}>Geri</button> : <span />}{step < 4 ? <button className="btn main" onClick={next} disabled={busy}>{busy ? 'Kaydediliyor…' : 'Devam et'}</button> : <button className="btn main" onClick={submit} disabled={busy || stop.length > 0 || !consent}>{listing && ['yayinda', 'incelemede'].includes(listing.status) ? 'Kaydet' : listing && ['durduruldu', 'suresi-doldu'].includes(listing.status) ? 'Yeniden gönder' : 'İlanı yayınla'}</button>}</div>
      </div>
      {id && step ? <p className="small soft">Her adımda taslağın kaydedilir, <Link className="link" href="/hesabim">İlanlarım</Link> sayfasından devam edebilirsin.</p> : null}
      {tradeOpen && listing ? <ListingTradeSheet listing={listing} onClose={() => setTradeOpen(false)} /> : null}
      {panel ? <Sheet title={PANELS.find(([k]) => k === panel)![1]} onClose={() => setPanel(null)}><div className="pick">{PANEL_STATES.map(([k, l]) => <button key={k} aria-pressed={panels[panel] === k} onClick={() => { setPanels({ ...panels, [panel]: k }); setPanel(null); }}>{l}</button>)}</div></Sheet> : null}
      {verify === 'email' ? <Sheet title="E-postanı doğrula" onClose={() => setVerify(null)}><CodeForm auto send={() => api.sendEmailCode()} verify={(c) => api.verifyEmail(c)} onDone={() => { setVerify(null); void s.refresh(); void load(id!, false); }} /></Sheet> : null}
      {verify === 'phone' ? <Sheet title="Telefonunu doğrula" onClose={() => { setVerify(null); setPhoneSent(false); }}>{phoneSent ? <CodeForm auto send={() => api.sendPhoneCode(phone)} verify={(c) => api.verifyPhone(c)} onDone={() => { setVerify(null); setPhoneSent(false); void s.refresh(); void load(id!, false); }} /> : <form className="stack" onSubmit={(e) => { e.preventDefault(); setPhoneSent(true); }}><Text label="Cep telefonun" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={setPhone} placeholder="05xx xxx xx xx" /><button className="btn main block" disabled={phone.replace(/\D/g, '').length < 10}>Kod gönder</button></form>}</Sheet> : null}
    </div>
  );
}
/** Fotoğraflar: hızlı akışta taslak ilk fotoğrafta açılır; önizleme, silme, sıra ve kapak basit tutulur. */
function QuickPhotos({ id, category, photos, onChange, onAdd, onAddGuided, left }: { id: number | null; category: string; photos: Photo[]; onChange: (p: Photo[]) => void; onAdd: (f: File[]) => void; onAddGuided: (blob: Blob, angle: string, masked: boolean) => Promise<void>; left: number }) {
  const s = useStore();
  const [guide, setGuide] = useState(false);
  const move = (i: number, d: number) => { const n = [...photos]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x!); onChange(n); void s.run(() => api.orderPhotos(id!, n.map((p) => p.id))); };
  return <div className="stack"><div className="row between" style={{ gap: 10 }}><p className="soft">İlk fotoğraf kapaktır. Konum bilgisi fotoğraftan silinir. Bir fotoğrafla başlayabilirsin.</p><button type="button" className="btn s line" onClick={() => setGuide(true)}><Icon n="camera" />Rehberli Çekim</button></div>
    <div className="ups">{photos.map((p, i) => <figure key={p.id}><img src={p.thumb} alt={`${i + 1}. fotoğraf`} />{i === 0 ? <span className="tag solid" style={{ position: 'absolute', top: 6, left: 6 }}>Kapak</span> : p.angleTag ? <span className="tag" style={{ position: 'absolute', top: 6, left: 6 }}>{p.angleTag}</span> : null}<button type="button" className="x" aria-label={`${i + 1}. fotoğrafı sil`} onClick={() => void s.run(async () => { await api.deletePhoto(id!, p.id); onChange(photos.filter((x) => x.id !== p.id)); })}><Icon n="x" /></button><div className="mv">{i ? <button type="button" aria-label="Öne al" onClick={() => move(i, -1)}><Icon n="left" /></button> : null}{i < photos.length - 1 ? <button type="button" aria-label="Geriye al" onClick={() => move(i, 1)}><Icon n="right" /></button> : null}</div></figure>)}
      <label className="add"><input type="file" className="sr" accept="image/*" multiple disabled={left > 0} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; onAdd(f); }} /><Icon n="camera" />{left ? `${left} yükleniyor…` : 'Fotoğraf ekle'}</label></div>
    {guide ? <GuidedPhotoModal category={category} existingPhotos={photos} onUpload={onAddGuided} onClose={() => setGuide(false)} /> : null}</div>;
}

const suggLabel = (x: VisionVehicle) =>
  [x.estimatedYear, x.brandName ?? x.brand, x.seriesName ?? x.series, x.color, x.body].filter(Boolean).join(' ') || 'taşıtı';

/** Facebook / sosyal ağ gönderisi kolaylığında hızlı ilan: fotoğraf yükle, doğal dille yaz, yapay zekâ otomatik doldursun; dilediğin alanı tek tıkla düzelt. */
function QuickForm({ onFull, startId }: { onFull: (id: number) => void; startId?: number | null }) {
  const s = useStore();
  const [id, setId] = useState<number | null>(startId ?? null);
  const [title, setTitle] = useState(''); const [desc, setDesc] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]); const [left, setLeft] = useState(0);
  const photosRef = useRef(photos); photosRef.current = photos;
  const descRef = useRef(desc); descRef.current = desc;
  const titleRef = useRef(title); titleRef.current = title;
  const [v, setV] = useState<Vehicle>({ ...noVehicle, category: 'otomobil' }); const [usage, setUsage] = useState<number | null>(null);
  const [city, setCity] = useState(0); const [district, setDistrict] = useState('');
  const [price, setPrice] = useState<number | null>(null); const [attrs, setAttrs] = useState<Attrs>({});
  const [panels, setPanels] = useState<PanelMap>({});
  const [panelPick, setPanelPick] = useState<string | null>(null);
  const [isUrgent, setIsUrgent] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [textReviewed, setTextReviewed] = useState(false);
  const [sugg, setSugg] = useState<VisionVehicle | null>(null);
  const [aiAppliedNote, setAiAppliedNote] = useState<string | null>(null);
  const [aiDraftDesc, setAiDraftDesc] = useState<string | null>(null);
  const [multi, setMulti] = useState<VisionVehicle[] | null>(null);
  const [irrelevant, setIrrelevant] = useState(false);
  const [noService, setNoService] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [more, setMore] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(!startId);
  const [loadError, setLoadError] = useState(false);
  const [done, setDone] = useState<false | 'yayinda' | 'incelemede'>(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [verify, setVerify] = useState<'email' | 'phone' | null>(null);
  const [phone, setPhone] = useState('');
  const [phoneSent, setPhoneSent] = useState(false);
  const [autoPlatforms, setAutoPlatforms] = useState<SocialPlatformId[]>([]);
  const togglePlatform = (pid: SocialPlatformId) => setAutoPlatforms((cur) => (cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid]));
  const recBusy = useRef(false);
  const autoFilledOnce = useRef(false);
  const draftRequest = useRef<Promise<number> | null>(null);

  // Giriş sonrası aynı hızlı taslağa dönüldüğünde metin ve fotoğraflar sunucudan geri yüklenir.
  useEffect(() => {
    if (!startId) return;
    let live = true;
    void api.myListing(startId).then((r) => {
      if (!live) return;
      const l = r.listing;
      if (!l) throw new Error('Taslak bulunamadı');
      setTitle(l.title ?? ''); setDesc(l.description ?? ''); setPhotos(l.photos ?? []);
      setV({ category: l.category ?? '', brand: l.brand ?? '', series: l.series ?? '', model: l.model ?? null, year: l.year || null, brandName: l.brandName ?? '', seriesName: l.seriesName ?? '' });
      setUsage(l.usage ?? null); setCity(l.city || 0); setDistrict(l.district ?? ''); setPrice(l.price || null); setAttrs(l.attrs ?? {});
      setPanels(l.panels ?? {}); setIsUrgent(Boolean(l.isUrgent));
      setConfirmed(!!l.category);
    }).catch(() => {
      if (live) { setLoadError(true); s.toast('Kaydedilmiş taslak açılamadı. Eski taslak ezilmedi.'); }
    }).finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [startId]); // eslint-disable-line react-hooks/exhaustive-deps

  const ensure = async (): Promise<number> => {
    const text = { title: title.trim(), description: desc };
    if (id) { await api.updateQuickDraft(id, text); return id; }
    if (draftRequest.current) return draftRequest.current;
    const request = api.quickDraft(text).then((r) => {
      setId(r.id);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href); url.searchParams.set('id', String(r.id)); url.searchParams.set('quick', '1');
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
      return r.id;
    }).finally(() => { draftRequest.current = null; });
    draftRequest.current = request;
    return request;
  };

  const applyOption = (category: string, key: string, value: string | null | undefined) => {
    if (!value) return;
    const a = attrsFor(category).find((x) => x.key === key);
    const hit = a?.options?.find(([v0, l]) => fold(l) === fold(value) || v0 === fold(value) || fold(l).includes(fold(value)));
    if (hit) setAttrs((cur) => ({ ...cur, [key]: hit[0] }));
  };
  const applySuggestion = (x: VisionVehicle, isAuto = false) => {
    const nextCat = x.category ?? (v.category || 'otomobil');
    setV((cur) => ({
      ...cur,
      category: x.category ?? (cur.category || 'otomobil'),
      brand: x.brandSlug || cur.brand,
      series: x.seriesSlug || cur.series,
      model: null,
      year: cur.year ?? x.estimatedYear ?? null,
      brandName: x.brandName || cur.brandName,
      seriesName: x.seriesName || cur.seriesName,
    }));
    if (nextCat) {
      applyOption(nextCat, 'kasa', x.body);
      applyOption(nextCat, 'suv_tip', x.body);
      applyOption(nextCat, 'van_tip', x.body);
      applyOption(nextCat, 'renk', x.color);
    }
    if (x.suggestedTitle && !titleRef.current.trim()) {
      setTitle(x.suggestedTitle);
    }
    if (x.suggestedDescription) {
      setAiDraftDesc(x.suggestedDescription);
      const curDesc = descRef.current.trim();
      if (!curDesc) {
        setDesc(x.suggestedDescription);
      } else if (curDesc.length < 45 && !curDesc.includes(x.suggestedDescription)) {
        setDesc(`${curDesc}\n\n${x.suggestedDescription}`);
      }
    }
    setAiAppliedNote(
      `Fotoğraftan ${suggLabel(x)} algılandı ve alanlara otomatik yazıldı. Yanlış bir bilgi varsa hemen aşağıdan değiştirebilirsin.`,
    );
    if (!isAuto) setConfirmed(true);
    setMore(true);
    setSugg(null);
    setMulti(null);
    setIrrelevant(false);
  };

  // Fotoğraflar yüklenir yüklenmez Gemini Flash-Lite arka planda aracı tanır ve alanları otomatik doldurur
  const recognize = async () => {
    if (recBusy.current || !id || confirmed || noService || !photosRef.current.length) return;
    recBusy.current = true;
    setAnalyzing(true);
    try {
      const r = await api.recognize(id);
      if (r.status === 'hizmet-yok') { setNoService(true); return; }
      const first = r.results.find((x) => x.vehicles?.length || x.irrelevant || x.multiple);
      if (!first) return;
      if (first.multiple && (first.vehicles?.length ?? 0) > 1) {
        setMulti(first.vehicles!.slice(0, 4));
      } else if (first.irrelevant) {
        setIrrelevant(true);
      } else if (first.vehicles?.length) {
        const hit = first.vehicles[0]!;
        if (!autoFilledOnce.current && !v.brand) {
          autoFilledOnce.current = true;
          applySuggestion(hit, true);
        } else {
          setSugg(hit);
        }
      }
    } catch { /* sessizce geç: kullanıcı yazmaya devam eder */ }
    finally { recBusy.current = false; setAnalyzing(false); }
  };
  useEffect(() => { void recognize(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [photos.length, id, confirmed, noService]);
  const applyText = (f: ReturnType<typeof parseFacts>, overwrite = false) => {
    setV((x) => ({
      ...x,
      category: overwrite ? f.category ?? '' : x.category || f.category || '',
      brand: overwrite ? f.brand ?? '' : x.brand || f.brand || '',
      series: overwrite ? f.series ?? '' : x.series || f.series || '',
      year: overwrite ? f.year ?? null : x.year ?? f.year ?? null,
      brandName: overwrite ? f.brandName ?? '' : x.brandName || f.brandName || '',
      seriesName: overwrite ? f.seriesName ?? '' : x.seriesName || f.seriesName || '',
    }));
    if (overwrite) {
      setUsage(f.km ?? null); setPrice(f.price ?? null); setCity(f.city ?? 0); setDistrict(f.district ?? '');
    } else {
      if (f.km !== undefined) setUsage((x) => x ?? f.km!);
      if (f.price !== undefined) setPrice((x) => x ?? f.price!);
      if (f.city) { setCity((x) => x || f.city!); setDistrict((d) => d || f.district || ''); }
    }
    setAttrs((cur) => ({ ...cur, ...(f.fuel && (overwrite || cur.yakit === undefined) ? { yakit: f.fuel } : {}), ...(f.gear && (overwrite || cur.vites === undefined) ? { vites: f.gear } : {}), ...(f.body && (overwrite || cur.kasa === undefined) ? { kasa: f.body } : {}), ...(f.color && (overwrite || cur.renk === undefined) ? { renk: f.color } : {}) }));
    setConfirmed(true); setTextReviewed(true); setSugg(null); setMulti(null); setIrrelevant(false);
  };

  const parsedText = useMemo(() => parseListingFacts(title, desc), [title, desc]);
  const textFacts = parsedText.facts;
  const textConflict = parsedText.conflicts[0] ?? null;
  useEffect(() => { setTextReviewed(false); }, [title, desc]);
  useEffect(() => {
    if (done || (!title.trim() && !desc.trim())) return;
    // Metin yazılır yazılmaz taslak oluşturulur; giriş/oturum dönüşünde de korunur.
    const timer = setTimeout(() => { void ensure().catch(() => {}); }, 700);
    return () => clearTimeout(timer);
  }, [id, title, desc, done]); // eslint-disable-line react-hooks/exhaustive-deps
  const conflict = confirmed || !sugg ? null : factConflict(textFacts, sugg);
  const cat = getCategory(v.category);
  const need = cat ? attrsFor(v.category).filter((a) => a.required) : [];
  const summaryYear = v.year ?? textFacts.year;
  const summaryCity = city || textFacts.city || 0;
  const summaryPrice = price ?? textFacts.price;
  const summary = [
    [v.brandName || textFacts.brandName, v.seriesName || textFacts.seriesName].filter(Boolean).join(' ').trim(),
    attrs.kasa !== undefined ? attrsFor(v.category).find((a) => a.key === 'kasa')?.options?.find(([x]) => x === attrs.kasa)?.[1] : '',
    summaryYear ? String(summaryYear) : '',
    summaryCity ? provinceName(summaryCity) : '',
    summaryPrice ? `${nf.format(summaryPrice)} TL` : '',
  ].filter(Boolean).join(' · ');

  const addGuided = async (blob: Blob, angle: string, masked: boolean) => {
    const did = await ensure();
    const p = await api.uploadPhoto(did, blob, { angle, masked });
    setPhotos((cur) => [...cur, p]);
  };

  const add = async (files: File[]) => {
    setLeft(files.length);
    for (const f of files) {
      try {
        const did = await ensure();
        const blob = await shrink(f);
        const p = await api.uploadPhoto(did, blob);
        setPhotos((cur) => [...cur, p]);
      } catch (x) { s.toast((x as Error).message); }
      setLeft((n) => n - 1);
    }
  };

  const share = async () => {
    setBusy(true);
    try {
      // Paylaşım denemeden önce metni taslağa yaz; doğrulama hatasında da korunur.
      const did = await ensure();
      if (textConflict && !textReviewed) {
        setMore(true); s.toast(textConflict.message); return;
      }
      // Kullanıcının yazdığından alınabilecekleri doldur; var olan değerleri ezme.
      const f = textFacts;
      const mV: Vehicle = { ...v, category: v.category || f.category || '', brand: v.brand || f.brand || '', series: v.series || f.series || '', year: v.year ?? f.year ?? null, brandName: v.brandName || f.brandName || '', seriesName: v.seriesName || f.seriesName || '' };
      const mCat = getCategory(mV.category);
      const mUsage = mCat?.usage ? usage ?? f.km ?? null : null;
      const mCity = city || f.city || 0; const mDistrict = district || f.district || '';
      const mPrice = price ?? f.price ?? null;
      const mAttrs: Attrs = { ...attrs, ...(f.fuel && attrs.yakit === undefined ? { yakit: f.fuel } : {}), ...(f.gear && attrs.vites === undefined ? { vites: f.gear } : {}), ...(f.body && attrs.kasa === undefined ? { kasa: f.body } : {}), ...(f.color && attrs.renk === undefined ? { renk: f.color } : {}) };
      setV(mV); setUsage(mUsage); setCity(mCity); setDistrict(mDistrict); setPrice(mPrice); setAttrs(mAttrs);
      const e: Record<string, string> = {};
      if (!mCat) e.category = 'Geçerli bir kategori seç.';
      if (!mV.brand) e.brand = 'Marka seç.';
      if (!mV.series) e.series = 'Seri seç.';
      if (!mV.year) e.year = 'Model yılı kaç?';
      if (!mCity) e.city = 'İl seç.';
      if (!mDistrict) e.district = 'İlçe seç.';
      if (mCat?.usage === 'km' && mUsage === null) e.usage = 'Kilometreyi yaz.';
      if (!(mPrice !== null && mPrice >= 100)) e.price = 'Fiyat yaz.';
      const generatedTitle = !title.trim() && mV.year && (mV.brandName || mV.seriesName)
        ? suggestTitle({ brandName: mV.brandName, seriesName: mV.seriesName, year: mV.year }) : title.trim();
      if (generatedTitle.length < 10) e.title = 'Başlık en az 10 karakter olmalı.';
      else if (generatedTitle.length > 90) e.title = 'Başlık en fazla 90 karakter olabilir.';
      if (generatedTitle !== title.trim()) setTitle(generatedTitle);
      if (desc.trim().length < 40) e.description = 'Açıklama en az 40 karakter olmalı.';
      if (!photosRef.current.length) e.photos = 'En az bir fotoğraf ekle.';
      setErrors(e);
      if (Object.keys(e).length) { setMore(true); s.toast('Paylaşmadan önce işaretli bilgileri tamamla.'); return; }
      const b: DraftInput = { category: mV.category, brand: mV.brand, series: mV.series, model: mV.model, year: mV.year!, title: generatedTitle, description: desc.trim(), price: mPrice ?? 0, usage: mUsage, city: mCity, district: mDistrict, attrs: mAttrs, panels, isUrgent };
      await api.saveListing(did, b, null);
      const r = await api.submitListing(did) as { status?: 'yayinda' | 'incelemede' };
      const st = r.status ?? 'incelemede';
      setDone(st);
      if (st === 'yayinda' && autoPlatforms[0]) {
        void triggerSocialShare(
          autoPlatforms[0],
          {
            id: did,
            title: generatedTitle,
            year: mV.year,
            price: mPrice,
            usage: mUsage,
            city: mCity,
            district: mDistrict,
            thumb: photosRef.current[0]?.url ?? photosRef.current[0]?.thumb ?? null,
            isUrgent,
          },
          s.toast,
        );
      }
    } catch (x) {
      if (x instanceof ApiError) {
        if (x.fields?.email) { setVerify('email'); return; }
        if (x.fields?.phone) { setVerify('phone'); return; }
        if (Object.keys(x.fields ?? {}).length) { setErrors(x.fields); setMore(true); }
      }
      s.toast((x as Error).message);
    } finally { setBusy(false); }
  };

  if (loadError) return <div className="wrap sec"><div className="box stack"><p>Kaydedilmiş taslak açılamadı. Eski taslağın üzerine yazılmadı.</p><div className="row"><button type="button" className="btn main" onClick={() => window.location.reload()}>Yeniden dene</button><Link className="btn line" href="/ilan-ver">Yeni taslak</Link></div></div></div>;
  if (!ready) return <div className="wrap sec"><span role="status" className="soft">Taslağın yükleniyor…</span></div>;
  if (done) return (
    <div className="wrap sec">
      <div className="mid stack" style={{ gap: 20 }}>
        <div className="auth-card stack" style={{ textAlign: 'center', justifyItems: 'center' }}>
          <Icon n="check" className="huge" />
          <h1>{done === 'yayinda' ? 'İlanın yayında' : 'İlanın incelemede'}</h1>
          <p className="soft">{done === 'yayinda' ? 'İlanın yayına alındı. Aşağıdaki sosyal ağ logolarından aracının markalı tasarımını tek tıkla paylaşabilirsin.' : 'Kontrol tamamlandığında yayına alınır ve sana bildirim göndeririz.'}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            {done === 'yayinda' && id ? <Link className="btn main" href={`/ilan/${id}`}>İlanı aç</Link> : null}
            <Link className={`btn ${done === 'yayinda' ? 'line' : 'main'}`} href="/hesabim">İlanlarım</Link>
          </div>
        </div>
        {id ? (
          <SocialSharePanel
            showCardPreview
            item={{
              id,
              title,
              year: v.year ?? textFacts.year ?? null,
              price: price ?? textFacts.price ?? null,
              usage: usage ?? textFacts.km ?? null,
              city: city || textFacts.city || 0,
              district: district || textFacts.district || '',
              thumb: photos[0]?.url ?? photos[0]?.thumb ?? null,
              isUrgent,
            }}
          />
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="wrap sec mid stack" style={{ gap: 20 }}>
      <div className="fb-post-card stack" style={{ gap: 18 }}>
        <div className="fb-post-head">
          <span className="fb-avatar"><Icon n="camera" /></span>
          <div>
            <h1>Hızlı taşıt ilanı oluştur</h1>
            <p className="soft small">Fotoğrafları yükle ve kısaca anlat. Marka, model, yıl, renk ve açıklama otomatik doldurulur; istediğin alanı aşağıdan değiştirebilirsin.</p>
          </div>
        </div>

        <QuickPhotos id={id} category={v.category || 'otomobil'} photos={photos} onChange={setPhotos} onAdd={(f) => void add(f)} onAddGuided={addGuided} left={left} />
        {errors.photos ? <p className="err">{errors.photos}</p> : null}

        {analyzing ? (
          <Note icon="spark"><span className="loading-pulse" role="status">Gemini Flash-Lite fotoğraflardan aracın marka, model, yıl ve rengini analiz ediyor…</span></Note>
        ) : null}

        {aiAppliedNote ? (
          <Note kind="ok" icon="spark">
            {aiAppliedNote}
            <div className="row" style={{ marginTop: 8, gap: 8 }}>
              <button type="button" className="btn s line" onClick={() => setPickOpen(true)}>Marka / Modeli Değiştir</button>
              {aiDraftDesc && desc.trim() !== aiDraftDesc ? (
                <button type="button" className="btn s line" onClick={() => setDesc(aiDraftDesc)}>Yapay zekâ açıklamasını yeniden yaz</button>
              ) : null}
            </div>
          </Note>
        ) : null}

        <div className="row between" style={{ gap: 10 }}>
          <span className="small b">İster yaz, ister mikrofona konuşarak ilanını yazdır:</span>
          <VoiceMicButton
            label="Konuşarak İlan Yaz"
            onText={(txt) => setDesc(txt)}
            onFinal={(txt) => {
              const parsed = parseListingFacts(titleRef.current, txt);
              applyText(parsed.facts);
            }}
          />
        </div>

        <Area
          label="Ne satıyorsun? (Facebook gönderisi yazar gibi rahatça yaz)"
          value={desc}
          onChange={setDesc}
          maxLength={5000}
          error={errors.description}
          placeholder={'Örn: Beyaz dizel otomatik 145 bin km, Ankara Çankaya, fiyat 920 bin TL.\nBakımları yeni yapıldı, temiz aile aracı...'}
          hint={`${nf.format(desc.length)}/5.000. Fotoğraf yüklediğinde veya mikrofona konuştuğunda yapay zekâ alanları otomatik doldurur; sen istediğin gibi değiştirebilirsin.`}
        />

        <UrgentToggle checked={isUrgent} onChange={setIsUrgent} />

        {cat?.panels ? (
          <div className="stack-s">
            <ExpertiseScanner onPanels={(p) => setPanels((cur) => ({ ...cur, ...p }))} />
            {Object.keys(panels).length > 0 ? (
              <div className="scheme" style={{ marginTop: 8 }}>
                <Scheme value={panels} onPick={setPanelPick} />
                <div className="stack-s">
                  <p className="b">{panelSummary(panels)}</p>
                  <SchemeKey />
                  <p className="small soft">Düzeltmek istediğin parçaya dokunabilirsin.</p>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <Text
          label="İlan Başlığı (Otomatik oluşturulur, istersen değiştir)"
          value={title}
          onChange={setTitle}
          maxLength={90}
          error={errors.title}
          placeholder="Örn: 2020 Fiat Egea 1.6 Multijet Otomatik — Temiz"
          hint={`${title.length}/90. Boş bırakırsan araç bilgilerinden otomatik başlık üretilir.`}
        />

        {textConflict && !textReviewed ? <Note kind="warn" icon="warn">{textConflict.message}<div className="row" style={{ marginTop: 8 }}><button type="button" className="btn s main" onClick={() => { setTextReviewed(true); setMore(true); }}>Özeti kontrol et</button></div></Note> : null}
        {conflict ? <Note kind="warn" icon="warn">{conflict}<div className="row" style={{ marginTop: 8, gap: 8 }}><button type="button" className="btn s main" onClick={() => applySuggestion(sugg!)}>Fotoğraftaki doğru</button><button type="button" className="btn s line" onClick={() => applyText(textFacts, true)}>Yazdığım metindeki doğru</button></div></Note>
          : multi ? <Note kind="warn" icon="warn">Fotoğrafta birden fazla araç görünüyor. Hangisini satıyorsun?<div className="row" style={{ marginTop: 8, gap: 8, flexWrap: 'wrap' }}>{multi.map((x, i) => <button key={i} type="button" className="btn s line" onClick={() => applySuggestion(x)}>{suggLabel(x)}</button>)}</div></Note>
          : sugg ? <Note kind="ok" icon="spark">Aracını <b>{suggLabel(sugg)}</b> olarak tanıdım.{sugg.era ? <span className="small"> ({sugg.era})</span> : null}<div className="row" style={{ marginTop: 8, gap: 8 }}><button type="button" className="btn s main" onClick={() => applySuggestion(sugg)}>Bilgileri Uygula</button><button type="button" className="btn s line" onClick={() => setPickOpen(true)}>Kendim Seçeyim</button></div></Note>
          : irrelevant ? <Note icon="info">Fotoğrafta taşıt tam seçilemedi. Aşağıdaki kutulardan marka ve modeli doğrudan seçebilirsin.</Note> : null}

        {summary ? (
          <div className="fb-summary-pill">
            <span><Icon n="check" /> <b>Algılanan Özet:</b> {summary}</span>
            <button type="button" className="btn s line" onClick={() => { applyText(textFacts); setMore(true); }}>Metinden Güncelle</button>
          </div>
        ) : null}

        <div className="row between barline">
          <button type="button" className="link" onClick={() => setMore((x) => !x)}>
            {more ? 'Araç bilgisi kutularını gizle' : 'Araç bilgilerini kontrol et / düzelt'}
          </button>
          <span className="small soft">Yapay zekânın doldurduğu her alanı aşağıdan değiştirebilirsin.</span>
        </div>

        {more ? (
          <section className="fb-edit-grid stack" style={{ gap: 16 }}>
            <div className="row between">
              <h2 style={{ fontSize: 18 }}>Araç Bilgileri (Kontrol Et / Müdahale Et)</h2>
              <button type="button" className="btn s line" onClick={() => setPickOpen(true)}>Kategori Değiştir ({cat?.short ?? 'Seç'})</button>
            </div>
            {v.category ? <VehicleFields value={v} onChange={(nv) => { setV(nv); setConfirmed(true); }} errors={errors} /> : <CategoryPick value={v.category} onChange={(c) => { setV({ ...noVehicle, category: c }); setAttrs({}); }} />}
            <div className="two">
              {cat?.usage ? <Num label={`${usageLabel(v.category)}${cat.usage === 'km' ? ' *' : ''}`} unit={cat.usage} value={usage ?? textFacts.km ?? null} onChange={setUsage} error={errors.usage} /> : null}
              <Num label="Satış fiyatı *" unit="TL" value={price ?? textFacts.price ?? null} onChange={setPrice} error={errors.price} />
            </div>
            <div className="two">
              <CityPick city={city || textFacts.city || 0} district={district || textFacts.district || ''} onChange={(c, d) => { setCity(c); setDistrict(d); }} errors={errors} />
            </div>
            {need.length ? <section className="two"><AttrFields attrs={need} value={attrs} onChange={setAttrs} errors={errors} /></section> : null}
            {Object.keys(errors).length ? <Note kind="bad" icon="warn">Paylaşmadan önce kırmızı işaretli eksik kutuları tamamla.</Note> : null}
          </section>
        ) : null}

        {id && photos.length > 0 ? <ConsistencyPanel listingId={id} onJumpField={() => setMore(true)} /> : null}

        <SocialPublishPreSelector selected={autoPlatforms} onToggle={togglePlatform} />

        <button type="button" className="btn main block" style={{ minHeight: 48, fontSize: 15 }} onClick={() => void share()} disabled={busy}>
          <Icon n="send" />
          {busy ? 'Yayınlanıyor…' : 'İlanı yayınla'}
        </button>

        <p className="small soft">
          Boya-değişen şeması ve tüm teknik donanım kutuları için{' '}
          <button type="button" className="link" onClick={() => { void ensure().then(onFull).catch((x) => s.toast((x as Error).message)); }} disabled={busy}>
            ayrıntılı formu
          </button>{' '}
          açabilirsin; yazdıkların ve fotoğrafların korunur.
        </p>
      </div>
      {pickOpen ? <Sheet title="Kategori, marka ve model seç" onClose={() => setPickOpen(false)}><div className="stack" style={{ gap: 16 }}><CategoryPick value={v.category} onChange={(c) => { if (c !== v.category) { setV({ ...noVehicle, category: c }); setAttrs({}); } }} />{v.category ? <VehicleFields value={v} onChange={setV} errors={errors} /> : null}<button type="button" className="btn main block" onClick={() => { if (v.brand) { setConfirmed(true); setSugg(null); setMulti(null); setIrrelevant(false); } setPickOpen(false); }}>Tamam</button></div></Sheet> : null}
      {panelPick ? <Sheet title={PANELS.find(([k]) => k === panelPick)![1]} onClose={() => setPanelPick(null)}><div className="pick">{PANEL_STATES.map(([k, l]) => <button key={k} aria-pressed={panels[panelPick] === k} onClick={() => { setPanels({ ...panels, [panelPick]: k }); setPanelPick(null); }}>{l}</button>)}</div></Sheet> : null}
      {verify === 'email' ? <Sheet title="Yayınlamadan önce e-postanı doğrula" onClose={() => setVerify(null)}><CodeForm auto send={() => api.sendEmailCode()} verify={(c) => api.verifyEmail(c)} onDone={() => { setVerify(null); void s.refresh().then(() => share()); }} /></Sheet> : null}
      {verify === 'phone' ? <Sheet title="Yayınlamadan önce telefonunu doğrula" onClose={() => { setVerify(null); setPhoneSent(false); }}>{phoneSent ? <CodeForm auto send={() => api.sendPhoneCode(phone)} verify={(c) => api.verifyPhone(c)} onDone={() => { setVerify(null); setPhoneSent(false); void s.refresh().then(() => share()); }} /> : <form className="stack" onSubmit={(e) => { e.preventDefault(); setPhoneSent(true); }}><Text label="Cep telefonun" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={setPhone} placeholder="05xx xxx xx xx" /><button className="btn main block" disabled={phone.replace(/\D/g, '').length < 10}>Kod gönder</button></form>}</Sheet> : null}
    </div>
  );
}

export function SellView({ id, quick = false, notice, davet }: { id: number | null; quick?: boolean; notice: { ok: boolean; text: string } | null; davet?: string | null }) {
  // Hızlı taslak dönüşü ?id=...&quick=1 ile aynı sade ekrana açılır; normal düzenleme ayrıntılı forma gider.
  const [mode, setMode] = useState<'quick' | 'full'>((id && !quick) || davet ? 'full' : 'quick');
  const [fullId, setFullId] = useState<number | null>(id);
  return (
    <Member why="Araç veya deniz taşıtı paylaşmak için önce giriş yapmalısın. Giriş yaptıktan sonra hızlı ilan paylaşım ekranı hemen açılır.">
      {mode === 'full' ? <Wizard id={fullId} notice={notice} davet={davet} /> : <QuickForm startId={id} onFull={(did) => {
        setFullId(did); setMode('full');
        if (typeof window !== 'undefined') window.history.replaceState(window.history.state, '', `/ilan-ver?id=${did}`);
      }} />}
    </Member>
  );
}
