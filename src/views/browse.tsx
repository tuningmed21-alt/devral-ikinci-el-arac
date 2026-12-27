'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { attrsFor, COLORS, getAttr, optLabel, type Attr } from '@/domain/attributes';
import { CATEGORIES, getCategory, REALM_NAMES } from '@/domain/categories';
import { catalogFor } from '@/domain/catalog/index';
import { getProvince, PROVINCES_AZ, provinceName } from '@/domain/geo';
import { emptyQuery, FLAGS, queryHref, SORTS, type Query, type Range, type Sort } from '@/domain/query';
import { brandName, headline, seriesName } from '@/domain/headline';
import { fold, nf } from '@/domain/text';
import { SELLER_TYPES, type SearchResult } from '@/domain/types';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import { Card } from './card';
import { BudgetStretchBox } from './budget-stretch';
import { Ask } from './home';
import { Check, Empty, Icon, Sheet, Text } from './ui';
import { artFor } from '@/domain/gorsel';

const flagLabel = (f: string) => FLAGS.find(([k]) => k === f)?.[1] ?? getAttr(f)?.label ?? f;
const rangeLabel = (k: string, q: Query) => {
  const usage = getCategory(q.category)?.usage ?? (q.realm === 'deniz' ? 'saat' : null);
  return (k === 'fiyat' ? ['Fiyat', 'TL'] : k === 'yil' ? ['Model yılı', ''] : k === 'km' ? [usage === 'saat' ? 'Çalışma saati' : 'Kilometre', usage ?? 'km'] : [getAttr(k)?.label ?? k, getAttr(k)?.unit ?? '']) as [string, string];
};
const drop = <T,>(o: Record<string, T>, k: string) => { const n = { ...o }; delete n[k]; return n; };
const flip = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

export function appliedChips(q: Query): { label: string; next: Query }[] {
  const out: { label: string; next: Query }[] = []; const n = { ...q, page: 1 };
  if (q.q) out.push({ label: `“${q.q}”`, next: { ...n, q: '', sort: q.sort === 'ilgi' ? 'yeni' : q.sort } });
  if (q.brands.length > 1) for (const b of q.brands) out.push({ label: brandName(q, b), next: { ...n, brands: q.brands.filter((x) => x !== b), series: [] } }); else for (const b of q.brands) out.push({ label: brandName(q, b), next: { ...n, brands: [], series: [], model: null } });
  for (const s of q.series) out.push({ label: seriesName(q, s), next: { ...n, series: q.series.filter((x) => x !== s), model: null } });
  for (const [k, [a, b]] of Object.entries(q.ranges)) { const [l, u] = rangeLabel(k, q); const f = (x: number) => (k === 'yil' ? String(x) : nf.format(x)); out.push({ label: `${l}: ${a !== null && b !== null ? (a === b ? f(a) : `${f(a)}-${f(b)}`) : a !== null ? `en az ${f(a)}` : `en çok ${f(b!)}`}${u ? ` ${u}` : ''}`, next: { ...n, ranges: drop(q.ranges, k) } }); }
  for (const [k, vs] of Object.entries(q.enums)) for (const v of vs) out.push({ label: optLabel(getAttr(k), v), next: { ...n, enums: { ...q.enums, [k]: vs.filter((x) => x !== v) } } });
  for (const f of q.flags) out.push({ label: flagLabel(f), next: { ...n, flags: q.flags.filter((x) => x !== f) } });
  for (const c of q.cities) out.push({ label: provinceName(c), next: { ...n, cities: q.cities.filter((x) => x !== c), districts: [] } });
  for (const d of q.districts) out.push({ label: d, next: { ...n, districts: q.districts.filter((x) => x !== d) } });
  for (const s of q.sellers) out.push({ label: SELLER_TYPES[s as keyof typeof SELLER_TYPES], next: { ...n, sellers: q.sellers.filter((x) => x !== s) } });
  if (q.days) out.push({ label: q.days === 1 ? 'Son 24 saat' : `Son ${q.days} gün`, next: { ...n, days: null } });
  return out;
}

