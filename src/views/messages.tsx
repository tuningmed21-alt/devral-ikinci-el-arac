'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messageWarning, SAFETY_TIPS } from '@/domain/rules';
import { formatPrice } from '@/domain/text';
import { STATUS_LABEL, type Message, type Thread } from '@/domain/types';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import { Member } from './auth';
import { ThreadAssistantBar, ThreadPinsSheet } from './community-views';
import { LiveInspectionSheet } from './live-inspection';
import { SecretBargainSheet } from './offers-process';
import { Ago, Empty, Icon, Loading, Note, Sheet, Text, useLoad } from './ui';

const when = (d: string) => new Date(d).toLocaleString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
function VisitSheet({ id, onClose, onSent }: { id: string; onClose: () => void; onSent: () => void }) {
  const s = useStore(); const [day, setDay] = useState(''); const [hour, setHour] = useState('14:00'); const [place, setPlace] = useState('');
  return <Sheet title="Görüşme öner" onClose={onClose} footer={<button className="btn main block" disabled={!day || place.trim().length < 3} onClick={async () => { if (await s.run(() => api.send(id, { visit: { at: new Date(`${day}T${hour}`).toISOString(), place } }), 'Öneri gönderildi.')) { onSent(); onClose(); } }}>Öner</button>}><div className="stack"><div className="two"><Text label="Gün" type="date" value={day} onChange={setDay} /><Text label="Saat" type="time" value={hour} onChange={setHour} /></div><Text label="Buluşma yeri" value={place} onChange={setPlace} maxLength={120} placeholder="Örneğin ekspertiz merkezi" /><Note icon="shield">Gündüz, kalabalık bir yerde buluşun. Ekspertiz merkezi iyi bir seçimdir.</Note></div></Sheet>;
}
function Talk({ t, onBack, changed }: { t: Thread; onBack: () => void; changed: () => void }) {
  const s = useStore(); const [list, setList] = useState<Message[] | null>(null); const [body, set] = useState(''); const [visit, setVisit] = useState(false); const [bargain, setBargain] = useState(false); const [pins, setPins] = useState(false); const [liveCall, setLiveCall] = useState(false); const log = useRef<HTMLDivElement>(null); const last = useRef(''); const dmQueue = useRef<string[]>([]); const dmBusy = useRef(false); const { toast } = s;
  const load = useCallback(async () => { try { const m = await api.messages(t.id); setList(m); const id = m[m.length - 1]?.id ?? ''; if (id !== last.current) { last.current = id; requestAnimationFrame(() => log.current?.scrollTo({ top: 1e9 })); changed(); } } catch (e) { toast((e as Error).message); } }, [t.id, toast, changed]);
  // Sunucusuz barındırmada açık bağlantı tutulmadığı için görüşme 5 saniyede bir tazelenir
  useEffect(() => { void load(); const x = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 5000); return () => clearInterval(x); }, [load]);
  const drainDm = async () => {
    if (dmBusy.current) return;
    dmBusy.current = true;
    try {
      while (dmQueue.current.length > 0) {
        const nextText = dmQueue.current.shift()!;
        const ok = await s.run(() => api.send(t.id, { body: nextText }));
        if (ok) await load();
        else set((cur) => cur || nextText);
      }
    } finally {
      dmBusy.current = false;
    }
  };
  const send = () => { const text = body.trim(); if (!text) return; set(''); dmQueue.current.push(text); void drainDm(); };
  return <section className="talk" aria-label={`${t.other} ile görüşme`}><header><button className="round back" aria-label="Görüşmelere dön" onClick={onBack}><Icon n="left" /></button><div className="grow"><p className="b one">{t.other}</p><p className="small soft one"><Link href={`/ilan/${t.listing.id}`} className="link">{t.listing.title}</Link>, {t.listing.status === 'yayinda' ? formatPrice(t.listing.price) : STATUS_LABEL[t.listing.status]}</p></div><button className="btn s" onClick={() => setVisit(true)}><Icon n="calendar" /><span className="only-wide" style={{ display: 'inline' }}>Görüşme öner</span></button><button className="btn s sea" onClick={() => setBargain(true)}><Icon n="shield" /><span className="only-wide" style={{ display: 'inline' }}>Gizli pazarlık</span></button><button className="btn s line" onClick={() => setLiveCall(true)}><Icon n="camera" /><span className="only-wide" style={{ display: 'inline' }}>Canlı inceleme</span></button><button className="btn s line" onClick={() => setPins(true)}><Icon n="pin" /><span className="only-wide" style={{ display: 'inline' }}>Fotoğraf soruları</span></button><button className="btn s line" onClick={() => void s.run(async () => { await api.block(t.id, !t.blocked); changed(); }, t.blocked ? 'Engel kaldırıldı.' : 'Bu kişi engellendi.')}>{t.blocked ? 'Engeli kaldır' : 'Engelle'}</button></header>
    <ThreadAssistantBar threadId={t.id} role={t.role} onSent={() => void load()} />
    <div className="log" ref={log} role="log" aria-live="polite"><Note icon="shield">{SAFETY_TIPS[0]}</Note>{list === null ? <p className="soft">Yükleniyor…</p> : list.map((m) => <div key={m.id} style={{ display: 'contents' }}><div className={`msg${m.mine ? ' me' : ''}`}>{m.isAiAssistant ? <span className="tag" style={{ marginBottom: 4, display: 'inline-flex' }}><Icon n="spark" />Yapay Zekâ Satış Asistanı</span> : null}{m.visit ? <div className="stack-s"><p className="b">{when(m.visit.at)}</p><p>{m.visit.place}</p>{m.visit.status === 'onerildi' && !m.mine ? <div className="row"><button className="btn s main" onClick={() => void s.run(async () => { await api.answerVisit(t.id, m.id, 'kabul'); await load(); })}>Kabul et</button><button className="btn s" onClick={() => void s.run(async () => { await api.answerVisit(t.id, m.id, 'red'); await load(); })}>Uymuyor</button></div> : <p className="small">{{ onerildi: 'Yanıt bekleniyor', kabul: 'Kabul edildi', red: 'Uygun değil' }[m.visit.status]}</p>}</div> : m.body}<Ago at={m.at} /></div>{m.warn ? <Note kind="warn" icon="warn">{messageWarning(m.body) ?? SAFETY_TIPS[0]}</Note> : null}</div>)}</div>
    {t.blocked ? <p className="soft" style={{ padding: 16 }}>Bu kişiyi engelledin. Yazmak için engeli kaldır.</p> : <form onSubmit={(e) => { e.preventDefault(); send(); }}><input className="in" aria-label="Mesajın" placeholder="Mesaj yaz" value={body} maxLength={2000} onChange={(e) => set(e.target.value)} autoComplete="off" /><button className="btn main" disabled={!body.trim()} aria-label="Gönder"><Icon n="send" /></button></form>}{visit ? <VisitSheet id={t.id} onClose={() => setVisit(false)} onSent={() => void load()} /> : null}{bargain ? <SecretBargainSheet threadId={t.id} role={t.role} onClose={() => setBargain(false)} onChanged={() => void load()} /> : null}{pins ? <ThreadPinsSheet threadId={t.id} role={t.role} onClose={() => setPins(false)} onChanged={() => void load()} /> : null}{liveCall ? <LiveInspectionSheet threadId={t.id} role={t.role} onClose={() => setLiveCall(false)} onFallbackMessage={() => void load()} /> : null}</section>;
}
function Inbox({ open }: { open: string | null }) {
  const f = useLoad(() => api.threads()); const [cur, set] = useState(open); const { refresh } = useStore(); const reload = useRef(f.reload); reload.current = f.reload; const changed = useCallback(() => { void reload.current(true); void refresh(); }, [refresh]);
  const t = f.data?.find((x) => x.id === cur);
  return <div className="wrap" style={{ paddingBlock: '20px 40px' }}><h1 style={{ marginBottom: 16 }} className={t ? 'only-wide' : ''}>Mesajlar</h1><Loading state={f}>{f.data?.length ? <div className={`chat${t ? ' open' : ''}`}><div className="inbox">{f.data.map((x) => <button key={x.id} aria-current={x.id === cur || undefined} onClick={() => set(x.id)}>{x.listing.thumb ? <img src={x.listing.thumb} alt="" /> : <span />}<span><span className="b one" style={{ display: 'block' }}>{x.other}</span><span className="small soft one" style={{ display: 'block' }}>{x.listing.title}</span><span className={`small one${x.unread ? ' b' : ' soft'}`} style={{ display: 'block' }}>{x.last}</span></span><span className="small soft" style={{ textAlign: 'end' }}><Ago at={x.at} />{x.unread ? <span className="count" style={{ position: 'static', display: 'inline-block', marginInlineStart: 6 }}>{x.unread}</span> : null}</span></button>)}</div>{t ? <Talk key={t.id} t={t} onBack={() => set(null)} changed={changed} /> : <div className="empty only-wide"><p>Soldan bir görüşme seç.</p></div>}</div> : <Empty art="moto" title="Henüz mesajın yok" action={<Link className="btn main" href="/ilanlar">İlanlara bak</Link>}>Bir ilandaki satıcıya yazdığında görüşme burada görünür.</Empty>}</Loading></div>;
}
export const MessagesView = ({ open }: { open: string | null }) => <Member why="Satıcı ve alıcılarla mesajlaşmak için giriş yap."><Inbox open={open} /></Member>;
