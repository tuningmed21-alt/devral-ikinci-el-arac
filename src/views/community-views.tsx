'use client';
/**
 * Faz 4 arayüz bileşenleri:
 * - 17: PhotoPinAskSheet, PublicPhotoPinsSection, ThreadPinsSheet (fotoğrafa dokun, soru sor)
 * - 14: OwnerQaSection (bu modeli kullananlara sor — AI yanıtlarından kesin ayrı)
 * - 16: PollCreatorSheet + PublicPollPageView (aile ve arkadaş oylaması)
 * - 20: SellerAssistantSheet + ThreadAssistantBar (yapay zekâ satış asistanı)
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type {
  OwnerQaResponse,
  PhotoPinItem,
  PollSummary,
  PublicPinItem,
  PublicPollView,
  SellerAssistantConfig,
  ThreadAssistantState,
} from '@/client/types';
import { imageContentRect, pointToNormalizedPin } from '@/domain/community-ai';
import { provinceName } from '@/domain/geo';
import { formatPrice, nf } from '@/domain/text';
import { STATUS_LABEL, type Listing, type Photo } from '@/domain/types';
import { shrink } from './sell';
import { Ago, Area, Check, Icon, Loading, Note, Num, Pick, Sheet, Text, useLoad } from './ui';

/** Görselin gerçek içerik dikdörtgeni üzerinde normalize 0..1 işareti kaymadan çizen yardımcı */
function PinnedPhoto({
  src,
  alt,
  pin,
  interactive,
  onPick,
}: {
  src: string;
  alt: string;
  pin: { x: number; y: number } | null;
  interactive?: boolean;
  onPick?: (pt: { x: number; y: number }) => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0, nw: 0, nh: 0 });

  const measure = () => {
    const el = imgRef.current;
    if (!el) return;
    setBox({ w: el.clientWidth, h: el.clientHeight, nw: el.naturalWidth, nh: el.naturalHeight });
  };

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [src]);

  const rect = imageContentRect(box.w, box.h, box.nw, box.nh);

  return (
    <div className="pin-stage" style={{ position: 'relative', background: '#091322', borderRadius: 12, overflow: 'hidden' }}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={measure}
        style={{ display: 'block', width: '100%', maxHeight: '52vh', objectFit: 'contain', cursor: interactive ? 'crosshair' : 'default' }}
        onClick={(e) => {
          if (!interactive || !onPick || !imgRef.current) return;
          const r = imgRef.current.getBoundingClientRect();
          const pt = pointToNormalizedPin(
            e.clientX - r.left,
            e.clientY - r.top,
            r.width,
            r.height,
            imgRef.current.naturalWidth,
            imgRef.current.naturalHeight,
          );
          if (pt) onPick(pt);
        }}
      />
      {pin && box.w > 0 && box.nw > 0 ? (
        <span
          aria-hidden="true"
          className="pin-dot"
          style={{
            left: `${rect.left + pin.x * rect.width}px`,
            top: `${rect.top + pin.y * rect.height}px`,
          }}
        />
      ) : null}
    </div>
  );
}

