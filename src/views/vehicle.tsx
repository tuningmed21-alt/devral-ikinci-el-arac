'use client';
import { useEffect, useState } from 'react';
import { CATEGORIES, getCategory, REALM_NAMES, type Realm } from '@/domain/categories';
import type { Art } from '@/domain/gorsel';
import { api } from '@/client/api';
import type { CatalogItem } from '@/client/types';
import { Pick, Shot } from './ui';

export type Vehicle = { category: string; brand: string; series: string; model: string | null; year: number | null; brandName: string; seriesName: string };
export const noVehicle: Vehicle = { category: '', brand: '', series: '', model: null, year: null, brandName: '', seriesName: '' };
export function CategoryPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [realm, set] = useState<Realm>(getCategory(value)?.realm ?? 'kara');
  return <div className="stack"><div className="brands" role="group" aria-label="Tür">{(['kara', 'deniz'] as const).map((r) => <button type="button" key={r} className="chip" aria-pressed={r === realm} onClick={() => set(r)}>{REALM_NAMES[r]}</button>)}</div>
    <div className="pick art">{CATEGORIES.filter((c) => c.realm === realm).map((c) => <button type="button" key={c.slug} aria-pressed={c.slug === value} onClick={() => onChange(c.slug)}><Shot art={c.art as Art} /><span>{c.name}</span></button>)}</div></div>;
}
/** Marka, seri, model ve yıl; katalog sunucudan okunduğu için yöneticinin eklediği seriler de gelir */
export function VehicleFields({ value, onChange, errors = {}, model = true }: { value: Vehicle; onChange: (v: Vehicle) => void; errors?: Record<string, string>; model?: boolean }) {
  const [b, setB] = useState<CatalogItem[]>([]); const [s, setS] = useState<CatalogItem[]>([]); const [m, setM] = useState<CatalogItem[]>([]);
  const load = (parent: number | null, set: (x: CatalogItem[]) => void) => { let on = true; api.catalog(value.category, parent).then((x) => on && set(x), () => {}); return () => { on = false; }; };
  useEffect(() => { setB([]); if (value.category) return load(null, setB); }, [value.category]); // eslint-disable-line react-hooks/exhaustive-deps
  const bid = b.find((x) => x.slug === value.brand)?.id, sid = s.find((x) => x.slug === value.series)?.id;
  useEffect(() => { setS([]); if (bid) return load(bid, setS); }, [bid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setM([]); if (sid) return load(sid, setM); }, [sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const opt = (x: CatalogItem[]) => x.map((i) => [i.slug, i.name] as const); const now = new Date().getFullYear() + 1;
  return <div className="two">
    <Pick label="Marka" value={value.brand} empty={b.length ? 'Seç' : 'Önce kategori seç'} options={opt(b)} error={errors.brand} onChange={(x) => onChange({ ...value, brand: x, brandName: b.find((i) => i.slug === x)?.name ?? '', series: '', seriesName: '', model: null })} />
    <Pick label="Seri" value={value.series} empty={value.brand ? 'Seç' : 'Önce marka seç'} options={opt(s)} error={errors.series} hint={value.brand ? 'Listede yoksa “Diğer”i seç, adını başlığa yaz.' : undefined} onChange={(x) => onChange({ ...value, series: x, seriesName: s.find((i) => i.slug === x)?.name ?? '', model: null })} />
    {model && m.length ? <Pick label="Model" value={value.model ?? ''} empty="Belirtme" options={opt(m)} onChange={(x) => onChange({ ...value, model: x || null })} /> : null}
    <Pick label="Model yılı" value={value.year ? String(value.year) : ''} options={Array.from({ length: now - 1899 }, (_, i) => [String(now - i), String(now - i)] as const)} error={errors.year} onChange={(x) => onChange({ ...value, year: Number(x) || null })} /></div>;
}
