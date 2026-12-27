'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from './api';
import type { Session } from './types';

type Store = Session & {
  ready: boolean; refresh: () => Promise<void>; toast: (m: string) => void;
  favs: Set<number>; toggleFav: (id: number) => void; compare: number[]; toggleCompare: (id: number) => void; clearCompare: () => void; recent: number[]; seen: (id: number) => void;
  /** Hatayı bildirime çevirerek bir işlem çalıştırır; başarılıysa true */
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>; needLogin: () => boolean;
  /** Google ile giriş bu kurulumda açık mı; sunucudan bir kez okunur, bilinmiyorsa açık sayılır */
  google: boolean;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error('Store yok'); return s; };
const read = (k: string): number[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter(Number.isFinite) : []; } catch { return []; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* gizli pencerede kapalı olabilir */ } };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ user: null, unread: 0, notices: 0 }); const [ready, setReady] = useState(false); const [favs, setFavs] = useState<Set<number>>(new Set());
  const [compare, setCompare] = useState<number[]>([]); const [recent, setRecent] = useState<number[]>([]); const [msg, setMsg] = useState<string | null>(null); const [google, setGoogle] = useState(true); const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const router = useRouter(); const path = usePathname();
  const toast = useCallback((m: string) => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(null), 4200); }, []);
  const refresh = useCallback(async () => {
    try { const s = await api.session(); setSession(s); if (s.user) { const f = await api.favorites(); setFavs(new Set(f.items.map((l) => l.id))); } else setFavs(new Set()); } catch { /* çevrimdışı */ } finally { setReady(true); }
  }, []);
  useEffect(() => { void refresh(); setCompare(read('karsilastir')); setRecent(read('son-bakilan')); api.providers().then((p) => setGoogle(!!p.google), () => {}); }, [refresh]);
  // Okunmamış sayaçları: sekme görünürken dakikada bir
  useEffect(() => { if (!session.user) return; const t = setInterval(() => { if (document.visibilityState === 'visible') api.session().then(setSession, () => {}); }, 60_000); return () => clearInterval(t); }, [session.user]);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast(ok); return true; } catch (e) { toast((e as Error).message); return false; } }, [toast]);
  const needLogin = useCallback(() => { if (session.user) return false; router.push(`/giris?devam=${encodeURIComponent(path + (typeof location === 'undefined' ? '' : location.search))}`); return true; }, [session.user, router, path]);
  const value = useMemo<Store>(() => ({
    ...session, ready, refresh, toast, favs, compare, recent, run, needLogin, google,
    toggleFav: (id) => { if (needLogin()) return; const on = !favs.has(id); const flip = (x: boolean) => setFavs((s) => { const n = new Set(s); if (x) n.add(id); else n.delete(id); return n; }); flip(on); api.favorite(id, on).then(() => toast(on ? 'Favorilere eklendi. Fiyatı düşerse haber veririz.' : 'Favorilerden çıkarıldı.'), (e) => { flip(!on); toast((e as Error).message); }); },
    toggleCompare: (id) => { const n = compare.includes(id) ? compare.filter((x) => x !== id) : [...compare, id]; if (n.length > 4) { toast('En fazla 4 ilan karşılaştırabilirsin.'); return; } setCompare(n); write('karsilastir', n); toast(compare.includes(id) ? 'Karşılaştırmadan çıkarıldı.' : `Karşılaştırmaya eklendi (${n.length}/4).`); },
    clearCompare: () => { setCompare([]); write('karsilastir', []); },
    seen: (id) => setRecent((r) => { const n = [id, ...r.filter((x) => x !== id)].slice(0, 12); write('son-bakilan', n); return n; }),
  }), [session, ready, refresh, toast, favs, compare, recent, run, needLogin, google]);
  return <Ctx.Provider value={value}>{children}{msg ? <div className="toast" role="status">{msg}</div> : null}</Ctx.Provider>;
}