export function PhotoPinAskSheet({
  listingId,
  photo,
  onClose,
}: {
  listingId: number;
  photo: Photo;
  onClose: () => void;
}) {
  const s = useStore();
  const router = useRouter();
  const [pin, setPin] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (busy || question.trim().length < 4) return;
    setBusy(true);
    let tid = '';
    const ok = await s.run(async () => {
      const r = await api.createPhotoPin(listingId, { photoId: photo.id, x: pin.x, y: pin.y, question: question.trim() });
      tid = r.threadId;
    }, 'İşaretli sorun satıcıya özel mesaj olarak iletildi.');
    setBusy(false);
    if (ok) {
      onClose();
      if (tid) router.push(`/mesajlar?g=${tid}`);
    }
  };

  return (
    <Sheet
      wide
      title="Fotoğrafa Dokun, Bu Noktayı Sor"
      onClose={onClose}
      footer={
        <button type="button" className="btn main block" disabled={busy || question.trim().length < 4} onClick={() => void send()}>
          <Icon n="send" /> {busy ? 'Gönderiliyor…' : 'İşaretli Soruyu Satıcıya Gönder'}
        </button>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <p className="small soft">Fotoğraf üzerinde merak ettiğin noktaya dokun (ya da klavyeyle aşağıdaki hızlı bölgelerden birini seç). Soru varsayılan olarak satıcıyla aranda özel kalır.</p>
        <PinnedPhoto src={photo.url} alt={photo.alt} pin={pin} interactive onPick={setPin} />
        <div className="brands" role="group" aria-label="Klavye ile nokta seçimi">
          {([['Sol üst', 0.25, 0.28], ['Orta', 0.5, 0.5], ['Sağ üst', 0.75, 0.28], ['Sol alt', 0.25, 0.72], ['Sağ alt', 0.75, 0.72]] as const).map(([lbl, x, y]) => (
            <button key={lbl} type="button" className="chip" onClick={() => setPin({ x, y })}>{lbl}</button>
          ))}
        </div>
        <Area
          label="Bu nokta hakkında sorun *"
          value={question}
          onChange={setQuestion}
          maxLength={600}
          placeholder="Örn: Sağ ön çamurluktaki bu çizik derin mi, yakın fotoğraf atabilir misiniz?"
        />
      </div>
    </Sheet>
  );
}

