'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StoreProvider, useStore } from '@/client/store';
import { OPERATOR, SITE_NAME, SITE_TAGLINE } from '@/domain/site';
import { BrandLogo, Icon, type IconName } from './ui';
import { PwaRegister } from './pwa';
import { AiCarFinder } from './assistant';

const MENU = [
  ['/acil-satilik', 'Acil satılık'],
  ['/ilanlar/kara', 'Kara'],
  ['/ilanlar/deniz', 'Deniz'],
  ['/talep', 'Taşıt talebi'],
  ['/deger', 'Değerleme'],
  ['/oneri', 'Taşıt öner'],
] as const;

const DRAWER_GROUPS: [string, [string, IconName, string][]][] = [
  ['Keşfet', [
    ['/acil-satilik', 'bolt', 'Acil satılık ilanlar'],
    ['/ilanlar', 'search', 'Bütün ilanlar'],
    ['/ilanlar/kara', 'garage', 'Kara taşıtları'],
    ['/ilanlar/deniz', 'compass', 'Deniz taşıtları'],
    ['/kategoriler', 'grid', 'Bütün kategoriler'],
    ['/ilanlar?fiyat-dusen=1', 'gauge', 'Fiyatı düşenler'],
  ]],
  ['Araçlar', [
    ['/talep', 'plus', 'Taşıt talebi bırak'],
    ['/deger', 'gauge', 'Emsal değerleme'],
    ['/oneri', 'compass', 'Taşıt önerisi'],
    ['/karsilastir', 'compare', 'Karşılaştırma'],
    ['/garaj', 'calendar', 'Garajım'],
    ['/galeri-basvurusu', 'shield', 'Galeri başvurusu'],
  ]],
  ['Destek ve güvenlik', [
    ['/guvenlik', 'shield', 'Güvenli alışveriş'],
    ['/destek', 'info', 'Destek'],
  ]],
];

const FOOT: [string, [string, string][]][] = [
  ['Taşıtlar', [['/acil-satilik', 'Acil satılık ilanlar'], ['/ilanlar/otomobil', 'Otomobil'], ['/ilanlar/suv-arazi-pickup', 'SUV ve pick-up'], ['/ilanlar/motosiklet', 'Motosiklet'], ['/ilanlar/kamyon-kamyonet', 'Kamyon'], ['/kategoriler', 'Bütün kategoriler']]],
  ['Araçlar', [['/talep', 'Taşıt talebi bırak'], ['/deger', 'Emsal değerleme'], ['/oneri', 'Taşıt önerisi'], ['/karsilastir', 'Karşılaştırma'], ['/garaj', 'Garajım'], ['/galeri-basvurusu', 'Galeriler için']]],
  ['Yardım', [['/guvenlik', 'Güvenli alışveriş'], ['/destek', 'Destek'], ['/sayfa/ilan-kurallari', 'İlan kuralları'], ['/hukuka-aykiri-icerik', 'Hukuka aykırı içerik bildir']]],
  ['Yasal', [['/sayfa/uyelik-sozlesmesi', 'Üyelik sözleşmesi'], ['/sayfa/aydinlatma-metni', 'KVKK aydınlatma metni'], ['/sayfa/cerez-politikasi', 'Çerez politikası'], ['/sayfa/kunye', 'Künye ve iletişim']]],
];

type ThemeMode = 'pistachio' | 'dark' | 'light';
const THEME_ORDER: ThemeMode[] = ['pistachio', 'dark', 'light'];
const THEME_LABEL: Record<ThemeMode, string> = {
  pistachio: 'Antrasit koyu tema',
  dark: 'Gece koyu tema',
  light: 'Açık tema',
};

function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>('pistachio');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('tema-v2') as ThemeMode | null;
      const initial: ThemeMode = saved && THEME_ORDER.includes(saved) ? saved : 'pistachio';
      setTheme(initial);
      document.documentElement.dataset.theme = initial;
    } catch {
      document.documentElement.dataset.theme = 'pistachio';
    }
  }, []);
  const toggle = () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length]!;
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('tema-v2', next); } catch { /* yok */ }
  };
  return { dark: theme !== 'light', theme, label: THEME_LABEL[theme], nextLabel: THEME_LABEL[THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length]!], toggle };
}

