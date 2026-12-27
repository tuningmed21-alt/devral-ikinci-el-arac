'use client';
import { useState } from 'react';
import { api } from '@/client/api';
import type { RadarCreated } from '@/client/types';
import { CATEGORIES } from '@/domain/categories';
import { PROVINCES_AZ } from '@/domain/geo';
import { requestBrowserNotificationPermission, subscribeBrowserPush } from './assistant';
import { Icon } from './ui';

export function OpportunityRadarCard({ defaultCategory = '' }: { defaultCategory?: string }) {
  const [category, setCategory] = useState(defaultCategory);
  const [city, setCity] = useState<number | null>(null);
  const [budgetMax, setBudgetMax] = useState<number | null>(null);
  const [minDiscountPct, setMinDiscountPct] = useState(10);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<RadarCreated | null>(null);
  const [pushState, setPushState] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>('idle');
  const [err, setErr] = useState('');

  const activate = async () => {
    if (busy) return;
    setErr('');
    setBusy(true);
    try {
      const perm = await requestBrowserNotificationPermission();
      const res = await api.createRadar({
        category,
        city,
        budgetMax,
        minDiscountPct,
      });
      setDone(res);
      const st = await subscribeBrowserPush(res.id, perm);
      setPushState(st);
    } catch (e) {
      setErr((e as Error).message || 'Fırsat radarı şu an açılamadı, tekrar dene.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="radar-card done" aria-live="polite">
        <div className="radar-head">
          <span className="radar-ic ok"><Icon n="check" /></span>
          <div>
            <h3>Fırsat radarı açık</h3>
            <p className="soft small">{done.summary}</p>
          </div>
        </div>
        <p className="small">
          Piyasadan en az <b>%{done.minDiscountPct} daha ucuz</b> bir araç veya <b>acil satılık</b> ilanı bulduğumuzda sana haber vereceğiz.
        </p>
        {pushState === 'granted' ? (
          <span className="ai-watch-pill ok"><Icon n="bell" /> Cihaz bildirimleri açık</span>
        ) : pushState === 'denied' ? (
          <small className="soft">Tarayıcı bildirimleri kapalı. Bildirimlerini sitedeki zil simgesinden görebilirsin.</small>
        ) : null}
      </section>
    );
  }

  return (
    <section className="radar-card" aria-label="Fırsat Radarı">
      <div className="radar-head">
        <span className="radar-ic"><Icon n="bell" /></span>
        <div>
          <h3>Fırsat radarı ayarları</h3>
          <p className="soft small">
            Piyasanın altındaki fiyatlar ve acil satılık ilanlar için ücretsiz bildirim al.
          </p>
        </div>
      </div>

      <div className="radar-controls">
        <select className="in" aria-label="Kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Tüm araç kategorileri</option>
          {CATEGORIES.slice(0, 10).map((c) => (
            <option key={c.slug} value={c.slug}>{c.short}</option>
          ))}
        </select>

        <select
          className="in"
          aria-label="Şehir"
          value={city ? String(city) : ''}
          onChange={(e) => setCity(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Tüm Türkiye</option>
          {PROVINCES_AZ.map((p) => (
            <option key={p.code} value={p.code}>{p.name}</option>
          ))}
        </select>

        <select
          className="in"
          aria-label="Maksimum bütçe"
          value={budgetMax ? String(budgetMax) : ''}
          onChange={(e) => setBudgetMax(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Bütçe sınırı yok</option>
          <option value="500000">500.000 TL altı</option>
          <option value="850000">850.000 TL altı</option>
          <option value="1250000">1.250.000 TL altı</option>
          <option value="2000000">2.000.000 TL altı</option>
          <option value="3500000">3.500.000 TL altı</option>
        </select>

        <select
          className="in"
          aria-label="Fırsat indirimi"
          value={String(minDiscountPct)}
          onChange={(e) => setMinDiscountPct(Number(e.target.value))}
        >
          <option value="10">Piyasanın %10+ altı &amp; Acil</option>
          <option value="15">Piyasanın %15+ altı &amp; Acil</option>
          <option value="5">Piyasanın %5+ altı &amp; Acil</option>
        </select>

        <button type="button" className="btn main" disabled={busy} onClick={() => void activate()}>
          <Icon n="bell" />
          {busy ? 'Açılıyor…' : 'Radarı aç'}
        </button>
      </div>
      {err ? <p className="ai-watch-err" role="alert">{err}</p> : null}
    </section>
  );
}
