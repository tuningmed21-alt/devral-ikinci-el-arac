'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { shotPath, type Art } from '@/domain/gorsel';
import { asset } from '@/client/asset';
import { PROVINCES_AZ, getProvince, provinceName } from '@/domain/geo';
import { SITE_NAME } from '@/domain/site';
import { formatPrice, relativeTime } from '@/domain/text';

const P = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4',
  heart: 'M12 20S4 15 4 9a4.4 4.4 0 0 1 8-2.6A4.4 4.4 0 0 1 20 9c0 6-8 11-8 11Z',
  chat: 'M4 5h16v11H9l-5 4Z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15ZM10 21h4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9l6 6 6-6',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6ZM8.5 12l2.5 2.5 4.5-5',
  phone: 'M5 4h4l1.5 5-2.5 1.5a12 12 0 0 0 5.5 5.5L15 13.5l5 1.5v4c-9 1-16-6-15-15Z',
  share: 'M12 4v11M8 7.5 12 4l4 3.5M5 13v7h14v-7',
  flag: 'M6 21V4h11l-2 4 2 4H6',
  compare: 'M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4Z',
  warn: 'M12 4 2.5 20h19ZM12 10v4.5M12 17.2v.1',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 11v5M12 8v.1',
  camera: 'M4 8h4l1.5-2.5h5L16 8h4v11H4ZM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13',
  garage: 'M3.5 20V9.5L12 4l8.5 5.5V20M7 20v-7h10v7M7 16.5h10',
  grid: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z',
  list: 'M4 6h16M4 12h16M4 18h16',
  calendar: 'M4 6h16v14H4ZM4 10.5h16M8 3.5V8M16 3.5V8',
  print: 'M7 9V4h10v5M6 17H4V9h16v8h-2M7 14h10v6H7Z',
  bookmark: 'M6 4h12v16l-6-4.5L6 20Z',
  gauge: 'M4 18a9 9 0 1 1 16 0M12 14l4-5',
  compass: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M15.5 8.5l-2 5-5 2 2-5Z',
  send: 'M4 12 20 4l-5 16-3.5-6.5Z',
  out: 'M14 5h5v14h-5M4 12h10M10 8l4 4-4 4',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z',
  pin: 'M12 21s-6.5-5.3-6.5-11a6.5 6.5 0 1 1 13 0c0 5.7-6.5 11-6.5 11ZM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
  spark: 'M11 3.2C11 8.1 7.9 11.2 3 11.2C7.9 11.2 11 14.3 11 19.2C11 14.3 14.1 11.2 19 11.2C14.1 11.2 11 8.1 11 3.2ZM18.8 3.5C18.8 5.2 17.5 6.5 15.8 6.5C17.5 6.5 18.8 7.8 18.8 9.5C18.8 7.8 20.1 6.5 21.8 6.5C20.1 6.5 18.8 5.2 18.8 3.5Z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7Z',
  menu: 'M3.5 6.5h17M3.5 12h17M3.5 17.5h12',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  eyeOff: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.4 17.4 0 0 1-4.2 5.1M6.3 6.3C3.8 8 2 12 2 12s3.6 7 10 7c1.6 0 3.1-.4 4.4-1',
} as const;
export type IconName = keyof typeof P;
export const Icon = ({ n, className = '' }: { n: IconName; className?: string }) => (
  <svg className={`ic ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d={P[n]} /></svg>
);

/** NeyeBinsem.com özel çok katmanlı antrasit & fıstık yeşili Yapay Zekâ madalyon amblemi */
export function AiEmblem({
  open = false,
  size = 38,
  liveDot = true,
}: {
  open?: boolean;
  size?: number;
  liveDot?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgId = `nb-ai-bg-${uid}`;
  const rimId = `nb-ai-rim-${uid}`;
  const coreId = `nb-ai-core-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className="nb-ai-emblem"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#23272F" />
          <stop offset="100%" stopColor="#0E1013" />
        </linearGradient>
        <linearGradient id={rimId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EAFF7A" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#C6F41D" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#8DB800" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id={coreId} x1="8" y1="8" x2="31" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F1FF9E" />
          <stop offset="52%" stopColor="#C6F41D" />
          <stop offset="100%" stopColor="#94C200" />
        </linearGradient>
      </defs>

      <rect x="1.5" y="1.5" width="37" height="37" rx="11.5" fill={`url(#${bgId})`} stroke={`url(#${rimId})`} strokeWidth="1.35" />
      <path d="M10 4.3H30" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1" strokeLinecap="round" />

      {open ? (
        <path d="M14.5 14.5L25.5 25.5M25.5 14.5L14.5 25.5" stroke="#EDEDEF" strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <>
          <circle cx="20" cy="20" r="13.1" stroke="#C6F41D" strokeOpacity="0.26" strokeWidth="1" strokeDasharray="15 6" />
          <path d="M10.4 28.6C14.4 25 25.4 15 29.4 11.4" stroke="#C6F41D" strokeOpacity="0.32" strokeWidth="1" strokeLinecap="round" />
          <circle cx="10.2" cy="28.8" r="1.45" fill="#EAFF7A" opacity="0.92" />

          <path
            d="M18.6 7.8C18.6 14.76 13.96 19.4 7 19.4C13.96 19.4 18.6 24.04 18.6 31C18.6 24.04 23.24 19.4 30.2 19.4C23.24 19.4 18.6 14.76 18.6 7.8Z"
            fill={`url(#${coreId})`}
          />
          <circle cx="18.6" cy="19.4" r="1.95" fill="#111316" opacity="0.9" />

          <path
            d="M29.8 5.8C29.8 8.45 27.65 10.6 25 10.6C27.65 10.6 29.8 12.75 29.8 15.4C29.8 12.75 31.95 10.6 34.6 10.6C31.95 10.6 29.8 8.45 29.8 5.8Z"
            fill="#F1FF9E"
          />
        </>
      )}

      {liveDot && !open ? (
        <>
          <circle cx="33.4" cy="33.4" r="4.3" fill="#0E1013" />
          <circle cx="33.4" cy="33.4" r="2.8" fill="#22C55E" />
          <circle cx="32.6" cy="32.6" r="0.8" fill="#DCFCE7" />
        </>
      ) : null}
    </svg>
  );
}

export const Mark = () => (
  <img src={asset('/gorsel/neyebinsem-logo.webp?v=3')} alt={SITE_NAME} width={64} height={64} className="brand-icon" style={{ width: '100%', height: '100%', borderRadius: '50%' }} />
);

export const BrandLogo = () => (
  <span className="brand">
    <img src={asset('/gorsel/neyebinsem-logo.webp?v=3')} alt="" width={42} height={42} className="brand-icon" />
    <span className="brand-word"><b className="brand-neye">Neye</b><span>Binsem</span><em>.com</em></span>
  </span>
);

/** Kategori görseli: public/gorsel altındaki kendi üretimimiz görüntüler */
export const Shot = ({ art, color, view, className = '' }: { art: Art; color?: string; view?: string; className?: string }) => (
  <img className={`shot ${className}`} src={asset(shotPath(art, color, view))} alt="" width={800} height={600} loading="lazy" />
);

export const Place = ({ city, district }: { city: number; district?: string }) => (
  <span className="place"><Icon n="pin" /><span>{district && district !== 'Merkez' ? `${district}, ` : ''}{provinceName(city)}</span></span>
);
export const Ago = ({ at }: { at: string }) => <time dateTime={at} suppressHydrationWarning>{relativeTime(at)}</time>;

export const Price = ({ value, was }: { value: number; was?: number }) => {
  const drop = was && was > value ? Math.round(((was - value) / was) * 100) : 0;
  return (
    <p className="price">
      <span className="nowrap">{formatPrice(value)}</span>
      {was && was > value ? (
        <>
          {drop >= 1 ? <span className="pct-drop">↓ %{drop}</span> : null}
          <span className="was nowrap"><span className="sr">Önceki fiyat: </span>{formatPrice(was)}</span>
        </>
      ) : null}
    </p>
  );
};

export function Field({ label, error, hint, children, full }: { label: string; error?: string; hint?: string; full?: boolean; children: (p: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  return <div className={`field${full ? ' full' : ''}`}><label htmlFor={id}>{label}</label>{children({ id, ...(error ? { 'aria-invalid': true as const } : {}), ...(error || hint ? { 'aria-describedby': `${id}-h` } : {}) })}{error ? <span className="err" id={`${id}-h`}>{error}</span> : hint ? <span className="hint" id={`${id}-h`}>{hint}</span> : null}</div>;
}
type TextProps = { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; type?: string; autoComplete?: string; placeholder?: string; full?: boolean; maxLength?: number; inputMode?: 'numeric' | 'tel' | 'email' | 'text' };
export const Text = ({ label, value, onChange, error, hint, full, ...r }: TextProps) => {
  const [showPw, setShowPw] = useState(false);
  const isPw = r.type === 'password';
  return (
    <Field {...{ label, error, hint, full }}>
      {(p) =>
        isPw ? (
          <div className="pw-wrap">
            <input
              className="in pw-in"
              {...p}
              {...r}
              type={showPw ? 'text' : 'password'}
              value={value}
              onChange={(e) => onChange(e.target.value)}
            />
            <button
              type="button"
              className="pw-toggle"
              aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}
              aria-pressed={showPw}
              onClick={() => setShowPw((x) => !x)}
            >
              <Icon n={showPw ? 'eyeOff' : 'eye'} />
              <span>{showPw ? 'Gizle' : 'Göster'}</span>
            </button>
          </div>
        ) : (
          <input className="in" {...p} {...r} value={value} onChange={(e) => onChange(e.target.value)} />
        )
      }
    </Field>
  );
};
export const Area = ({ label, value, onChange, error, hint, full, ...r }: TextProps & { rows?: number }) => <Field {...{ label, error, hint, full }}>{(p) => <textarea className="in" {...p} placeholder={r.placeholder} maxLength={r.maxLength} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;

/** Türkçe binlik ayırıcıyla sayı girişi */
export function Num({ label, value, onChange, unit, error, hint, decimal, plain, placeholder, full }: { label: string; value: number | null; onChange: (v: number | null) => void; unit?: string; error?: string; hint?: string; decimal?: boolean; plain?: boolean; placeholder?: string; full?: boolean }) {
  const show = (v: number | null) => (v === null ? '' : plain ? String(v) : v.toLocaleString('tr-TR'));
  const [raw, setRaw] = useState<string | null>(null);
  return <Field {...{ label, error, hint, full }}>{(p) => <div className="unit"><input className="in num" {...p} inputMode={decimal ? 'decimal' : 'numeric'} placeholder={placeholder} value={raw ?? show(value)} onChange={(e) => {
    if (decimal) { const s = e.target.value.replace(/[^\d,.]/g, ''); setRaw(s); const n = parseFloat(s.replace(',', '.')); onChange(Number.isFinite(n) ? n : null); }
    else { const d = e.target.value.replace(/\D/g, '').slice(0, 12); onChange(d ? Number(d) : null); }
  }} onBlur={() => setRaw(null)} />{unit ? <i>{unit}</i> : null}</div>}</Field>;
}
export const Pick = ({ label, value, onChange, options, empty = 'Seç', error, hint, full }: { label: string; value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[]; empty?: string | null; error?: string; hint?: string; full?: boolean }) => <Field {...{ label, error, hint, full }}>{(p) => <select className="in" {...p} value={value} onChange={(e) => onChange(e.target.value)}>{empty !== null ? <option value="">{empty}</option> : null}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>;
export const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) => <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
export const CityPick = ({ city, district, onChange, errors = {} }: { city: number; district: string; onChange: (c: number, d: string) => void; errors?: Record<string, string> }) => <><Pick label="İl" value={city ? String(city) : ''} onChange={(v) => onChange(Number(v), '')} options={PROVINCES_AZ.map((p) => [String(p.code), p.name] as const)} error={errors.city} /><Pick label="İlçe" value={district} onChange={(v) => onChange(city, v)} options={(getProvince(city)?.districts ?? []).map((d) => [d, d] as const)} error={errors.district} /></>;

export const Note = ({ kind = '', icon = 'info', children }: { kind?: '' | 'ok' | 'warn' | 'bad'; icon?: IconName; children: ReactNode }) => <div className={`note ${kind}`} role={kind === 'bad' ? 'alert' : undefined}><Icon n={icon} /><div>{children}</div></div>;
export const Empty = ({ art, title, children, action }: { art: Art; title: string; children?: ReactNode; action?: ReactNode }) => <div className="empty"><Shot art={art} /><h2>{title}</h2>{children ? <p>{children}</p> : null}{action}</div>;

export function Sheet({ title, onClose, children, footer, wide }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const close = useRef(onClose); close.current = onClose; const id = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null; ref.current?.querySelector<HTMLElement>('main input, main button, main select, main textarea, header button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); if (e.key === 'Tab' && ref.current) { const f = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input,select,textarea')].filter((x) => x.offsetParent); const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); } } };
    document.addEventListener('keydown', key); const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = o; before?.focus?.(); };
  }, []);
  return <div className={`sheet${wide ? ' drawer' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id}><header><h2 id={id}>{title}</h2><button className="round" onClick={onClose} aria-label="Kapat"><Icon n="x" /></button></header><main>{children}</main>{footer ? <footer>{footer}</footer> : null}</div></div>;
}

/** Veri çekme: yükleniyor, hata ve yenileme durumlarıyla */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [s, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true }); const n = useRef(0);
  const load = async (quiet = false) => { const k = ++n.current; if (!quiet) set((x) => ({ ...x, loading: true, error: null })); try { const data = await fn(); if (k === n.current) set({ data, error: null, loading: false }); } catch (e) { if (k === n.current) set((x) => ({ ...x, error: (e as Error).message, loading: false })); } };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, deps);
  return { ...s, reload: load };
}
export const Loading = ({ state, children }: { state: { data: unknown; error: string | null; loading: boolean; reload: () => unknown }; children: ReactNode }) => state.error && !state.data ? <Note kind="bad" icon="warn">{state.error} <button className="link" onClick={() => state.reload()}>Yeniden dene</button></Note> : state.data === null ? <div style={{ paddingBlock: 18 }}><span className="loading-pulse" role="status">Yükleniyor…</span></div> : <>{children}</>;