function MobileDrawer({ open, onClose, dark, nextLabel, toggleTheme }: { open: boolean; onClose: () => void; dark: boolean; nextLabel: string; toggleTheme: () => void }) {
  const s = useStore();
  const path = usePathname();
  const ref = useRef<HTMLElement>(null); const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; const before = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')].filter((x) => x.offsetParent);
      const a = f[0], z = f[f.length - 1];
      if (!a || !z) return;
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, [open]);

  if (!open) return null;
  const cur = (h: string) => (path === h || (h !== '/' && !h.includes('?') && path.startsWith(`${h}/`)) ? { 'aria-current': 'page' as const } : {});

  return (
    <div className="mob-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="mob-drawer" id="mobil-menu" ref={ref} role="dialog" aria-modal="true" aria-label="Gezinme menüsü">
        <header className="mob-drawer-head">
          <Link href="/" onClick={onClose} aria-label={`${SITE_NAME}, ana sayfa`}><BrandLogo /></Link>
          <button type="button" className="round" onClick={onClose} aria-label="Menüyü kapat"><Icon n="x" /></button>
        </header>
        <div className="mob-drawer-body">
          <Link href="/ilan-ver" className="btn main block" onClick={onClose}><Icon n="plus" />İlan ver</Link>
          {DRAWER_GROUPS.map(([title, links]) => (
            <div key={title} className="mob-group">
              <p className="mob-group-title">{title}</p>
              <nav aria-label={title}>
                {links.map(([h, icon, label]) => (
                  <Link key={h} href={h} onClick={onClose} {...cur(h)}>
                    <Icon n={icon} />
                    <span>{label}</span>
                  </Link>
                ))}
              </nav>
            </div>
          ))}
        </div>
        <footer className="mob-drawer-foot">
          <button type="button" className="mob-theme-btn" onClick={toggleTheme}>
            <Icon n={dark ? 'sun' : 'moon'} />
            <span>Tema: {nextLabel}</span>
          </button>
          <Link href={s.user ? '/hesabim' : '/giris'} className="btn s line block" onClick={onClose}>
            <Icon n="user" />{s.user ? `${s.user.firstName} · Hesabım` : 'Giriş yap'}
          </Link>
        </footer>
      </aside>
    </div>
  );
}

function Top() {
  const s = useStore();
  const path = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { dark, nextLabel, toggle } = useTheme();

  useEffect(() => { setDrawerOpen(false); }, [path]);

  const cur = (h: string) => (path === h || path.startsWith(`${h}/`) ? { 'aria-current': 'page' as const } : {});
  const ico = (href: string, n: IconName, label: string, c = 0, wide = false) => (
    <Link href={href} className={`round${wide ? ' only-wide' : ''}`} aria-label={c ? `${label}, ${c} yeni` : label} title={label}>
      <Icon n={n} />
      {c ? <span className="count num">{c > 9 ? '9+' : c}</span> : null}
    </Link>
  );

  return (
    <>
      <header className="top">
        <div className="wrap">
          <Link href="/" aria-label={`${SITE_NAME}, ana sayfa`}><BrandLogo /></Link>
          <nav className="menu" aria-label="Ana menü">
            {MENU.map(([h, l]) => (
              <Link key={h} href={h} className={h === '/acil-satilik' ? 'urgent-nav' : undefined} {...cur(h)}>
                {l}
              </Link>
            ))}
          </nav>
          <span className="grow" />
          {ico('/ilanlar', 'search', 'İlan ara')}
          <button type="button" className="round" onClick={toggle} aria-label={`Temayı değiştir (${nextLabel})`} title={`Sonraki tema: ${nextLabel}`}>
            <Icon n={dark ? 'sun' : 'moon'} />
          </button>
          {ico('/favoriler', 'heart', 'Favoriler', 0, true)}
          {ico('/mesajlar', 'chat', 'Mesajlar', s.unread, true)}
          {s.user ? ico('/bildirimler', 'bell', 'Bildirimler', s.notices) : null}
          {s.user ? (
            <Link href="/hesabim" className="nav-account only-wide">{s.user.firstName}</Link>
          ) : (
            <Link href="/giris" className="nav-account only-wide">Giriş yap</Link>
          )}
          <Link href="/ilan-ver" className="btn main">İlan ver</Link>
          <button
            type="button"
            className="round burger"
            aria-label={drawerOpen ? 'Menüyü kapat' : 'Menüyü aç'}
            aria-expanded={drawerOpen}
            aria-controls="mobil-menu"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <Icon n={drawerOpen ? 'x' : 'menu'} />
          </button>
        </div>
      </header>
      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} dark={dark} nextLabel={nextLabel} toggleTheme={toggle} />
    </>
  );
}

