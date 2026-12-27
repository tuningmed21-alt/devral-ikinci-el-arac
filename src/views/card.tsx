'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { getAttr, optLabel, panelSummary } from '@/domain/attributes';
import { getCategory } from '@/domain/categories';
import { nf } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { useStore } from '@/client/store';
import { Ago, Icon, Place, Price } from './ui';

export const lastPrice = (l: Listing) => { const c = l.changes.filter((x) => x.field === 'price'); return c[c.length - 1]?.from; };

/** İmza Detay — Teknik Künye Şeridi: Yıl · Kullanım · Yakıt/Vites · Ekspertiz özeti tek hizada, tabular-nums ile */
export function facts(l: Listing): string[] {
  const c = getCategory(l.category)!; const a = l.attrs; const out = [String(l.year)];
  if (c.realm === 'deniz' && typeof a.boy === 'number') out.push(`${nf.format(a.boy)} m`);
  if (l.usage !== null) out.push(`${nf.format(l.usage)} ${c.usage}`);
  if (a.yakit && a.yakit !== 'yok' && c.realm === 'kara' && l.category !== 'elektrikli') out.push(optLabel(getAttr('yakit'), a.yakit));
  if (l.category === 'elektrikli' && a.menzil) out.push(`${a.menzil} km menzil`);
  if (l.category === 'bisiklet-scooter') { if (a.kadro) out.push(`Kadro ${optLabel(getAttr('kadro'), a.kadro)}`); if (a.jant) out.push(`${optLabel(getAttr('jant'), a.jant)} jant`); }
  if (l.category === 'dorse-romork' && a.kapasite) out.push(`${nf.format(Number(a.kapasite) / 1000)} ton`);
  if (a.vites && ['otomobil', 'suv-arazi-pickup', 'minivan-panelvan'].includes(l.category)) out.push(optLabel(getAttr('vites'), a.vites));
  const pSum = c.panels ? panelSummary(l.panels) : null;
  if (pSum === 'Boyasız ve değişensiz' && out.length < 4) out.push('Boyasız');
  return out.slice(0, 4);
}

export function Heart({ id }: { id: number }) {
  const s = useStore(); const on = s.favs.has(id);
  return <button type="button" className="heart" aria-pressed={on} aria-label={on ? 'Favorilerden çıkar' : 'Favorilere ekle'} onClick={() => s.toggleFav(id)}><Icon n="heart" /></button>;
}

export function Card({ l, eager }: { l: Listing; eager?: boolean }) {
  const [i, setI] = useState(0); const ref = useRef<HTMLUListElement>(null); const shots = l.photos.slice(0, 5);
  const step = (d: number) => {
    const e = ref.current; if (!e || shots.length < 2) return;
    const next = (i + d + shots.length) % shots.length;
    setI(next);
    e.scrollTo({ left: next * e.clientWidth, behavior: 'smooth' });
  };
  const topMerits = l.status !== 'satildi' ? (l.merits ?? []).slice(0, 2) : [];

  return (
    <article className="card">
      <div className="shots">
        <div className="card-badges">
          {l.status === 'satildi' ? (
            <span className="tag solid">Satıldı</span>
          ) : (
            <>
              {l.isUrgent ? <span className="tag urgent">Acil satılık</span> : null}
              {topMerits.map((m) => (
                <span key={m.key} className={`merit-tag ${m.key}`} title={m.detail}>
                  <i className="merit-dot" aria-hidden="true" />
                  {m.label}
                </span>
              ))}
            </>
          )}
          {l.status !== 'satildi' && l.verification === 'dogrulandi' && !topMerits.length ? (
            <span className="tag verified">EİDS doğrulandı</span>
          ) : null}
        </div>
        <Heart id={l.id} />
        {shots.length > 1 ? (
          <>
            <button type="button" className="shot-nav prev" aria-label="Önceki fotoğraf" onClick={() => step(-1)}><Icon n="left" /></button>
            <button type="button" className="shot-nav next" aria-label="Sonraki fotoğraf" onClick={() => step(1)}><Icon n="right" /></button>
          </>
        ) : null}
        {shots.length ? (
          <ul ref={ref} onScroll={() => { const e = ref.current!; if (e.clientWidth) setI(Math.round(e.scrollLeft / e.clientWidth)); }}>
            {shots.map((p, k) => (
              <li key={p.id}><Link href={`/ilan/${l.id}`} tabIndex={-1} aria-hidden="true"><img src={p.thumb} alt="" loading={eager && k === 0 ? 'eager' : 'lazy'} width={800} height={600} /></Link></li>
            ))}
          </ul>
        ) : <div className="nophoto"><Icon n="camera" />Fotoğraf yok</div>}
        {shots.length > 1 ? <div className="dots">{shots.map((p, k) => <i key={p.id} className={k === i ? 'on' : ''} />)}</div> : null}
      </div>
      <div className="info">
        <Price value={l.price} was={lastPrice(l)} />
        <h3 className="title"><Link href={`/ilan/${l.id}`}>{l.title}</Link></h3>
        {topMerits[0] ? <p className="card-merit-note">{topMerits[0].detail}</p> : null}
        <p className="facts spec-strip num">{facts(l).map((f) => <span key={f}>{f}</span>)}</p>
        <div className="card-foot">
          <Place city={l.city} district={l.district} />
          {l.publishedAt ? <span className="nowrap num"><Ago at={l.publishedAt} /></span> : null}
        </div>
      </div>
    </article>
  );
}