function Group({ title, count, open, children }: { title: string; count?: number; open?: boolean; children: ReactNode }) {
  return <details open={open || !!count}><summary>{title}{count ? <em>{count}</em> : null}<Icon n="down" /></summary><div>{children}</div></details>;
}

function RangeInput({ k, q, set }: { k: string; q: Query; set: (q: Query) => void }) {
  const cur = q.ranges[k] ?? [null, null]; const [v, sv] = useState<Range>(cur); useEffect(() => sv(cur), [cur[0], cur[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const dec = getAttr(k)?.type === 'dec'; const show = (x: number | null) => (x === null ? '' : k === 'yil' || dec ? String(x).replace('.', ',') : nf.format(x));
  const parse = (s: string) => { if (dec) { const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) ? n : null; } const d = s.replace(/\D/g, ''); return d ? Number(d) : null; };
  const apply = () => { if (v[0] === cur[0] && v[1] === cur[1]) return; const r: Range = v[0] !== null && v[1] !== null && v[0] > v[1] ? [v[1], v[0]] : v; set({ ...q, page: 1, ranges: r[0] === null && r[1] === null ? drop(q.ranges, k) : { ...q.ranges, [k]: r } }); };
  const [l] = rangeLabel(k, q);
  return <div className="pair" onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}>{([0, 1] as const).map((i) => <input key={i} className="in num" style={{ minHeight: 40, padding: '8px 10px', fontSize: 14 }} inputMode={dec ? 'decimal' : 'numeric'} aria-label={`${l}, ${i ? 'en çok' : 'en az'}`} placeholder={i ? 'En çok' : 'En az'} value={show(v[i])} onChange={(e) => { const n = parse(e.target.value); sv(i ? [v[0], n] : [n, v[1]]); }} onBlur={apply} />)}</div>;
}

function Options({ items, on, toggle, searchable }: { items: { v: string; label: string; n?: number; dot?: string }[]; on: string[]; toggle: (v: string) => void; searchable?: boolean }) {
  const [f, set] = useState(''); const list = f ? items.filter((i) => fold(i.label).includes(fold(f))) : items;
  return <>{searchable && items.length > 9 ? <input className="in" style={{ minHeight: 38, padding: '7px 11px', fontSize: 13.5, marginBottom: 6 }} placeholder="Listede ara" aria-label="Listede ara" value={f} onChange={(e) => set(e.target.value)} /> : null}<div className="scrolly">{list.map((i) => <label key={i.v} className={`opt${i.n === 0 && !on.includes(i.v) ? ' zero' : ''}`}><input type="checkbox" checked={on.includes(i.v)} onChange={() => toggle(i.v)} />{i.dot ? <i style={{ width: 14, height: 14, borderRadius: '50%', background: i.dot, boxShadow: 'inset 0 0 0 1px #0003' }} /> : null}<span>{i.label}</span>{i.n !== undefined ? <small className="num">{nf.format(i.n)}</small> : null}</label>)}{list.length ? null : <p className="small soft">Eşleşen yok.</p>}</div></>;
}

export function Filters({ q, set, facets }: { q: Query; set: (q: Query) => void; facets: SearchResult['facets'] }) {
  const cat = getCategory(q.category); const attrs = q.category ? attrsFor(q.category).filter((a) => a.filter) : [];
  const catalog = useMemo(() => (q.category ? catalogFor(q.category) : []), [q.category]);
  const nOf = (k: string, v: string) => facets[k]?.[v] ?? 0; const byCount = <T extends { n?: number; label: string }>(a: T[]) => a.sort((x, y) => (y.n ?? 0) - (x.n ?? 0) || x.label.localeCompare(y.label, 'tr'));
  const brands = q.category ? byCount(catalog.map((b) => ({ v: b.slug, label: b.name, n: nOf('marka', b.slug) }))) : byCount(Object.entries(facets.marka ?? {}).map(([v, n]) => ({ v, label: brandName(q, v), n })));
  const series = byCount((q.category ? catalog.filter((b) => q.brands.includes(b.slug)).flatMap((b) => b.children) : []).map((s) => ({ v: s.slug, label: s.name, n: nOf('seri', s.slug) })));
  const models = q.series.length === 1 ? (catalog.find((b) => b.slug === q.brands[0])?.children.find((s) => s.slug === q.series[0])?.children ?? []) : [];
  const attr = (a: Attr) => {
    if (a.type === 'int' || a.type === 'dec') return <Group key={a.key} title={`${a.label}${a.unit ? ` (${a.unit})` : ''}`} count={q.ranges[a.key] ? 1 : 0}><RangeInput k={a.key} q={q} set={set} /></Group>;
    const on = q.enums[a.key] ?? [];
    return <Group key={a.key} title={a.label} count={on.length} open={['yakit', 'vites'].includes(a.key) || a.key.endsWith('_tip')}><Options items={a.options!.map(([v, label]) => ({ v, label, ...(a.type === 'enum' ? { n: nOf(a.key, v) } : {}), ...(a.key === 'renk' ? { dot: COLORS.find(([c]) => c === v)?.[2] } : {}) })).filter((x) => a.key !== 'renk' || x.n || on.includes(x.v))} on={on} toggle={(v) => set({ ...q, page: 1, enums: { ...q.enums, [a.key]: flip(on, v) } })} /></Group>;
  };
  const flags = [...FLAGS.filter(([f]) => f !== 'boyasiz' || !cat || cat.panels).map(([v, l]) => [v, l] as const), ...attrs.filter((a) => a.type === 'bool').map((a) => [a.key, a.label] as const)];
  return (
    <div className="filters">
      <Group title="Kategori" open={!q.category}>
        {q.category ? <button className="opt" onClick={() => set({ ...emptyQuery(), realm: cat!.realm, q: q.q, sort: q.sort, cities: q.cities, sellers: q.sellers })}><Icon n="left" /><span>{REALM_NAMES[cat!.realm]}</span></button> : null}
        {CATEGORIES.filter((c) => (cat ? c.slug === cat.slug : !q.realm || c.realm === q.realm)).map((c) => <button key={c.slug} className="opt" aria-current={c.slug === q.category || undefined} onClick={() => set({ ...emptyQuery(), category: c.slug, q: q.q, sort: q.sort, brands: q.brands.filter((b) => catalogFor(c.slug).some((x) => x.slug === b)), cities: q.cities, districts: q.districts, sellers: q.sellers, days: q.days, flags: q.flags.filter((f) => FLAGS.some(([k]) => k === f)), ranges: Object.fromEntries(Object.entries(q.ranges).filter(([k]) => ['fiyat', 'yil', 'km'].includes(k))) })}><span>{c.name}</span><small className="num">{nf.format(nOf('kategori', c.slug))}</small></button>)}
      </Group>
      {brands.length ? <Group title="Marka" open count={q.brands.length}><Options searchable items={brands} on={q.brands} toggle={(v) => { const b = flip(q.brands, v); set({ ...q, page: 1, brands: b, series: q.series.filter((s) => catalog.some((x) => b.includes(x.slug) && x.children.some((y) => y.slug === s))), model: null }); }} /></Group> : null}
      {series.length ? <Group title="Seri" open count={q.series.length}><Options searchable items={series} on={q.series} toggle={(v) => set({ ...q, page: 1, series: flip(q.series, v), model: null })} /></Group> : null}
      {models.length ? <Group title="Model" count={q.model ? 1 : 0}><Options searchable items={models.map((m) => ({ v: m.slug, label: m.name }))} on={q.model ? [q.model] : []} toggle={(v) => set({ ...q, page: 1, model: q.model === v ? null : v })} /></Group> : null}
      <Group title="Fiyat (TL)" open><RangeInput k="fiyat" q={q} set={set} /></Group>
      <Group title="Model yılı" open><RangeInput k="yil" q={q} set={set} /></Group>
      {!cat || cat.usage ? <Group title={cat?.usage === 'saat' ? 'Çalışma saati' : 'Kilometre'} open><RangeInput k="km" q={q} set={set} /></Group> : null}
      <Group title="Konum" count={q.cities.length + q.districts.length}><Options searchable items={byCount(PROVINCES_AZ.map((p) => ({ v: String(p.code), label: p.name, n: nOf('il', String(p.code)) })))} on={q.cities.map(String)} toggle={(v) => { const c = flip(q.cities, Number(v)); set({ ...q, page: 1, cities: c, districts: q.districts.filter((d) => c.some((x) => getProvince(x)?.districts.includes(d))) }); }} />{q.cities.length === 1 ? <><p className="b small" style={{ marginTop: 8 }}>İlçe</p><Options searchable items={getProvince(q.cities[0])!.districts.map((d) => ({ v: d, label: d }))} on={q.districts} toggle={(v) => set({ ...q, page: 1, districts: flip(q.districts, v) })} /></> : null}</Group>
      <Group title="Kimden" count={q.sellers.length} open><Options items={Object.entries(SELLER_TYPES).map(([v, label]) => ({ v, label, n: nOf('kimden', v) }))} on={q.sellers} toggle={(v) => set({ ...q, page: 1, sellers: flip(q.sellers, v) })} /></Group>
      <Group title="Öne çıkan ölçütler" open count={q.flags.length}>{flags.map(([v, l]) => <label key={v} className="opt"><input type="checkbox" checked={q.flags.includes(v)} onChange={() => set({ ...q, page: 1, flags: flip(q.flags, v) })} /><span>{l}</span></label>)}</Group>
      {attrs.filter((a) => a.type !== 'bool').map(attr)}
      <Group title="İlan tarihi" count={q.days ? 1 : 0}>{[[1, 'Son 24 saat'], [3, 'Son 3 gün'], [7, 'Son 7 gün'], [15, 'Son 15 gün'], [30, 'Son 30 gün']].map(([d, l]) => <label key={d} className="opt"><input type="radio" name="ilan-tarihi" checked={q.days === d} onChange={() => set({ ...q, page: 1, days: d as number })} /><span>{l}</span></label>)}</Group>
    </div>
  );
}

function SaveSearch({ q, onClose }: { q: Query; onClose: () => void }) {
  const s = useStore(); const [name, set] = useState(headline(q).replace(/ ilanları$/, '')); const [mail, setMail] = useState(true); const [busy, setBusy] = useState(false);
  return <Sheet title="Aramayı kaydet" onClose={onClose} footer={<button className="btn main block" disabled={busy} onClick={async () => { setBusy(true); if (await s.run(() => api.saveSearch(name, queryHref({ ...q, page: 1 }), mail), 'Arama kaydedildi. Hesabım sayfasında bulabilirsin.')) onClose(); setBusy(false); }}>Kaydet</button>}><div className="stack"><Text label="Aramanın adı" value={name} onChange={set} maxLength={80} /><Check checked={mail} onChange={setMail}>Uygun yeni ilan gelince bildirim ve günde en çok bir özet e-posta gönder</Check></div></Sheet>;
}

function quickPicks(q: Query, facets: SearchResult['facets']): { label: string; next: Query }[] {
  const top = (k: string, n: number) => Object.entries(facets[k] ?? {}).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([v]) => v); const n = { ...q, page: 1 };
  if (!q.category) return top('kategori', 5).map((v) => ({ label: getCategory(v)?.short ?? v, next: { ...n, category: v } }));
  const out: { label: string; next: Query }[] = [];
  if (!q.brands.length) for (const b of top('marka', 4)) out.push({ label: brandName(q, b), next: { ...n, brands: [b] } });
  for (const k of ['yakit', 'vites']) if (!q.enums[k]?.length && getAttr(k)?.options) { const vs = top(k, 3).filter((v) => v !== 'yok'); if (vs.length > 1) for (const v of vs) out.push({ label: optLabel(getAttr(k), v), next: { ...n, enums: { ...q.enums, [k]: [v] } } }); }
  return out.slice(0, 8);
}