function Dock() {
  const s = useStore();
  const path = usePathname();
  const active = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));
  const it = (href: string, n: IconName, l: string, c = 0) => (
    <Link href={href} {...(active(href) ? { 'aria-current': 'page' as const } : {})}>
      <Icon n={n} />
      {c ? <span className="count num">{c > 9 ? '9+' : c}</span> : null}
      <span>{l}</span>
    </Link>
  );
  return (
    <nav className="dock" aria-label="Mobil alt menü">
      {it('/', 'home', 'Keşfet')}
      {it('/ilanlar', 'search', 'İlanlar')}
      <Link href="/ilan-ver" className="plus" {...(active('/ilan-ver') ? { 'aria-current': 'page' as const } : {})}>
        <i><Icon n="plus" /></i>
        <span>İlan ver</span>
      </Link>
      {it('/mesajlar', 'chat', 'Mesajlar', s.unread)}
      {it(s.user ? '/hesabim' : '/giris', 'user', s.user ? 'Hesabım' : 'Giriş')}
    </nav>
  );
}

function CompareBar() {
  const s = useStore();
  const path = usePathname();
  if (s.compare.length < 2 || !(path === '/' || path === '/favoriler' || /^\/ilan(lar)?(\/|$)/.test(path))) return null;
  return (
    <div className="wrap compare-float">
      <div>
        <span className="row" style={{ gap: 8 }}><Icon n="compare" /><span className="num"><b>{s.compare.length} ilan</b> karşılaştırmada</span></span>
        <Link className="btn s main" href="/karsilastir">Yan yana gör<Icon n="right" /></Link>
      </div>
    </div>
  );
}

function Cookies() {
  const [show, set] = useState(false);
  useEffect(() => { try { set(!localStorage.getItem('cerez-bilgi')); } catch { /* yok */ } }, []);
  return show ? (
    <aside className="cookie" aria-label="Çerez bilgilendirmesi">
      <p>Oturum ve doğrulama çerezleri ile tema ve görünüm tercihlerini saklıyoruz. Reklam veya izleme aracı kullanılmaz.</p>
      <div className="row">
        <button className="btn s main" onClick={() => { set(false); try { localStorage.setItem('cerez-bilgi', '1'); } catch { /* yok */ } }}>Anladım</button>
        <Link className="btn s line" href="/sayfa/cerez-politikasi">Çerez politikası</Link>
      </div>
    </aside>
  ) : null;
}

export function Shell({ children, announcement, before }: { children: ReactNode; announcement?: string; before?: ReactNode }) {
  return (
    <StoreProvider>
      <PwaRegister />
      <a className="skip" href="#icerik">İçeriğe geç</a>
      {before}
      {announcement ? <p className="banner" role="note">{announcement}</p> : null}
      <Top />
      <main id="icerik">{children}</main>
      <CompareBar />
      <footer className="foot">
        <div className="wrap stack" style={{ gap: 36 }}>
          <div className="cols">
            <div className="stack-s" style={{ gap: 12 }}>
              <Link href="/" aria-label={`${SITE_NAME}, ana sayfa`}><BrandLogo /></Link>
              <p className="foot-slogan">{SITE_TAGLINE}</p>
              <p style={{ maxWidth: '30ch', fontSize: 14 }}>Kara ve deniz taşıtları için ekspertiz şemalı, emsal fiyatlı ikinci el ilan pazarı.</p>
            </div>
            {FOOT.map(([t, ls]) => (
              <div key={t}>
                <h3>{t}</h3>
                <ul>{ls.map(([h, l]) => <li key={h}><Link href={h}>{l}</Link></li>)}</ul>
              </div>
            ))}
          </div>
          <div className="foot-bar">
            <p>{SITE_NAME} alıcı ile satıcıyı buluşturan ücretsiz bir ilan platformudur, satışın tarafı değildir.{OPERATOR.legalName.startsWith('[') ? '' : ` ${OPERATOR.legalName}`}</p>
            <p>{SITE_TAGLINE} · Bireysel ve galeri · Kara ve deniz</p>
          </div>
        </div>
      </footer>
      <Dock />
      <AiCarFinder />
      <Cookies />
    </StoreProvider>
  );
}
