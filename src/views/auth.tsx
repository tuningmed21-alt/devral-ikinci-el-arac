'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import { ApiError, type Code } from '@/client/types';
import { Check, Icon, Mark, Note, Text } from './ui';

/** Yalnız site içi adrese dönülür */
export const safeNext = (n: string | null | undefined) => (n && /^\/(?![/\\])/.test(n) ? n : '/');

export function useForm() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [fields, setFields] = useState<Record<string, string>>({});
  const submit = async (fn: () => Promise<unknown>) => { setBusy(true); setError(null); setFields({}); try { await fn(); return true; } catch (e) { setError((e as Error).message); if (e instanceof ApiError) setFields(e.fields ?? {}); return false; } finally { setBusy(false); } };
  return { busy, error, fields, submit, setError };
}

export function CodeForm({ send, verify, onDone, auto, first }: { send: () => Promise<Code>; verify: (c: string) => Promise<unknown>; onDone: () => void; auto?: boolean; first?: Code }) {
  const f = useForm(); const [code, set] = useState(''); const [info, setInfo] = useState<Code>(first ?? {}); const [wait, setWait] = useState(first ? 45 : 0); const sent = useRef(false);
  const go = () => f.submit(async () => { setInfo(await send()); setWait(45); });
  useEffect(() => { if (auto && !first && !sent.current) { sent.current = true; void go(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void f.submit(async () => { await verify(code); onDone(); }); }}>
      {info.testCode ? <Note kind="warn">Doğrulama kodun: <b className="num">{info.testCode}</b></Note> : null}
      {info.warning ? <Note kind="warn" icon="warn">{info.warning}</Note> : null}
      {f.error ? <Note kind="bad" icon="warn">{f.error}</Note> : null}
      <Text label="6 haneli kod" value={code} onChange={(v) => set(v.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" />
      <button className="btn main block" disabled={f.busy || code.length !== 6}>Doğrula</button>
      <button type="button" className="btn line block" disabled={f.busy || wait > 0} onClick={() => go()}>{wait > 0 ? `Yeni kod için ${wait} sn` : 'Kodu yeniden gönder'}</button>
    </form>
  );
}

/** Yalnız gerçekte aktif ve çalışır durumda olan OAuth sağlayıcılarını gösterir (bozuk/kapalı düğme göstermez) */
function SocialLoginBar({ next }: { next: string }) {
  const [prov, setProv] = useState<{ googleWebReady?: boolean; facebook?: boolean; instagram?: boolean }>({});
  useEffect(() => {
    api.providers().then((r) => setProv(r), () => {});
  }, []);

  const hasGoogle = Boolean(prov.googleWebReady);
  const hasFb = Boolean(prov.facebook);
  const hasIg = Boolean(prov.instagram);
  if (!hasGoogle && !hasFb && !hasIg) return null;

  const target = encodeURIComponent(safeNext(next));
  return (
    <div className="auth-social-wrap">
      {hasGoogle ? (
        <a href={`/api/auth/google?devam=${target}&sozlesme=1`} className="btn-google">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z" />
            <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z" />
            <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z" />
          </svg>
          <span>Google ile devam et</span>
        </a>
      ) : null}
      {hasFb || hasIg ? (
        <div className="auth-social-row">
          {hasFb ? (
            <a href={`/api/auth/facebook?devam=${target}&sozlesme=1`} className="btn-social-alt">
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                <path fill="#1877F2" d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.92 3.78-3.92 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.45 2.91h-2.33V22c4.78-.76 8.43-4.92 8.43-9.94Z" />
              </svg>
              <span>Facebook</span>
            </a>
          ) : null}
          {hasIg ? (
            <a href={`/api/auth/instagram?devam=${target}&sozlesme=1`} className="btn-social-alt">
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                <path fill="#E1306C" d="M12 2.2c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.22.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36.1.05.41 2.22.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.22a3.72 3.72 0 0 1-2.28 2.28c-.42.16-1.05.36-2.22.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.22-.41a3.72 3.72 0 0 1-2.28-2.28c-.16-.42-.36-1.05-.41-2.22C2.21 15.58 2.2 15.2 2.2 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.22.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.05-.36 2.22-.41C8.42 2.21 8.8 2.2 12 2.2Z" />
              </svg>
              <span>Instagram</span>
            </a>
          ) : null}
        </div>
      ) : null}
      <div className="auth-divider"><span>veya e-posta / telefon ile</span></div>
    </div>
  );
}

const Frame = ({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) => (
  <div className="wrap auth-page-wrap">
    <div className="narrow">
      <div className="auth-card stack" style={{ gap: 16 }}>
        <div className="row" style={{ gap: 12 }}>
          <span style={{ width: 40, height: 40, flex: 'none' }}><Mark /></span>
          <div>
            <h1 style={{ fontSize: 22 }}>{title}</h1>
            {sub ? <p className="soft small" style={{ marginTop: 4 }}>{sub}</p> : null}
          </div>
        </div>
        {children}
      </div>
    </div>
  </div>
);

export function AuthView({ next, start = 'giris', error: initialError }: { next: string; start?: 'giris' | 'uye-ol'; error?: string | null }) {
  const s = useStore(); const router = useRouter(); const f = useForm(); const to = safeNext(next);
  const [mode, setMode] = useState<'hizli' | 'unuttum' | 'yenile'>('hizli');
  const [channel, setChannel] = useState<'email' | 'phone'>('email');
  const [first, setFirst] = useState<Code>();
  const [v, set] = useState({ email: '', phone: '', password: '', code: '' });
  const [terms, setTerms] = useState(true);
  const [marketing, setMarketing] = useState(false);
  const up = (k: keyof typeof v) => (x: string) => set((o) => ({ ...o, [k]: x }));
  const done = async () => { await s.refresh(); router.replace(to); };
  const go = (m: typeof mode) => { f.setError(null); setMode(m); };
  const form = (fn: () => Promise<unknown>) => (e: FormEvent) => { e.preventDefault(); void f.submit(fn); };
  const errMsg = f.error || initialError;
  const err = errMsg ? <Note kind="bad" icon="warn">{errMsg}</Note> : null;

  if (mode === 'unuttum') return <Frame title="Şifre yenileme" sub="Kayıtlı e-posta adresini yaz, sıfırlama kodu gönderelim"><form className="stack" onSubmit={form(async () => { setFirst(await api.forgot(v.email)); setMode('yenile'); })}>{err}<Text label="E-posta" type="email" autoComplete="email" value={v.email} onChange={up('email')} /><button className="btn main block" disabled={f.busy}>Kod gönder</button></form><button className="link" onClick={() => go('hizli')}>Giriş ekranına dön</button></Frame>;
  if (mode === 'yenile') return <Frame title="Yeni şifre belirle" sub={first?.warning ? 'E-posta gönderimi şu anda kullanılamıyor' : 'Kod birkaç dakika içinde e-postana ulaşır'}><form className="stack" onSubmit={form(async () => { await api.reset({ email: v.email, code: v.code, password: v.password }); await done(); })}>{err}{first?.warning ? <Note kind="warn" icon="warn">{first.warning}</Note> : null}{first?.testCode ? <Note kind="warn">Kodun: <b>{first.testCode}</b></Note> : null}<Text label="6 haneli kod" inputMode="numeric" autoComplete="one-time-code" value={v.code} onChange={(x) => up('code')(x.replace(/\D/g, '').slice(0, 6))} /><Text label="Yeni şifre" type="password" autoComplete="new-password" value={v.password} onChange={up('password')} error={f.fields.password} hint="En az 10 karakter" /><button className="btn main block" disabled={f.busy}>Şifreyi kaydet ve giriş yap</button></form><button className="link" onClick={() => go('unuttum')}>Kodu yeniden iste</button></Frame>;

  return (
    <Frame
      title={start === 'uye-ol' ? 'Hızlı üyelik ve giriş' : 'Giriş yap veya anında katıl'}
      sub="Hesabın varsa doğrudan giriş yapar, yoksa aynı bilgilerle üyeliğini anında açar"
    >
      {err}
      <SocialLoginBar next={to} />

      <div className="auth-channel-tabs" role="tablist" aria-label="Giriş yöntemi">
        <button type="button" role="tab" aria-selected={channel === 'email'} className={channel === 'email' ? 'on' : ''} onClick={() => { f.setError(null); setChannel('email'); }}>
          E-posta (Gmail vb.)
        </button>
        <button type="button" role="tab" aria-selected={channel === 'phone'} className={channel === 'phone' ? 'on' : ''} onClick={() => { f.setError(null); setChannel('phone'); }}>
          <Icon n="phone" /> Telefon numarası
        </button>
      </div>

      {channel === 'email' ? (
        <form
          className="stack"
          noValidate
          onSubmit={form(async () => {
            const res = await api.emailQuickAuth({ email: v.email, password: v.password, terms, marketing });
            s.toast(res.created ? 'Üyeliğin oluşturuldu ve giriş yapıldı' : 'Tekrar hoş geldin');
            await done();
          })}
        >
          <Text label="E-posta adresi" type="email" autoComplete="email" placeholder="ornek@gmail.com" value={v.email} onChange={up('email')} error={f.fields.email} />
          <Text label="Şifre" type="password" autoComplete="current-password" value={v.password} onChange={up('password')} error={f.fields.password} hint="En az 6 karakter · Sağdaki Göster düğmesiyle kontrol edebilirsin" />
          <Check checked={terms} onChange={setTerms}>
            18 yaşını doldurduğumu ve <Link className="link" href="/sayfa/uyelik-sozlesmesi" target="_blank">Üyelik Sözleşmesi</Link>’ni kabul ettiğimi beyan ederim
          </Check>
          {start === 'uye-ol' ? (
            <Check checked={marketing} onChange={setMarketing}>
              Yenilik ve kampanya e-postaları almak istiyorum (isteğe bağlı · <Link className="link" href="/sayfa/ticari-ileti-metni" target="_blank">ticari ileti metni</Link>)
            </Check>
          ) : null}
          <button className="btn main block" disabled={f.busy}>
            {f.busy ? 'Giriş yapılıyor…' : 'E-posta ile devam et'}
          </button>
        </form>
      ) : (
        <form
          className="stack"
          noValidate
          onSubmit={form(async () => {
            const res = await api.phoneQuickAuth({
              phone: v.phone,
              password: v.password,
              mode: 'auto',
              terms,
            });
            s.toast(res.created ? 'Telefon numaranla üyeliğin açıldı' : 'Giriş yapıldı');
            await done();
          })}
        >
          <Text label="Cep telefonu" type="tel" inputMode="tel" autoComplete="tel" placeholder="0539 718 74 86" value={v.phone} onChange={up('phone')} error={f.fields.phone} />
          <Text label="Şifre" type="password" autoComplete="current-password" value={v.password} onChange={up('password')} error={f.fields.password} hint="En az 6 karakter · Sağdaki Göster düğmesiyle kontrol edebilirsin" />
          <Check checked={terms} onChange={setTerms}>
            18 yaşını doldurduğumu ve <Link className="link" href="/sayfa/uyelik-sozlesmesi" target="_blank">Üyelik Sözleşmesi</Link>’ni kabul ettiğimi beyan ederim
          </Check>
          <button className="btn main block" disabled={f.busy}>
            {f.busy ? 'Giriş yapılıyor…' : 'Telefonla devam et'}
          </button>
        </form>
      )}

      <div className="row between small soft">
        <span>Resmi kimlik/SMS doğrulaması yalnız ilan yayınlarken istenir · <Link className="link" href="/sayfa/aydinlatma-metni" target="_blank">KVKK</Link></span>
        {channel === 'email' ? <button className="link" onClick={() => go('unuttum')}>Şifremi unuttum</button> : null}
      </div>
    </Frame>
  );
}

/** Üye gerektiren sayfaların kapısı */
export function Member({ children, why }: { children: ReactNode; why: string }) {
  const path = usePathname();
  const s = useStore(); const router = useRouter();
  if (!s.ready) return <div className="wrap sec"><span role="status" className="soft">Yükleniyor…</span></div>;
  const back = path + (typeof location === 'undefined' ? '' : location.search);
  if (!s.user) return (
    <Frame title="Devam etmek için giriş yap" sub={why}>
      <SocialLoginBar next={back} />
      <button className="btn main block" onClick={() => router.push(`/giris?devam=${encodeURIComponent(back)}`)}>E-posta veya telefonla devam et</button>
      <Link className="link small" href="/ilanlar">Üye olmadan ilanlara göz at</Link>
    </Frame>
  );
  return <>{children}</>;
}