export function BrowseView({ query: q, result }: { query: Query; result: SearchResult }) {
  const router = useRouter(); const s = useStore(); const [pending, start] = useTransition(); const [sheet, setSheet] = useState<'filtre' | 'kaydet' | 'ara' | null>(null); const [view, setView] = useState<'izgara' | 'liste'>('izgara');
  const [draft, setDraft] = useState(q); const [live, setLive] = useState(result); const [prevBudget, setPrevBudget] = useState<number | null>(null); const n = useRef(0);
  useEffect(() => { try { if (localStorage.getItem('gorunum') === 'liste') setView('liste'); } catch { /* yok */ } }, []);
  const go = (next: Query) => start(() => router.push(queryHref(next), { scroll: next.page !== q.page }));
  const edit = (next: Query) => { setDraft(next); const k = ++n.current; api.search(queryHref(next)).then((r) => { if (k === n.current) setLive(r); }, () => {}); };
  const chips = appliedChips(q); const cat = getCategory(q.category);
  const pages = Array.from({ length: result.pages }, (_, i) => i + 1).filter((p) => p === 1 || p === result.pages || Math.abs(p - q.page) <= 2);
  const quick = quickPicks(q, result.facets);
  return (
    <div className="wrap browse">
      <header className="lead">
        <ol className="crumbs">
          <li><Link href="/">Ana sayfa</Link></li>
          {cat ? <li><Link href={`/ilanlar/${cat.realm}`}>{REALM_NAMES[cat.realm]}</Link></li> : null}
          {cat && q.brands.length ? <li><Link href={`/ilanlar/${cat.slug}`}>{cat.short}</Link></li> : null}
          {cat && q.brands.length === 1 && q.series.length ? <li><Link href={`/ilanlar/${cat.slug}/${q.brands[0]}`}>{brandName(q, q.brands[0]!)}</Link></li> : null}
        </ol>
        <div className="row between" style={{ alignItems: 'baseline' }}>
          <h1>{headline(q)}</h1>
          <span className="tag num" role="status" style={{ fontSize: 13.5, padding: '6px 13px' }}>{nf.format(result.total)} ilan</span>
        </div>
      </header>

      <div className="browse-layout">
        <aside className="browse-side" aria-label="Filtreler">
          <div className="browse-side-head">
            <h2 className="row" style={{ gap: 8 }}><Icon n="sliders" />Filtreler</h2>
            {chips.length ? <button type="button" className="link small" onClick={() => go({ ...emptyQuery(), category: q.category, realm: q.realm })}>Temizle</button> : null}
          </div>
          <Filters q={q} set={go} facets={result.facets} />
        </aside>

        <div className="stack" style={{ gap: 16 }}>
          <div className="bar">
            <div className="chips">
              <button type="button" className="chip strong filter-trigger" onClick={() => { setDraft(q); setLive(result); setSheet('filtre'); }}><Icon n="sliders" />Filtrele{chips.length ? ` (${chips.length})` : ''}</button>
              {quick.map((p) => <button key={p.label} type="button" className="chip" onClick={() => go(p.next)}>{p.label}</button>)}
            </div>
            <div className="barend">
              <button type="button" className="round" aria-label="Cümleyle yeniden ara" title="Cümleyle ara" onClick={() => setSheet('ara')}><Icon n="search" /></button>
              <button type="button" className="round" aria-label={view === 'liste' ? 'Izgara görünümü' : 'Liste görünümü'} title={view === 'liste' ? 'Izgara görünümü' : 'Liste görünümü'} onClick={() => { const v = view === 'liste' ? 'izgara' : 'liste'; setView(v); try { localStorage.setItem('gorunum', v); } catch { /* yok */ } }}><Icon n={view === 'liste' ? 'grid' : 'list'} /></button>
              <button type="button" className="round" aria-label="Aramayı kaydet" title="Aramayı kaydet" onClick={() => { if (!s.needLogin()) setSheet('kaydet'); }}><Icon n="bookmark" /></button>
              <label className="sr" htmlFor="sirala">Sıralama</label>
              <select id="sirala" value={q.sort} onChange={(e) => go({ ...q, page: 1, sort: e.target.value as Sort })}>{SORTS.filter(([k]) => k !== 'ilgi' || q.q).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </div>
          </div>

          {chips.length ? (
            <div className="chips" aria-label="Seçili filtreler">
              {chips.map((c) => <button key={c.label} type="button" className="chip on" onClick={() => go(c.next)} aria-label={`${c.label} filtresini kaldır`}>{c.label}<Icon n="x" /></button>)}
              {chips.length > 1 ? <button type="button" className="chip clear" onClick={() => go({ ...emptyQuery(), category: q.category, realm: q.realm })}>Hepsini temizle</button> : null}
            </div>
          ) : null}

          {q.ranges.fiyat?.[1] ? (
            <BudgetStretchBox
              searchHref={queryHref({ ...q, page: 1 })}
              currentMax={q.ranges.fiyat[1]}
              previousMax={prevBudget}
              onApplyBudget={(nextMax) => {
                setPrevBudget(q.ranges.fiyat?.[1] ?? null);
                go({ ...q, page: 1, ranges: { ...q.ranges, fiyat: [q.ranges.fiyat?.[0] ?? null, nextMax] } });
              }}
              onRestoreBudget={() => {
                if (!prevBudget) return;
                const back = prevBudget;
                setPrevBudget(null);
                go({ ...q, page: 1, ranges: { ...q.ranges, fiyat: [q.ranges.fiyat?.[0] ?? null, back] } });
              }}
            />
          ) : null}

          <section className={pending ? 'busy' : ''} aria-busy={pending}>
            {result.items.length ? (
              <div className={view === 'liste' ? 'list' : 'gallery'}>
                {result.items.map((l, i) => <Card key={l.id} l={l} eager={i < 3} />)}
              </div>
            ) : (
              <Empty art={artFor(q.category ?? (q.realm === 'deniz' ? 'yelkenli' : 'otomobil'))} title="Bu ölçütlere uyan ilan henüz yok" action={<div className="row" style={{ justifyContent: 'center' }}><Link className="btn main" href="/talep"><Icon n="plus" />Ücretsiz taşıt talebi bırak</Link>{chips.length ? <button className="btn" onClick={() => go(chips[chips.length - 1]!.next)}>“{chips[chips.length - 1]!.label}” filtresini kaldır</button> : null}<button className="btn sea" onClick={() => { if (!s.needLogin()) setSheet('kaydet'); }}>Aramayı kaydet</button></div>}>
                Aradığın taşıtı kriterlerinle ücretsiz talep olarak bırakabilir ya da aramayı kaydedip ilk ilan geldiğinde haber alabilirsin.
              </Empty>
            )}
            {result.pages > 1 ? (
              <nav className="pages" aria-label="Sayfalar">
                {pages.map((p, i) => <span key={p} style={{ display: 'contents' }}>{i && p - pages[i - 1]! > 1 ? <span>…</span> : null}<Link href={queryHref({ ...q, page: p })} aria-current={p === q.page ? 'page' : undefined}>{p}</Link></span>)}
              </nav>
            ) : null}
          </section>
        </div>
      </div>

      {sheet === 'filtre' ? <Sheet wide title="Filtreler" onClose={() => setSheet(null)} footer={<><button className="btn line" onClick={() => edit({ ...emptyQuery(), category: draft.category, realm: draft.realm })}>Temizle</button><button className="btn main grow" onClick={() => { setSheet(null); go({ ...draft, page: 1 }); }}>{nf.format(live.total)} ilanı göster</button></>}><Filters q={draft} set={edit} facets={live.facets} /></Sheet> : null}
      {sheet === 'kaydet' ? <SaveSearch q={q} onClose={() => setSheet(null)} /> : null}
      {sheet === 'ara' ? <Sheet title="Ne arıyorsun?" onClose={() => setSheet(null)}><div onSubmit={() => setSheet(null)}><Ask autoFocus /></div></Sheet> : null}
    </div>
  );
}