export function PublicPhotoPinsSection({ listing }: { listing: Listing }) {
  const f = useLoad<PublicPinItem[]>(() => api.publicPins(listing.id), [listing.id]);
  const list = f.data ?? [];
  if (!list.length) return null;
  return (
    <section className="block stack-s">
      <h2>Fotoğraf Üzerinden Sorulanlar (İki Tarafın İzniyle)</h2>
      <div className="stack-s">
        {list.map((p) => {
          const ph = listing.photos.find((x) => x.id === p.photoId);
          return (
            <div key={p.id} className="box stack-s" style={{ padding: 12 }}>
              {ph ? <PinnedPhoto src={ph.url} alt={ph.alt} pin={{ x: p.x, y: p.y }} /> : null}
              <p className="small"><b>Soru:</b> {p.question}</p>
              <p className="small soft"><b>Satıcı yanıtı:</b> {p.answer}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ThreadPinsSheet({
  threadId,
  role,
  onClose,
  onChanged,
}: {
  threadId: string;
  role: 'alici' | 'satici';
  onClose: () => void;
  onChanged?: () => void;
}) {
  const s = useStore();
  const f = useLoad<PhotoPinItem[]>(() => api.threadPins(threadId), [threadId]);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <Sheet wide title="Fotoğraf Noktası Soruları" onClose={onClose}>
      <Loading state={f}>
        {f.data?.length ? (
          <div className="stack" style={{ gap: 16 }}>
            {f.data.map((pin) => (
              <article key={pin.id} className="box stack-s" style={{ padding: 14 }}>
                {pin.photoValid && pin.photoUrl ? (
                  <PinnedPhoto src={pin.photoUrl} alt="İşaretli fotoğraf" pin={{ x: pin.x, y: pin.y }} />
                ) : (
                  <Note kind="warn" icon="info">Bu işaretin bağlı olduğu fotoğraf silinmiş veya değiştirilmiş; işaret başka bir fotoğrafa taşınmadı.</Note>
                )}
                <p><b>Soru:</b> {pin.question}</p>
                {pin.answer ? <p className="soft"><b>Satıcı yanıtı:</b> {pin.answer}</p> : null}
                {pin.replyMediaUrl ? (
                  pin.replyMediaMime?.startsWith('video/') ? (
                    <video src={pin.replyMediaUrl} controls style={{ width: '100%', maxHeight: 280, borderRadius: 10 }} />
                  ) : (
                    <img src={pin.replyMediaUrl} alt="Satıcı yakın çekim eki" style={{ width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 10 }} />
                  )
                ) : null}

                {role === 'satici' ? (
                  <div className="stack-s">
                    <div className="row" style={{ gap: 8 }}>
                      <input
                        className="in"
                        style={{ minHeight: 38, flex: 1 }}
                        placeholder="Bu nokta için yanıt yaz…"
                        value={replyText[pin.id] ?? ''}
                        onChange={(e) => setReplyText((cur) => ({ ...cur, [pin.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="btn s main"
                        disabled={busyId === pin.id || (replyText[pin.id] ?? '').trim().length < 2}
                        onClick={async () => {
                          setBusyId(pin.id);
                          await s.run(async () => {
                            await api.replyPhotoPin(threadId, pin.id, replyText[pin.id]!.trim());
                            setReplyText((cur) => ({ ...cur, [pin.id]: '' }));
                            await f.reload(true);
                            onChanged?.();
                          }, 'Yanıtın gönderildi.');
                          setBusyId(null);
                        }}
                      >
                        Yanıtla
                      </button>
                    </div>
                    <label className="btn s line" style={{ justifySelf: 'start', cursor: 'pointer' }}>
                      <input
                        type="file"
                        className="sr"
                        accept="image/*,video/mp4,video/webm"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setBusyId(pin.id);
                          await s.run(async () => {
                            const payload = file.type.startsWith('video/') ? file : await shrink(file);
                            await api.uploadPinMedia(threadId, pin.id, payload);
                            await f.reload(true);
                          }, 'Yakın çekim medya eki özel erişimle yüklendi.');
                          setBusyId(null);
                        }}
                      />
                      <Icon n="camera" /> Yakın Çekim Fotoğraf / Kısa Video Ekle
                    </label>
                  </div>
                ) : null}

                {pin.answer ? (
                  <Check
                    checked={role === 'alici' ? pin.buyerPublicConsent : pin.sellerPublicConsent}
                    onChange={(v) => void s.run(async () => {
                      await api.consentPhotoPin(threadId, pin.id, v);
                      await f.reload(true);
                    }, v ? 'Kamuya açık gösterim iznin kaydedildi (iki tarafın da onayı gerekir).' : 'Kamuya açık gösterim iznin geri çekildi.')}
                  >
                    Kişisel bilgiler ayıklanarak bu soru-cevabın ilan sayfasında görünmesine izin veriyorum (istediğimde geri çekebilirim)
                  </Check>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="small soft">Bu görüşmede fotoğraf üzerine işaretlenmiş soru bulunmuyor.</p>
        )}
      </Loading>
    </Sheet>
  );
}

// ——— 14: Bu Modeli Kullananlara Sor (Topluluk S&C)
export function OwnerQaSection({ listing }: { listing: Listing }) {
  const s = useStore();
  const f = useLoad<OwnerQaResponse>(() => api.ownerQa(listing.category, listing.brand, listing.series), [listing.category, listing.brand, listing.series]);
  const [question, setQuestion] = useState('');
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [ansBody, setAnsBody] = useState('');
  const [ansMonths, setAnsMonths] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const existing = f.data?.questions ?? [];
  const similarExisting = question.trim().length >= 6
    ? existing.filter((q) => q.question.toLocaleLowerCase('tr-TR').includes(question.trim().toLocaleLowerCase('tr-TR').slice(0, 12)))
    : [];

  return (
    <section className="block stack" id="kullananlara-sor" aria-label="Bu modeli kullananlara sor">
      <div className="row between" style={{ gap: 10 }}>
        <div>
          <h2>Bu Arabayı Kullananlara Sor — Topluluk Deneyimi</h2>
          <p className="small soft">
            Gerçek üyelerin yakıt, bakım ve kullanım yorumları (yapay zekâ yanıtlarından tamamen ayrıdır).
            {f.data ? <> Garajında bu modeli kaydedip gönüllü katılan üye sayısı: <b>{f.data.optInOwnerCount}</b>.</> : null}
          </p>
        </div>
      </div>

      <div className="box stack-s">
        <Area
          label={`${listing.brandName} ${listing.seriesName} kullananlara sorun`}
          value={question}
          onChange={setQuestion}
          maxLength={500}
          placeholder="Örn: Şehir içi gerçek yakıt tüketimi ve kronik bakım masrafları nasıldır?"
        />
        {similarExisting.length ? (
          <Note icon="info">
            Benzer bir soru daha önce sorulmuş: <b>“{similarExisting[0]!.question}”</b> — yanıtlarını aşağıda inceleyebilirsin.
          </Note>
        ) : null}
        <button
          type="button"
          className="btn s sea"
          style={{ justifySelf: 'start' }}
          disabled={busy || question.trim().length < 8}
          onClick={async () => {
            if (s.needLogin()) return;
            setBusy(true);
            await s.run(async () => {
              const r = await api.askOwnerQa({
                category: listing.category,
                brand: listing.brand,
                series: listing.series,
                yearHint: listing.year,
                fuelHint: typeof listing.attrs.yakit === 'string' ? listing.attrs.yakit : '',
                listingId: listing.id,
                question: question.trim(),
              });
              setQuestion('');
              s.toast(r.notifiedCount ? `Sorun eklendi ve gönüllü ${r.notifiedCount} kullanıcıya iletildi.` : 'Sorun topluluk alanına eklendi.');
              await f.reload(true);
            });
            setBusy(false);
          }}
        >
          <Icon n="chat" /> {busy ? 'Gönderiliyor…' : 'Kullananlara Sor'}
        </button>
      </div>

      <Loading state={f}>
        {existing.length ? (
          <div className="stack-s">
            {existing.map((q) => (
              <article key={q.id} className="box stack-s" style={{ padding: 14 }}>
                <div className="row between" style={{ gap: 8 }}>
                  <p className="b">{q.question}</p>
                  <span className="small soft">{q.askerInitials} · <Ago at={q.createdAt} /></span>
                </div>
                {q.answers.length ? (
                  <div className="stack-s">
                    {q.answers.map((a) => (
                      <div key={a.id} className="box stack-s" style={{ padding: 11, background: 'var(--panel)' }}>
                        <div className="row between" style={{ gap: 8 }}>
                          <span className="small b">
                            {a.authorInitials}
                            {a.garageRegisteredBadge ? <span className="tag" style={{ marginInlineStart: 6 }}>Garajında kayıtlı (beyan)</span> : null}
                            {a.ownershipMonths ? <span className="small soft" style={{ marginInlineStart: 6 }}>· {a.ownershipMonths} ay deneyim</span> : null}
                          </span>
                          <div className="row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              className={`btn s ${a.myVoted ? 'sea' : 'line'}`}
                              onClick={() => {
                                if (s.needLogin()) return;
                                void s.run(async () => { await api.toggleHelpfulQa(a.id); await f.reload(true); });
                              }}
                            >
                              Faydalı ({a.helpfulCount})
                            </button>
                            <button
                              type="button"
                              className="link small"
                              onClick={() => {
                                if (s.needLogin()) return;
                                void s.run(() => api.reportOwnerQa({ targetType: 'yanit', targetId: a.id, reason: 'Uygunsuz veya yanıltıcı yorum bildirimi' }), 'Bildirimin moderasyon kuyruğuna alındı.');
                              }}
                            >
                              Bildir
                            </button>
                          </div>
                        </div>
                        <p className="small">{a.body}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="small soft">Henüz kullanıcı yanıtı yok (uydurma yorum eklenmez).</p>
                )}

                {answeringId === q.id ? (
                  <div className="stack-s">
                    <Num label="Bu modeli kaç ay kullandın? (isteğe bağlı)" unit="ay" value={ansMonths} onChange={setAnsMonths} />
                    <Area label="Deneyimini yaz *" value={ansBody} onChange={setAnsBody} maxLength={1200} placeholder="Yakıt, bakım, parça ve sürüş deneyimini dürüstçe paylaş..." />
                    <div className="row" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn s main"
                        disabled={busy || ansBody.trim().length < 8}
                        onClick={async () => {
                          setBusy(true);
                          await s.run(async () => {
                            await api.answerOwnerQa(q.id, { body: ansBody.trim(), ownershipMonths: ansMonths });
                            setAnsweringId(null);
                            setAnsBody('');
                            setAnsMonths(null);
                            await f.reload(true);
                          }, 'Yanıtın paylaşıldı.');
                          setBusy(false);
                        }}
                      >
                        Yanıtı Yayınla
                      </button>
                      <button type="button" className="btn s line" onClick={() => setAnsweringId(null)}>Vazgeç</button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn s line"
                    style={{ justifySelf: 'start' }}
                    onClick={() => { if (!s.needLogin()) { setAnsweringId(q.id); setAnsBody(''); setAnsMonths(null); } }}
                  >
                    Deneyimini Paylaş / Yanıtla
                  </button>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="small soft">Bu model için henüz soru sorulmadı. İlk soruyu sen sorabilirsin.</p>
        )}
      </Loading>
    </section>
  );
}

// ——— 16: Aile ve Arkadaş Oylaması Oluşturucu + Yönetim Sheet
export function PollCreatorSheet({
  candidateListings,
  onClose,
}: {
  candidateListings: Listing[];
  onClose: () => void;
}) {
  const s = useStore();
  const liveCandidates = candidateListings.filter((l) => l.status === 'yayinda').slice(0, 12);
  const [selected, setSelected] = useState<number[]>(() => liveCandidates.slice(0, 4).map((x) => x.id));
  const [title, setTitle] = useState('Hangi aracı seçmeliyim?');
  const [days, setDays] = useState<number | null>(7);
  const [created, setCreated] = useState<{ url: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const polls = useLoad<PollSummary[]>(() => api.myPolls());

  const fullUrl = (path: string) => (typeof window !== 'undefined' ? `${window.location.origin}${path}` : path);

  const shareLink = async (path: string) => {
    const u = fullUrl(path);
    try {
      if (navigator.share) await navigator.share({ title, url: u });
      else { await navigator.clipboard.writeText(u); s.toast('Oylama bağlantısı kopyalandı.'); }
    } catch { /* vazgeçti */ }
  };

  return (
    <Sheet wide title="Aileme ve Arkadaşlarıma Sor (Özel Oylama)" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <Note icon="shield">
          Özel bağlantı arama motorlarına kapalıdır ve tahmin edilemez. Favori notların veya iletişim bilgilerin asla paylaşılmaz. Arkadaşların üye olmadan oy verebilir.
        </Note>

        <section className="box stack-s">
          <h3>Yeni Oylama Oluştur (2–4 Yayındaki İlan)</h3>
          <Text label="Oylama başlığı" value={title} onChange={setTitle} maxLength={120} />
          <Num label="Geçerlilik süresi" unit="gün" value={days} onChange={setDays} placeholder="7" />
          <div className="stack-s">
            {liveCandidates.map((l) => (
              <Check
                key={l.id}
                checked={selected.includes(l.id)}
                onChange={(on) => {
                  if (on && selected.length >= 4) { s.toast('En fazla 4 ilan seçebilirsin.'); return; }
                  setSelected((cur) => (on ? [...cur, l.id] : cur.filter((x) => x !== l.id)));
                }}
              >
                {l.title} ({formatPrice(l.price)})
              </Check>
            ))}
          </div>
          <button
            type="button"
            className="btn main s"
            style={{ justifySelf: 'start' }}
            disabled={busy || selected.length < 2}
            onClick={async () => {
              setBusy(true);
              await s.run(async () => {
                const r = await api.createPoll({ title: title.trim() || 'Hangi aracı seçmeliyim?', listingIds: selected, daysValid: Math.max(1, Math.min(30, days ?? 7)) });
                setCreated({ url: r.url, expiresAt: r.expiresAt });
                await polls.reload(true);
              }, 'Özel oylama bağlantısı oluşturuldu.');
              setBusy(false);
            }}
          >
            <Icon n="share" /> {busy ? 'Oluşturuluyor…' : 'Özel Oylama Bağlantısı Oluştur'}
          </button>

          {created ? (
            <Note kind="ok" icon="check">
              Bağlantı hazır: <Link className="link" href={created.url} target="_blank">{fullUrl(created.url)}</Link>
              <div className="row" style={{ marginTop: 8, gap: 8 }}>
                <button type="button" className="btn s main" onClick={() => void shareLink(created.url)}>Paylaş / Kopyala</button>
              </div>
            </Note>
          ) : null}
        </section>

        <section className="stack-s">
          <h3>Oluşturduğun Oylamalar</h3>
          <Loading state={polls}>
            {polls.data?.length ? (
              polls.data.map((p) => (
                <div key={p.id} className="box stack-s" style={{ padding: 12 }}>
                  <div className="row between" style={{ gap: 8 }}>
                    <b>{p.title}</b>
                    <span className={`tag ${p.closedAt ? 'warn' : 'ok'}`}>{p.closedAt ? 'Kapalı' : `${p.voteCount} oy`}</span>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    {!p.closedAt ? <button type="button" className="btn s line" onClick={() => void shareLink(p.url)}>Bağlantıyı Paylaş</button> : null}
                    {!p.closedAt ? <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.managePoll(p.id, 'kapat'); await polls.reload(true); }, 'Oylama kapatıldı; eski bağlantı artık açılmaz.')}>Kapat</button> : null}
                    <button type="button" className="btn s sea" onClick={() => void s.run(async () => { await api.managePoll(p.id, 'yenile', 7); await polls.reload(true); }, 'Yeni bağlantı üretildi, eski adres geçersiz oldu.')}>Bağlantıyı Yenile</button>
                  </div>
                </div>
              ))
            ) : (
              <p className="small soft">Henüz oylama oluşturmadın.</p>
            )}
          </Loading>
        </section>
      </div>
    </Sheet>
  );
}

/** 16: Herkese açık (üyeliksiz) /oylama/[token] sayfası görünümü */
export function PublicPollPageView({ token }: { token: string }) {
  const s = useStore();
  const f = useLoad<PublicPollView>(() => api.publicPoll(token), [token]);
  const [choice, setChoice] = useState<number | null>(null);
  const [voterName, setVoterName] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const d = f.data;
  return (
    <div className="wrap sec mid stack" style={{ gap: 22 }}>
      <Loading state={f}>
        {d ? (
          <>
            <header className="stack-s">
              <span className="eyebrow">Aile &amp; Arkadaş Oylaması</span>
              <h1>{d.title}</h1>
              <p className="small soft">Toplam <b>{nf.format(d.tallies.total)}</b> oy · Geçerlilik: {new Date(d.expiresAt).toLocaleDateString('tr-TR')}</p>
            </header>

            <div className="gallery">
              {d.items.map((item) => {
                const count = d.tallies.counts[item.id] ?? 0;
                const pct = d.tallies.percents[item.id] ?? 0;
                const live = item.status === 'yayinda';
                return (
                  <article key={item.id} className="box stack-s" style={{ padding: 14, borderColor: choice === item.id ? 'var(--cone)' : undefined }}>
                    {item.thumb ? <img src={item.thumb} alt="" style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', borderRadius: 10 }} /> : null}
                    <div className="row between" style={{ gap: 6 }}>
                      <Link href={`/ilan/${item.id}`} className="b link">{item.title}</Link>
                      {!live ? <span className="tag warn">{STATUS_LABEL[item.status as keyof typeof STATUS_LABEL] ?? item.status}</span> : null}
                    </div>
                    <p className="price">{item.price ? formatPrice(item.price) : '-'}</p>
                    <p className="small soft num">{[item.year || '', item.usage !== null ? `${nf.format(item.usage)} km` : '', item.city ? `${item.district}, ${provinceName(item.city)}` : ''].filter(Boolean).join(' · ')}</p>
                    <div className="poll-bar" aria-label={`Oy oranı yüzde ${pct}`}>
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <p className="small b num">{count} oy (%{pct})</p>
                    {!d.hasVoted ? (
                      <button type="button" className={`btn s ${choice === item.id ? 'main' : 'line'}`} onClick={() => setChoice(item.id)}>
                        {choice === item.id ? 'Seçildi ✓' : 'Bunu Seç'}
                      </button>
                    ) : null}
                  </article>
                );
              })}
            </div>

            {d.hasVoted ? (
              <Note kind="ok" icon="check">Oyun kaydedildi! Teşekkürler.</Note>
            ) : (
              <section className="box stack-s">
                <h2>Oyunu Gönder (Üyelik Gerekmez)</h2>
                <div className="two">
                  <Text label="Adın veya takma adın (isteğe bağlı)" value={voterName} onChange={setVoterName} maxLength={40} placeholder="Örn: Ahmet" />
                  <Text label="Kısa yorumun (isteğe bağlı)" value={comment} onChange={setComment} maxLength={240} placeholder="Örn: Kilometresi daha düşük ve temiz duruyor." />
                </div>
                <button
                  type="button"
                  className="btn main"
                  style={{ justifySelf: 'start' }}
                  disabled={busy || choice === null}
                  onClick={async () => {
                    if (choice === null) return;
                    setBusy(true);
                    await s.run(async () => {
                      const r = await api.votePoll(token, { listingId: choice, voterName, comment });
                      s.toast(r.alreadyVoted ? 'Bu cihazdan zaten oy kullanılmış.' : 'Oyun kaydedildi!');
                      await f.reload(true);
                    });
                    setBusy(false);
                  }}
                >
                  <Icon n="check" /> {busy ? 'Gönderiliyor…' : 'Oyumu Kaydet'}
                </button>
              </section>
            )}

            {d.comments.length ? (
              <section className="stack-s">
                <h2>Arkadaş Yorumları</h2>
                {d.comments.map((c, idx) => (
                  <div key={idx} className="box" style={{ padding: 12 }}>
                    <p className="small b">{c.voterName} · <Ago at={c.at} /></p>
                    <p className="small">{c.comment}</p>
                  </div>
                ))}
              </section>
            ) : null}

            <p className="small soft">{d.note}</p>
          </>
        ) : null}
      </Loading>
    </div>
  );
}

// ——— 20: Yapay Zekâ Satış Asistanı Ayar Sheet + Sohbet Çubuğu
export function SellerAssistantSheet({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const s = useStore();
  const f = useLoad<SellerAssistantConfig>(() => api.getSellerAssistant(listing.id), [listing.id]);
  const [init, setInit] = useState(false);
  const [mode, setMode] = useState<'kapali' | 'taslak' | 'otomatik'>('kapali');
  const [bargainNote, setBargainNote] = useState('');
  const [tradeNote, setTradeNote] = useState('');
  const [visitHours, setVisitHours] = useState('');
  const [maintenanceNote, setMaintenanceNote] = useState('');
  const [extraFaq, setExtraFaq] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!f.data || init) return;
    setMode(f.data.mode);
    setBargainNote(f.data.bargainNote);
    setTradeNote(f.data.tradeNote);
    setVisitHours(f.data.visitHours);
    setMaintenanceNote(f.data.maintenanceNote);
    setExtraFaq(f.data.extraFaq);
    setInit(true);
  }, [f.data, init]);

  return (
    <Sheet wide title={`Yapay Zekâ Satış Asistanı — #${listing.id}`} onClose={onClose}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 16 }}>
            <Note icon="shield">
              Asistan varsayılan olarak <b>kapalıdır</b>. Yalnızca yayındaki ilan bilgilerini ve aşağıya onayladığın notları kullanır; gizli pazarlık tutarlarını, özel belgeleri veya diğer sohbetleri asla görmez. Kapora, IBAN, indirim onayı veya hasarsızlık garantisi üretmez; sen sohbete katıldığında otomatik durur.
            </Note>
            <Pick
              label="Çalışma modu"
              value={mode}
              empty={null}
              options={[
                ['kapali', 'Kapalı (varsayılan)'],
                ['taslak', 'Yanıt taslağı hazırla (ben onaylayınca gönder)'],
                ['otomatik', 'Otomatik yanıtla (alıcı AI olduğunu görür, satıcıya bağlanabilir)'],
              ]}
              onChange={(v) => setMode(v as 'kapali' | 'taslak' | 'otomatik')}
            />
            <div className="two">
              <Text label="Pazarlık durumu (izinli bilgi)" value={bargainNote} onChange={setBargainNote} maxLength={300} placeholder="Örn: Araç başında makul pazarlık payı vardır." />
              <Text label="Takas durumu" value={tradeNote} onChange={setTradeNote} maxLength={300} placeholder="Örn: Yalnız 2020 üstü otomatik SUV ile takas olur." />
              <Text label="Görüşme / gösterim saatleri" value={visitHours} onChange={setVisitHours} maxLength={200} placeholder="Örn: Hafta içi 18:00 sonrası, hafta sonu gün boyu." />
              <Text label="Bakım / servis notu" value={maintenanceNote} onChange={setMaintenanceNote} maxLength={500} placeholder="Örn: 80 bin bakımı yetkili serviste yapıldı." />
            </div>
            <Area label="Sık sorulan diğer konular için onaylı notların" value={extraFaq} onChange={setExtraFaq} maxLength={600} placeholder="Örn: Kış lastikleri yanında verilecektir, yedek anahtar mevcut." />
            <button
              type="button"
              className="btn main s"
              style={{ justifySelf: 'start' }}
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                await s.run(async () => {
                  await api.saveSellerAssistant(listing.id, { mode, bargainNote, tradeNote, visitHours, maintenanceNote, extraFaq });
                }, 'Satış asistanı ayarların kaydedildi.');
                setSaving(false);
              }}
            >
              {saving ? 'Kaydediliyor…' : 'Ayarları Kaydet'}
            </button>
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}

export function ThreadAssistantBar({
  threadId,
  role,
  onSent,
}: {
  threadId: string;
  role: 'alici' | 'satici';
  onSent: () => void;
}) {
  const s = useStore();
  const f = useLoad<ThreadAssistantState>(() => api.threadAssistant(threadId), [threadId]);
  const [editBody, setEditBody] = useState<Record<number, string>>({});
  const d = f.data;
  if (!d || d.mode === 'kapali') return null;

  if (role === 'alici') {
    return (
      <div className="row between" style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--panel)', gap: 8 }}>
        <span className="small">
          <Icon n="spark" /> {d.paused ? 'Satıcı doğrudan bu görüşmede.' : 'Bu ilanda satıcının Yapay Zekâ Satış Asistanı aktif.'}
        </span>
        {!d.paused ? (
          <button
            type="button"
            className="btn s line"
            onClick={() => void s.run(async () => { await api.handoffAssistant(threadId); await f.reload(true); }, 'Satıcıya doğrudan bağlanma isteğin iletildi; otomatik yanıt durduruldu.')}
          >
            Satıcıya Bağlan
          </button>
        ) : null}
      </div>
    );
  }

  if (!d.drafts.length) return null;
  return (
    <div className="stack-s" style={{ padding: 12, borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}>
      <p className="small b"><Icon n="spark" /> Yapay Zekâ Yanıt Taslağı (Onaylarsan gönderilir)</p>
      {d.drafts.map((dr) => {
        const val = editBody[dr.id] ?? dr.body;
        return (
          <div key={dr.id} className="stack-s">
            <textarea className="in" rows={2} value={val} onChange={(e) => setEditBody((cur) => ({ ...cur, [dr.id]: e.target.value }))} />
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn s main" onClick={() => void s.run(async () => { await api.sendAssistantDraft(threadId, dr.id, val); await f.reload(true); onSent(); }, 'Yanıt gönderildi.')}>Onayla ve Gönder</button>
              <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.dismissAssistantDraft(threadId, dr.id); await f.reload(true); })}>Reddet</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
