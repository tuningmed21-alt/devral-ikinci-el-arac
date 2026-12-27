'use client';
/**
 * 13 — Bütçemi Biraz Artırsam Ne Alabilirim?
 * Mevcut aramadaki tüm filtreleri koruyarak üst bütçenin hemen üzerindeki YENİ açılan gerçek ilanları ayrı gösterir.
 * Kayıtlı aramayı asla otomatik değiştirmez; tek dokunuşla önceki bütçeye dönülebilir.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/client/api';
import type { BudgetStretchResponse } from '@/client/types';
import { budgetStretchSteps } from '@/domain/demand-match';
import { formatPrice, nf } from '@/domain/text';
import { Icon, Note } from './ui';

export function BudgetStretchBox({
  searchHref,
  currentMax,
  previousMax,
  onApplyBudget,
  onRestoreBudget,
}: {
  searchHref: string;
  currentMax: number;
  previousMax?: number | null;
  onApplyBudget?: (nextMax: number) => void;
  onRestoreBudget?: () => void;
}) {
  const steps = budgetStretchSteps(currentMax);
  const [open, setOpen] = useState(false);
  const [selectedDelta, setSelectedDelta] = useState<number>(steps[1]?.delta ?? steps[0]!.delta);
  const [customPct, setCustomPct] = useState<number | null>(null);
  const [data, setData] = useState<BudgetStretchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setBusy(true);
    setErr('');
    api
      .budgetStretch(searchHref, customPct ? { pct: customPct } : { delta: selectedDelta })
      .then((r) => { if (alive) setData(r); })
      .catch((e) => { if (alive) setErr((e as Error).message || 'Üst bütçe seçenekleri yüklenemedi.'); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [open, searchHref, selectedDelta, customPct]);

  return (
    <section className="box stack-s" aria-label="Bütçe esnetme önerisi">
      <div className="row between" style={{ gap: 10 }}>
        <div>
          <p className="b">Biraz daha eklersem ne alabilirim?</p>
          <p className="small soft">
            Mevcut bütçen <b className="num">{formatPrice(currentMax)}</b> (şehir, vites, yakıt ve diğer filtrelerin aynen korunur).
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {previousMax && onRestoreBudget ? (
            <button type="button" className="btn s line" onClick={onRestoreBudget}>
              <Icon n="left" /> Önceki bütçeye dön ({formatPrice(previousMax)})
            </button>
          ) : null}
          <button type="button" className={`btn s ${open ? 'line' : 'sea'}`} onClick={() => setOpen((x) => !x)}>
            <Icon n="spark" /> {open ? 'Gizle' : 'Biraz Daha Eklersem?'}
          </button>
        </div>
      </div>

      {open ? (
        <div className="stack-s" style={{ marginTop: 6 }}>
          <div className="brands" role="group" aria-label="Bütçe artış basamağı">
            {steps.map((st) => (
              <button
                key={st.delta}
                type="button"
                className={`chip${!customPct && selectedDelta === st.delta ? ' on' : ''}`}
                onClick={() => { setCustomPct(null); setSelectedDelta(st.delta); }}
              >
                {st.label} (+%{st.pct})
              </button>
            ))}
            {[10, 15, 20].map((pct) => (
              <button
                key={`pct-${pct}`}
                type="button"
                className={`chip${customPct === pct ? ' on' : ''}`}
                onClick={() => setCustomPct(pct)}
              >
                +%{pct}
              </button>
            ))}
          </div>

          {err ? <Note kind="bad" icon="warn">{err}</Note> : null}
          {busy ? <span className="loading-pulse small" role="status">Yeni açılan ilanlar taranıyor…</span> : null}

          {data && !busy ? (
            data.totalNew === 0 ? (
              <Note icon="info">
                Bütçeni <b>{formatPrice(data.nextMax)}</b> seviyesine (+{formatPrice(data.delta)}) çıkarsan bile mevcut filtrelerine uyan <b>yeni ilan açılmıyor</b>. Önceki {nf.format(data.totalCurrent)} sonuç dışında ek fırsat bulunamadı.
              </Note>
            ) : (
              <div className="stack-s">
                <div className="row between" style={{ gap: 10 }}>
                  <p className="small">
                    Mevcut sınırdaki <b>{nf.format(data.totalCurrent)}</b> ilana ek olarak, <b>{formatPrice(data.currentMax + 1)} – {formatPrice(data.nextMax)}</b> aralığında <b>{nf.format(data.totalNew)} yeni ilan</b> açılıyor:
                  </p>
                  {onApplyBudget ? (
                    <button type="button" className="btn s main" onClick={() => onApplyBudget(data.nextMax)}>
                      Bu Bütçeyle Ara ({formatPrice(data.nextMax)})
                    </button>
                  ) : null}
                </div>

                <div className="stack-s">
                  {data.newItems.map(({ listing: l, extraCost, gains }) => (
                    <div key={l.id} className="box" style={{ padding: 11 }}>
                      <div className="row between" style={{ gap: 10 }}>
                        <div>
                          <Link href={`/ilan/${l.id}`} className="b link">{l.title}</Link>
                          <p className="small soft num">
                            {l.year} · {l.usage !== null ? `${nf.format(l.usage)} km · ` : ''}{formatPrice(l.price)} (+{formatPrice(extraCost)})
                          </p>
                        </div>
                        <Link href={`/ilan/${l.id}`} className="btn s line">İncele</Link>
                      </div>
                      {gains.length ? (
                        <div className="brands" style={{ marginTop: 6 }}>
                          {gains.map((g) => <span key={g} className="tag ok">{g}</span>)}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
