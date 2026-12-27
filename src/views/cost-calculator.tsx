'use client';
/**
 * 06 — Bu Araç Bana Aylık Kaça Mal Olur?
 * Ortak maliyet bileşeni: İlan detayı, Garajım ve Karşılaştırma aynı hesap motorunu kullanır.
 */
import { useMemo, useState } from 'react';
import { calculateMonthlyCost, costModeFor, type UsageStyle } from '@/domain/cost';
import { formatPrice, nf } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { Icon, Note, Num, Pick } from './ui';

const USAGE_OPTS: [UsageStyle, string][] = [
  ['sehir', 'Ağırlıklı şehir içi'],
  ['karma', 'Karma kullanım'],
  ['uzun-yol', 'Ağırlıklı uzun yol'],
];

export function MonthlyCostCalculator({
  category,
  fuelAttr,
  compact = false,
}: {
  category: string;
  fuelAttr?: unknown;
  compact?: boolean;
}) {
  const info = useMemo(() => costModeFor(category, fuelAttr), [category, fuelAttr]);
  const [open, setOpen] = useState(!compact);
  const [usageStyle, setUsageStyle] = useState<UsageStyle>('karma');
  const [monthlyUsage, setMonthlyUsage] = useState<number | null>(info.mode === 'marine' ? 20 : 1000);
  const [consumption, setConsumption] = useState<number | null>(null);
  const [unitPrice, setUnitPrice] = useState<number | null>(null);
  const [annualTax, setAnnualTax] = useState<number | null>(null);
  const [annualTraffic, setAnnualTraffic] = useState<number | null>(null);
  const [annualKasko, setAnnualKasko] = useState<number | null>(null);
  const [annualMaint, setAnnualMaint] = useState<number | null>(null);
  const [annualTires, setAnnualTires] = useState<number | null>(null);
  const [annualDep, setAnnualDep] = useState<number | null>(null);
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));

  const res = useMemo(
    () =>
      calculateMonthlyCost({
        mode: info.mode,
        monthlyUsage,
        usageStyle,
        consumptionPer100: consumption,
        unitPrice,
        annualTax,
        annualTrafficInsurance: annualTraffic,
        annualKasko,
        annualMaintenance: annualMaint,
        annualTires,
        annualDepreciation: annualDep,
        assumptionsDate: asOf,
      }),
    [info.mode, monthlyUsage, usageStyle, consumption, unitPrice, annualTax, annualTraffic, annualKasko, annualMaint, annualTires, annualDep, asOf],
  );

  if (!info.supported) {
    return (
      <section className="box stack-s">
        <h3 style={{ fontSize: 16 }}>Aylık Maliyet Hesaplayıcısı</h3>
        <p className="small soft">{info.reason}</p>
      </section>
    );
  }

  return (
    <section className="box stack-s" aria-label="Aylık araç maliyeti hesaplayıcısı">
      <div className="row between" style={{ gap: 10 }}>
        <div>
          <h3 style={{ fontSize: 17 }}>Bu Araç Bana Aylık Kaça Mal Olur?</h3>
          <p className="small soft">Güncel birim fiyat ve kendi kullanımınla aylık nakit giderini hesapla. Boş bıraktığın alan “bilinmiyor” sayılır; sıfır gider için 0 yaz.</p>
        </div>
        {compact ? (
          <button type="button" className="btn s line" onClick={() => setOpen((x) => !x)}>
            <Icon n="gauge" /> {open ? 'Gizle' : 'Maliyeti Hesapla'}
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="stack" style={{ gap: 14, marginTop: 6 }}>
          <div className="two">
            <Num label={info.usageLabel} unit={info.usageUnit} value={monthlyUsage} onChange={setMonthlyUsage} placeholder={info.mode === 'marine' ? 'Örn. 20' : 'Örn. 1.000'} />
            {info.mode !== 'marine' ? (
              <Pick label="Kullanım türü" value={usageStyle} empty={null} options={USAGE_OPTS} onChange={(v) => setUsageStyle(v as UsageStyle)} />
            ) : null}
            <Num label={info.consumptionLabel} unit={info.consumptionUnit} decimal value={consumption} onChange={setConsumption} placeholder={info.mode === 'electric' ? 'Örn. 17' : 'Örn. 6,5'} />
            <Num label={info.priceLabel} unit={info.priceUnit} decimal value={unitPrice} onChange={setUnitPrice} placeholder={info.mode === 'electric' ? 'Örn. 8,5' : 'Örn. 50'} />
            <Num label="Yıllık MTV / vergi (isteğe bağlı)" unit="TL/yıl" value={annualTax} onChange={setAnnualTax} placeholder="Bilinmiyorsa boş bırak" />
            <Num label="Yıllık trafik sigortası" unit="TL/yıl" value={annualTraffic} onChange={setAnnualTraffic} placeholder="Bilinmiyorsa boş bırak" />
            <Num label="Yıllık kasko" unit="TL/yıl" value={annualKasko} onChange={setAnnualKasko} placeholder="Yoksa 0 yaz" />
            <Num label="Yıllık bakım" unit="TL/yıl" value={annualMaint} onChange={setAnnualMaint} placeholder="Örn. 12.000" />
            <Num label="Yıllık lastik / sarf" unit="TL/yıl" value={annualTires} onChange={setAnnualTires} placeholder="Bilinmiyorsa boş bırak" />
            <Num label="Tahmini yıllık değer kaybı (nakit dışı)" unit="TL/yıl" value={annualDep} onChange={setAnnualDep} placeholder="Ayrı gösterilir" />
          </div>

          <div className="row between small soft" style={{ gap: 10 }}>
            <label className="row" style={{ gap: 6 }}>
              <span>Varsayım tarihi:</span>
              <input type="date" className="in" style={{ minHeight: 34, padding: '4px 8px', width: 'auto' }} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
            </label>
            <button type="button" className="link small" onClick={() => { setConsumption(null); setUnitPrice(null); setAnnualTax(null); setAnnualTraffic(null); setAnnualKasko(null); setAnnualMaint(null); setAnnualTires(null); setAnnualDep(null); }}>Alanları sıfırla</button>
          </div>

          <div className="box stack-s" style={{ background: 'var(--panel)' }}>
            <div className="row between" style={{ gap: 12 }}>
              <div>
                <p className="small soft">Bilinen Aylık Nakit Gider Toplamı</p>
                <p className="big num">{res.knownCount > 0 ? formatPrice(res.knownMonthlyCash) : 'Bilinmiyor'}</p>
              </div>
              {res.monthlyEnergy !== null ? (
                <div style={{ textAlign: 'end' }}>
                  <p className="small soft">{info.mode === 'electric' ? 'Aylık elektrik' : 'Aylık yakıt'}</p>
                  <p className="b num" style={{ fontSize: 18 }}>{formatPrice(res.monthlyEnergy)}</p>
                </div>
              ) : null}
            </div>
            <ul className="ticks small">
              {res.monthlyTax !== null ? <li>MTV / vergi (aylık): <b className="num">{formatPrice(res.monthlyTax)}</b></li> : null}
              {res.monthlyTrafficInsurance !== null ? <li>Trafik sigortası (aylık): <b className="num">{formatPrice(res.monthlyTrafficInsurance)}</b></li> : null}
              {res.monthlyKasko !== null ? <li>Kasko (aylık): <b className="num">{formatPrice(res.monthlyKasko)}</b></li> : null}
              {res.monthlyMaintenance !== null ? <li>Bakım (aylık): <b className="num">{formatPrice(res.monthlyMaintenance)}</b></li> : null}
              {res.monthlyTires !== null ? <li>Lastik / sarf (aylık): <b className="num">{formatPrice(res.monthlyTires)}</b></li> : null}
            </ul>
            {res.monthlyDepreciation !== null ? (
              <Note icon="info">
                Nakit dışı değer kaybı (aylık): <b className="num">{formatPrice(res.monthlyDepreciation)}</b> · Değer kaybı dahil toplam ekonomik maliyet: <b className="num">{formatPrice(res.totalWithDepreciation)}</b>
              </Note>
            ) : null}
            {res.missingItems.length > 0 ? (
              <p className="small soft">Hesaba katılmayan (bilinmeyen) kalemler: {res.missingItems.join(', ')}. Güncel rakamlarını yukarıya yazarak ekleyebilirsin.</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Karşılaştırma ekranı için 2–4 aracı aynı kullanım varsayımlarıyla kıyaslayan maliyet tablosu */
export function CompareCostSection({ items }: { items: Listing[] }) {
  const supported = items.filter((l) => costModeFor(l.category, l.attrs.yakit).supported);
  const [monthlyKm, setMonthlyKm] = useState<number | null>(1000);
  const [fuelPrice, setFuelPrice] = useState<number | null>(50);
  const [electricPrice, setElectricPrice] = useState<number | null>(8.5);
  const [consById, setConsById] = useState<Record<number, number | null>>({});
  const [maintById, setMaintById] = useState<Record<number, number | null>>({});

  if (supported.length < 2) return null;

  return (
    <section className="box stack" style={{ gap: 14 }} aria-label="Aylık maliyet karşılaştırması">
      <div>
        <h2 style={{ fontSize: 19 }}>Aynı Kullanımla Aylık Maliyet Karşılaştırması</h2>
        <p className="small soft">Tüm araçlar için ortak aylık kullanım ve birim fiyat gir; her aracın bilinen tüketim ve yıllık bakımını yazarak yan yana kıyasla.</p>
      </div>
      <div className="two">
        <Num label="Ortak aylık kullanım" unit="km/ay" value={monthlyKm} onChange={setMonthlyKm} />
        <Num label="Akaryakıt birim fiyatı" unit="TL/L" decimal value={fuelPrice} onChange={setFuelPrice} />
        {supported.some((l) => costModeFor(l.category, l.attrs.yakit).mode === 'electric') ? (
          <Num label="Elektrik birim fiyatı" unit="TL/kWh" decimal value={electricPrice} onChange={setElectricPrice} />
        ) : null}
      </div>
      <div className="scroll">
        <table className="cmp">
          <thead>
            <tr>
              <th>Kalem</th>
              {supported.map((l) => <th key={l.id}>{l.brandName} {l.seriesName} ({l.year})</th>)}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Tüketim (100 km)</th>
              {supported.map((l) => {
                const mode = costModeFor(l.category, l.attrs.yakit);
                return (
                  <td key={l.id}>
                    <input
                      className="in num"
                      style={{ minHeight: 36, fontSize: 13.5 }}
                      inputMode="decimal"
                      placeholder={mode.consumptionUnit}
                      aria-label={`${l.title} tüketim`}
                      value={consById[l.id] ?? ''}
                      onChange={(e) => {
                        const n = parseFloat(e.target.value.replace(',', '.'));
                        setConsById((cur) => ({ ...cur, [l.id]: Number.isFinite(n) && n >= 0 ? n : null }));
                      }}
                    />
                  </td>
                );
              })}
            </tr>
            <tr>
              <th>Yıllık bakım (TL)</th>
              {supported.map((l) => (
                <td key={l.id}>
                  <input
                    className="in num"
                    style={{ minHeight: 36, fontSize: 13.5 }}
                    inputMode="numeric"
                    placeholder="Örn. 12000"
                    aria-label={`${l.title} yıllık bakım`}
                    value={maintById[l.id] ?? ''}
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, '');
                      setMaintById((cur) => ({ ...cur, [l.id]: d ? Number(d) : null }));
                    }}
                  />
                </td>
              ))}
            </tr>
            <tr className="diff">
              <th>Bilinen aylık nakit</th>
              {supported.map((l) => {
                const mode = costModeFor(l.category, l.attrs.yakit);
                const c = calculateMonthlyCost({
                  mode: mode.mode,
                  monthlyUsage: monthlyKm,
                  consumptionPer100: consById[l.id] ?? null,
                  unitPrice: mode.mode === 'electric' ? electricPrice : fuelPrice,
                  annualTax: null,
                  annualTrafficInsurance: null,
                  annualKasko: null,
                  annualMaintenance: maintById[l.id] ?? null,
                  annualTires: null,
                  annualDepreciation: null,
                });
                return (
                  <td key={l.id} className="b num">
                    {c.knownCount > 0 ? formatPrice(c.knownMonthlyCash) : 'Bilinmiyor'}
                    {c.monthlyEnergy !== null ? <span className="small soft" style={{ display: 'block' }}>Enerji: {nf.format(c.monthlyEnergy)} TL</span> : null}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
