'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type {
  AiQuotaStatus,
  AssistantCard,
  ChatPublishDraft,
  CreatedWatchInfo,
  DraftInput,
  WatchDraft,
} from '@/client/types';
import { attrsFor, panelSummary } from '@/domain/attributes';
import { provinceName } from '@/domain/geo';
import { fold, formatPrice, nf } from '@/domain/text';
import type { Photo } from '@/domain/types';
import { shrink } from './sell';
import { AiEmblem, Icon, Note, Shot } from './ui';
import { VoiceMicButton } from './voice';
import { PhotoSearchModal } from './photo-search';
import { BudgetStretchBox } from './budget-stretch';
import { SocialSharePanel } from './social-share';

type PushGrantState = 'idle' | 'granted' | 'denied' | 'unsupported';
type AiMode = 'search' | 'publish';

type ChatTurn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards?: AssistantCard[];
  totalMatched?: number;
  searchHref?: string;
  requestHref?: string;
  prompts?: string[];
  model?: string;
  watchDraft?: WatchDraft | null;
  createdWatch?: CreatedWatchInfo | null;
  pushState?: PushGrantState;
};

type PublishTurn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  thumbs?: string[];
  publishedUrl?: string;
};

const YES_INTENT_RE =
  /^(evet|olur|tamam|tabii|tabi|isterim|olsun|lütfen|lutfen|ac|aç|bildirim|bildirim bırak|bildirim birak|bildirim aç|bildirim ac|haber ver)\b/i;

const WELCOME_PROMPTS = [
  '1,2 milyona kadar beyaz otomatik araba var mı?',
  '2019 üstü dizel SUV veya Duster bul',
  '100 bin km altı boyasız sedan araçlar',
  'Aradığım araç yoksa düşünce bana bildirim gönder',
];

const EMPTY_PUBLISH_DRAFT: ChatPublishDraft = {
  category: 'otomobil',
  brand: '',
  series: '',
  brandName: '',
  seriesName: '',
  year: null,
  usage: null,
  price: null,
  city: 0,
  district: '',
  title: '',
  description: '',
  attrs: {},
  panels: {},
  isUrgent: false,
  photoCount: 0,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

export async function subscribeBrowserPush(
  requestId?: number | null,
  preRequestedPerm?: NotificationPermission | 'unsupported',
): Promise<'granted' | 'unsupported' | 'denied'> {
  const perm = preRequestedPerm ?? (await requestBrowserNotificationPermission());
  if (perm === 'unsupported') return 'unsupported';
  if (perm !== 'granted') return 'denied';
  try {
    const info = await api.vapidInfo();
    if (!info.enabled || !info.publicKey) return 'unsupported';

    await navigator.serviceWorker.register('/sw.js');
    const reg = await navigator.serviceWorker.ready;
    const applicationServerKey = urlBase64ToUint8Array(info.publicKey);
    const existing = await reg.pushManager.getSubscription();
    const sub = existing ?? (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return 'unsupported';
    await api.subscribePush({
      requestId: requestId ?? null,
      subscription: {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      },
    });
    return 'granted';
  } catch {
    return 'unsupported';
  }
}

function WatchCard({
  draft,
  initialCreated,
  initialPushState = 'idle',
  defaultExpanded,
  onCreated,
}: {
  draft?: WatchDraft | null;
  initialCreated?: CreatedWatchInfo | null;
  initialPushState?: PushGrantState;
  defaultExpanded: boolean;
  onCreated?: (c: CreatedWatchInfo, st: PushGrantState) => void;
}) {
  const s = useStore();
  const [expanded, setExpanded] = useState(defaultExpanded || Boolean(initialCreated));
  const [localCreated, setLocalCreated] = useState<CreatedWatchInfo | null>(null);
  const [localPushState, setLocalPushState] = useState<PushGrantState>('idle');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const created = localCreated ?? initialCreated ?? null;
  const pushStatus = localPushState !== 'idle' ? localPushState : initialPushState;

  if (created) {
    return (
      <div className="ai-watch-box done">
        <div className="ai-watch-head">
          <span className="ai-watch-ic ok"><Icon n="check" /></span>
          <div>
            <strong>Notun #{created.id} numarasıyla kaydedildi</strong>
            <small>{created.summary}</small>
          </div>
        </div>
        <p className="ai-watch-copy">
          Bu kriterde bir araç ilana düştüğü an uygulamadan ve cihazından <b>“İstediğiniz araç şu an ilanlarda”</b> bildirimi alacaksın.
        </p>
        {pushStatus === 'granted' ? (
          <span className="ai-watch-pill ok"><Icon n="bell" /> Uygulama &amp; telefon anlık bildirimi aktif</span>
        ) : pushStatus === 'idle' ? (
          <button
            type="button"
            className="btn s main"
            onClick={async () => {
              const st = await subscribeBrowserPush(created.id);
              setLocalPushState(st);
            }}
          >
            <Icon n="bell" /> Bu Cihazda Anlık Bildirimi Aç
          </button>
        ) : pushStatus === 'denied' ? (
          <small className="soft">Tarayıcı bildirim izni kapalı; site içi zil bildirimlerin yine çalışır.</small>
        ) : (
          <span className="ai-watch-pill ok"><Icon n="bell" /> Site içi zil bildirimi aktif</span>
        )}
      </div>
    );
  }

  if (!draft) return null;

  if (!expanded) {
    return (
      <button type="button" className="ai-watch-toggle" onClick={() => setExpanded(true)}>
        <Icon n="bell" />
        <span>Bu kriterde yeni araç düşünce uygulamadan bildir</span>
      </button>
    );
  }

  const saveWatch = async () => {
    if (saving) return;
    setErr('');
    setSaving(true);
    try {
      const perm = await requestBrowserNotificationPermission();
      const res = await api.createAiWatch({
        ...draft,
        notes: notes.trim(),
        contactPhone: s.user?.phone ?? '',
        notifyApp: true,
        notifyPush: true,
        notifyWhatsapp: false,
      });
      setLocalCreated(res);
      const st = await subscribeBrowserPush(res.id, perm);
      setLocalPushState(st);
      onCreated?.(res, st);
    } catch (e) {
      setErr((e as Error).message || 'Not kaydedilemedi, lütfen tekrar dene.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ai-watch-box">
      <div className="ai-watch-head">
        <span className="ai-watch-ic"><Icon n="bell" /></span>
        <div>
          <strong>
            {defaultExpanded
              ? 'Aradığın araç henüz ilanlarda yok mu? Düşünce haber verelim'
              : 'Yeni araç düşünce uygulamadan bildir'}
          </strong>
          <small>Onay verdiğinde bildirim izni istenir; araç ilana girdiği an anlık bildirim gelir.</small>
        </div>
      </div>

      <div className="ai-watch-summary">{draft.summary}</div>

      <input
        className="ai-watch-in"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="İstersen ek not yaz (örn: boyasız, sunroof, tek elden olsun)..."
        maxLength={400}
      />

      {err ? <p className="ai-watch-err" role="alert">{err}</p> : null}

      <button
        type="button"
        className="btn s main"
        disabled={saving}
        onClick={() => void saveWatch()}
      >
        <Icon n="bell" />
        {saving ? 'Kaydediliyor…' : 'Evet, Sisteme Girince Bana Bildirim Bırak'}
      </button>
    </div>
  );
}

/** Kullanıcının profilinde sohbet üzerinden fotoğraf + ekspertiz + yazıyla otomatik ilan hazırlayıp yayınlayan sekme */
function ChatPublishPane({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [draftId, setDraftId] = useState<number | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [draft, setDraft] = useState<ChatPublishDraft>(EMPTY_PUBLISH_DRAFT);
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedId, setPublishedId] = useState<number | null>(null);
  const seq = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const pubQueueRef = useRef<string[]>([]);
  const pubRunningRef = useRef(false);
  const [turns, setTurns] = useState<PublishTurn[]>([
    {
      id: 'pub-welcome',
      role: 'assistant',
      text: s.user
        ? `Merhaba ${s.user.firstName}! Aracının fotoğraflarını, varsa ekspertiz kâğıdını aşağıdan at; fiyat, km ve şehir gibi bilgileri yaz ya da mikrofona konuş. Her şeyi senin yerine doldurup profilinde yayınlayayım.`
        : 'Profilinde senin adına ilan paylaşabilmem için önce giriş yapmalısın.',
    },
  ]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [turns, busy, publishing, ready]);

  if (!s.user) {
    return (
      <div className="ai-body">
        <div className="ai-pub-login stack" style={{ gap: 12 }}>
          <span className="ai-badge-ic"><Icon n="user" /></span>
          <strong>Senin Adına İlan Paylaşmam İçin Giriş Yap</strong>
          <p className="small soft">
            Giriş yaptığında profilini tanırım; aracının fotoğraflarını, boya/ekspertiz kâğıdını ve bilgilerini sohbete atarsın, ilanı doğrudan senin hesabında hazırlayıp yayınlarım.
          </p>
          <Link href="/giris?sonra=/" className="btn main block" onClick={onClose}>
            Giriş Yap / Google ile Devam Et
          </Link>
        </div>
      </div>
    );
  }

  const ensureDraftId = async (): Promise<number> => {
    if (draftId) return draftId;
    const r = await api.quickDraft({ title: draft.title, description: draft.description });
    setDraftId(r.id);
    return r.id;
  };

  const publishNow = async (targetDraft: ChatPublishDraft) => {
    if (publishing) return;
    setPublishing(true);
    try {
      const did = await ensureDraftId();
      const payload: DraftInput = {
        category: targetDraft.category || 'otomobil',
        brand: targetDraft.brand,
        series: targetDraft.series,
        model: null,
        title: targetDraft.title.trim(),
        description: targetDraft.description.trim(),
        price: targetDraft.price ?? 0,
        year: targetDraft.year!,
        usage: targetDraft.usage,
        city: targetDraft.city,
        district: targetDraft.district,
        attrs: targetDraft.attrs,
        panels: targetDraft.panels,
        isUrgent: targetDraft.isUrgent,
      };
      await api.saveListing(did, payload, null);
      const sub = (await api.submitListing(did)) as { status?: 'yayinda' | 'incelemede'; id?: number };
      const finalId = sub.id ?? did;
      setPublishedId(finalId);
      setTurns((cur) => [
        ...cur,
        {
          id: `pub-done-${seq.current++}`,
          role: 'assistant',
          text:
            sub.status === 'yayinda'
              ? `İlanın #${finalId} numarasıyla senin profilinde (${s.user!.firstName}) yayına alındı.`
              : `İlanın #${finalId} numarasıyla profilinde oluşturuldu ve onay kuyruğuna alındı.`,
          publishedUrl: sub.status === 'yayinda' ? `/ilan/${finalId}` : '/hesabim',
        },
      ]);
    } catch (e) {
      setTurns((cur) => [
        ...cur,
        {
          id: `pub-err-${seq.current++}`,
          role: 'assistant',
          text: `Yayınlamadan önce küçük bir eksik var: ${(e as Error).message}`,
        },
      ]);
    } finally {
      setPublishing(false);
    }
  };

  const uploadVehiclePhotos = async (files: File[]) => {
    if (!files.length || busy) return;
    setBusy(true);
    try {
      const did = await ensureDraftId();
      const uploaded: Photo[] = [];
      for (const f of files.slice(0, 8)) {
        const blob = await shrink(f);
        const p = await api.uploadPhoto(did, blob);
        uploaded.push(p);
      }
      const nextPhotos = [...photos, ...uploaded];
      setPhotos(nextPhotos);
      setTurns((cur) => [
        ...cur,
        {
          id: `pub-u-ph-${seq.current++}`,
          role: 'user',
          text: `${uploaded.length} araç fotoğrafı eklendi.`,
          thumbs: uploaded.map((x) => x.thumb),
        },
      ]);

      let nextDraft: ChatPublishDraft = { ...draft, photoCount: nextPhotos.length };
      try {
        const rec = await api.recognize(did);
        const hit = rec.results.find((r) => r.vehicles?.length)?.vehicles?.[0];
        if (hit) {
          const catSlug = hit.category || nextDraft.category || 'otomobil';
          const nextAttrs = { ...nextDraft.attrs };
          for (const [val, key] of [[hit.body, 'kasa'], [hit.color, 'renk']] as const) {
            if (!val) continue;
            const opt = attrsFor(catSlug).find((a) => a.key === key)?.options?.find(([slug, lbl]) => slug === fold(val) || fold(lbl) === fold(val));
            if (opt) nextAttrs[key] = opt[0];
          }
          nextDraft = {
            ...nextDraft,
            category: catSlug,
            brand: hit.brandSlug || nextDraft.brand,
            series: hit.seriesSlug || nextDraft.series,
            brandName: hit.brandName || nextDraft.brandName,
            seriesName: hit.seriesName || nextDraft.seriesName,
            year: nextDraft.year ?? hit.estimatedYear ?? null,
            title: nextDraft.title || hit.suggestedTitle || '',
            description: nextDraft.description || hit.suggestedDescription || '',
            attrs: nextAttrs,
          };
        }
      } catch { /* tanıma opsiyonel */ }

      const sync = await api.chatPublish({ message: '', draft: nextDraft });
      setDraft(sync.draft);
      setReady(sync.readyToPublish);
      setMissing(sync.missing);
      setTurns((cur) => [...cur, { id: `pub-a-${seq.current++}`, role: 'assistant', text: sync.reply }]);
    } catch (e) {
      s.toast((e as Error).message || 'Fotoğraf yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const uploadExpertise = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const blob = await shrink(file);
      const res = await api.analyzeExpertise(blob);
      setTurns((cur) => [...cur, { id: `pub-u-ex-${seq.current++}`, role: 'user', text: 'Ekspertiz raporu fotoğrafı gönderildi.' }]);
      if (res.status !== 'tamam' || !res.filledCount) {
        setTurns((cur) => [...cur, { id: `pub-a-ex-${seq.current++}`, role: 'assistant', text: res.message || 'Ekspertiz raporu okunamadı; daha net bir fotoğraf atabilir veya boya durumunu yazabilirsin.' }]);
        return;
      }
      const nextDraft: ChatPublishDraft = {
        ...draft,
        panels: { ...draft.panels, ...res.panels },
      };
      const sync = await api.chatPublish({ message: '', draft: nextDraft });
      setDraft(sync.draft);
      setReady(sync.readyToPublish);
      setMissing(sync.missing);
      setTurns((cur) => [
        ...cur,
        {
          id: `pub-a-ex-${seq.current++}`,
          role: 'assistant',
          text: `Ekspertiz kâğıdından ${res.filledCount} parçayı otomatik işledim (${res.summary}). ${sync.reply}`,
        },
      ]);
    } catch (e) {
      s.toast((e as Error).message || 'Ekspertiz okunamadı.');
    } finally {
      setBusy(false);
    }
  };

  const drainPubQueue = async () => {
    if (pubRunningRef.current) return;
    pubRunningRef.current = true;
    setBusy(true);
    try {
      while (pubQueueRef.current.length > 0) {
        const q = pubQueueRef.current.shift()!;
        if (readyRef.current && /\b(yayınla|yayinla|paylaş|paylas|onayla|evet)\b/i.test(q) && q.length <= 36) {
          await publishNow(draftRef.current);
          continue;
        }
        try {
          const res = await api.chatPublish({ message: q, draft: { ...draftRef.current, photoCount: photosRef.current.length } });
          draftRef.current = res.draft;
          readyRef.current = res.readyToPublish;
          setDraft(res.draft);
          setReady(res.readyToPublish);
          setMissing(res.missing);
          setTurns((cur) => [...cur, { id: `pub-a-${seq.current++}`, role: 'assistant', text: res.reply }]);
          if (res.wantsPublish && res.readyToPublish) {
            await publishNow(res.draft);
          }
        } catch (e) {
          setTurns((cur) => [...cur, { id: `pub-err-${seq.current++}`, role: 'assistant', text: (e as Error).message || 'Şu an yanıt alınamadı.' }]);
        }
      }
    } finally {
      pubRunningRef.current = false;
      setBusy(false);
    }
  };

  const sendMessage = async (raw: string) => {
    const q = raw.trim();
    if (q.length < 2 || publishing) return;
    setInput('');
    setTurns((cur) => [...cur, { id: `pub-u-${seq.current++}`, role: 'user', text: q }]);
    pubQueueRef.current.push(q);
    void drainPubQueue();
  };

  return (
    <>
      <div className="ai-body" ref={listRef}>
        <div className="ai-pub-owner">
          <Icon n="user" />
          <span>Profilin: <b>{s.user.firstName} {s.user.lastName}</b> · Senin adına paylaşım</span>
        </div>

        <div className="ai-pub-tools">
          <label className="btn s line" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            <input
              type="file"
              className="sr"
              accept="image/*"
              multiple
              disabled={busy || publishing}
              onChange={(e) => {
                const fs = [...(e.target.files ?? [])];
                e.target.value = '';
                void uploadVehiclePhotos(fs);
              }}
            />
            <Icon n="camera" /> Fotoğraf At ({photos.length})
          </label>
          <label className="btn s line" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            <input
              type="file"
              className="sr"
              accept="image/*"
              disabled={busy || publishing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void uploadExpertise(f);
              }}
            />
            <Icon n="spark" /> Ekspertiz At
          </label>
          <button
            type="button"
            className={`btn s ${draft.isUrgent ? 'main' : 'line'}`}
            onClick={() => setDraft((d) => ({ ...d, isUrgent: !d.isUrgent }))}
          >
            <Icon n="bolt" /> Acil {draft.isUrgent ? 'Açık' : ''}
          </button>
        </div>

        {turns.map((t) => (
          <div key={t.id} className={`ai-turn ${t.role}`}>
            <div className="ai-bubble">{t.text}</div>
            {t.thumbs?.length ? (
              <div className="ai-pub-thumbs">
                {t.thumbs.map((src, i) => <img key={i} src={src} alt="" width={64} height={48} />)}
              </div>
            ) : null}
            {t.publishedUrl ? (
              <Link href={t.publishedUrl} className="btn s main" onClick={onClose}>
                İlanını Aç <Icon n="right" />
              </Link>
            ) : null}
          </div>
        ))}

        {ready && !publishedId ? (
          <div className="ai-pub-preview stack-s">
            <div className="row between">
              <strong style={{ fontSize: 13.5 }}>Yayınlamaya Hazır Önizleme</strong>
              {draft.isUrgent ? <span className="tag urgent"><Icon n="bolt" />ACİL</span> : null}
            </div>
            <div className="ai-card" style={{ cursor: 'default' }}>
              <div className="ai-card-media">
                {photos[0] ? <img src={photos[0].thumb} alt="" width={160} height={120} /> : <Shot art="sedan" />}
              </div>
              <div className="ai-card-info">
                <b>{draft.title || `${draft.year} ${draft.brandName} ${draft.seriesName}`}</b>
                <span className="ai-card-price num">{draft.price ? formatPrice(draft.price) : '-'}</span>
                <small className="num">
                  {[
                    draft.year,
                    draft.usage !== null ? `${nf.format(draft.usage)} km` : null,
                    draft.city ? `${draft.district}, ${provinceName(draft.city)}` : null,
                    panelSummary(draft.panels),
                  ].filter(Boolean).join(' · ')}
                </small>
              </div>
            </div>
            <p className="small soft" style={{ margin: 0 }}>{draft.description.slice(0, 180)}{draft.description.length > 180 ? '…' : ''}</p>
            <button
              type="button"
              className="btn main s block"
              disabled={publishing}
              onClick={() => void publishNow(draft)}
            >
              <Icon n="check" />
              {publishing ? 'Profilinde yayınlanıyor…' : 'Profilimde yayınla'}
            </button>
          </div>
        ) : publishedId ? (
          <SocialSharePanel
            compact
            title="İlanını sosyal ağlarda paylaş"
            item={{
              id: publishedId,
              title: draft.title || `${draft.year ?? ''} ${draft.brandName} ${draft.seriesName}`.trim(),
              year: draft.year,
              price: draft.price,
              usage: draft.usage,
              city: draft.city,
              district: draft.district,
              thumb: photos[0]?.url ?? photos[0]?.thumb ?? null,
              isUrgent: draft.isUrgent,
            }}
          />
        ) : missing.length > 0 && !publishedId ? (
          <Note icon="info">Eksikler: {missing.join(', ')}</Note>
        ) : null}

        {busy ? (
          <div className="ai-turn assistant">
            <div className="ai-bubble loading-pulse">Fotoğrafları ve bilgilerini ilana işliyorum…</div>
          </div>
        ) : null}
      </div>

      <form
        className="ai-foot"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
      >
        <VoiceMicButton
          compact
          label="Mikrofonla araç bilgilerini anlat"
          onText={(txt) => setInput(txt)}
          onFinal={(txt) => void sendMessage(txt)}
        />
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Örn: 65 bin km, Diyarbakır Yenişehir, 940 bin TL, acil…"
          aria-label="Satılacak araç bilgilerini yaz"
          maxLength={1000}
          disabled={publishing}
        />
        <button className="btn main s" disabled={publishing || input.trim().length < 2}>
          <Icon n="send" />
          İşle
        </button>
      </form>
    </>
  );
}

export function openAiCarFinder(initialPrompt?: string, mode: AiMode = 'search') {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-ai-finder', { detail: { prompt: initialPrompt ?? '', mode } }));
  }
}

export function AiCarFinder() {
  const s = useStore();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [photoSearchOpen, setPhotoSearchOpen] = useState(false);
  const [mode, setMode] = useState<AiMode>('search');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [quota, setQuota] = useState<AiQuotaStatus | null>(null);
  const seq = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'NeyeBinsem.com araç ve ilan danışmanına hoş geldin. Sitedeki kara ve deniz taşıtları, emsal arama ve bildirim alarmı konularında yardımcı olurum. Günde 5 ücretsiz soru hakkın bulunur.',
      prompts: WELCOME_PROMPTS,
    },
  ]);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const askQueueRef = useRef<{ uid: string; q: string }[]>([]);
  const askRunningRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    api.aiQuota().then(setQuota, () => {});
  }, [open]);

  const confirmWatchOnYes = async (userReply: string, targetTurnId: string, draft: WatchDraft) => {
    setInput('');
    const perm = await requestBrowserNotificationPermission();
    const uid = `u-${seq.current++}`;
    setTurns((cur) => [...cur, { id: uid, role: 'user', text: userReply }]);
    setBusy(true);
    try {
      const created = await api.createAiWatch({
        ...draft,
        notes: userReply,
        notifyApp: true,
        notifyPush: true,
        notifyWhatsapp: false,
      });
      const st = await subscribeBrowserPush(created.id, perm);
      setTurns((cur) => [
        ...cur.map((x) =>
          x.id === targetTurnId ? { ...x, createdWatch: created, watchDraft: null, pushState: st } : x,
        ),
        {
          id: `a-${seq.current++}`,
          role: 'assistant',
          text:
            st === 'granted'
              ? `"${created.summary}" kriterini kaydettim ve bildirim iznini açtım. Uygun araç sisteme girdiği anda anlık bildirim göndereceğim.`
              : `"${created.summary}" kriterini kaydettim. Uygun araç sisteme girdiği anda bildirim bırakacağım.`,
          createdWatch: created,
          pushState: st,
        },
      ]);
    } catch (e) {
      setTurns((cur) => [
        ...cur,
        {
          id: `e-${seq.current++}`,
          role: 'assistant',
          text: (e as Error).message || 'Bildirim kaydı şu an oluşturulamadı, lütfen tekrar dene.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const drainAskQueue = async () => {
    if (askRunningRef.current) return;
    askRunningRef.current = true;
    setBusy(true);
    try {
      while (askQueueRef.current.length > 0) {
        const item = askQueueRef.current.shift()!;
        const idx = turnsRef.current.findIndex((t) => t.id === item.uid);
        const prior = idx >= 0 ? turnsRef.current.slice(0, idx) : turnsRef.current;
        const history = prior
          .filter((t) => t.id !== 'welcome')
          .slice(-6)
          .map((t) => ({ role: t.role, text: t.text }));
        try {
          const res = await api.askAssistant(item.q, history);
          if (res.quota) setQuota(res.quota);
          const replyTurn: ChatTurn = {
            id: `a-${seq.current++}`,
            role: 'assistant',
            text: res.reply,
            cards: res.cards,
            totalMatched: res.totalMatched,
            searchHref: res.searchHref,
            requestHref: res.requestHref,
            prompts: res.prompts,
            model: res.model,
            watchDraft: res.watchDraft,
            createdWatch: res.createdWatch ?? null,
          };
          turnsRef.current = [...turnsRef.current, replyTurn];
          setTurns(turnsRef.current);
        } catch (e) {
          api.aiQuota().then(setQuota, () => {});
          const errTurn: ChatTurn = {
            id: `e-${seq.current++}`,
            role: 'assistant',
            text: (e as Error).message || 'Şu anda yanıt alınamadı, lütfen birkaç saniye sonra tekrar dene.',
          };
          turnsRef.current = [...turnsRef.current, errTurn];
          setTurns(turnsRef.current);
        }
      }
    } finally {
      askRunningRef.current = false;
      setBusy(false);
    }
  };

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (q.length < 2) return;

    const lastAssistant = [...turnsRef.current].reverse().find((t) => t.role === 'assistant' && t.id !== 'welcome');
    if (!askRunningRef.current && lastAssistant?.watchDraft && !lastAssistant.createdWatch && q.length <= 48 && YES_INTENT_RE.test(q)) {
      await confirmWatchOnYes(q, lastAssistant.id, lastAssistant.watchDraft);
      return;
    }

    setInput('');
    const uid = `u-${seq.current++}`;
    const userTurn: ChatTurn = { id: uid, role: 'user', text: q };
    turnsRef.current = [...turnsRef.current, userTurn];
    setTurns(turnsRef.current);
    askQueueRef.current.push({ uid, q });
    void drainAskQueue();
  };

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<string | { prompt?: string; mode?: AiMode }>).detail;
      const nextMode = typeof detail === 'object' && detail?.mode ? detail.mode : 'search';
      const prompt = typeof detail === 'string' ? detail : detail?.prompt ?? '';
      if (nextMode === 'publish' && !s.user) {
        s.toast('Araç veya taşıt paylaşmak için önce giriş yapmalısın.');
        router.push('/giris?sonra=/ilan-ver');
        return;
      }
      setMode(nextMode);
      setOpen(true);
      if (nextMode === 'search' && prompt && prompt.trim().length >= 2) {
        void ask(prompt);
      }
    };
    window.addEventListener('open-ai-finder', handler);
    return () => window.removeEventListener('open-ai-finder', handler);
  });

  const activeMode: AiMode = s.user ? mode : 'search';

  useEffect(() => {
    if (open && activeMode === 'search' && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [turns, busy, open, activeMode]);

  const exhausted = quota !== null && quota.remaining <= 0;

  return (
    <>
      <button
        type="button"
        className="ai-fab"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="NeyeBinsem AI — Yapay zekaya sor"
      >
        <AiEmblem open={open} size={38} />
        <span className="ai-fab-copy">
          <small>NeyeBinsem AI</small>
          <strong>{open ? 'Sohbeti kapat' : 'Yapay zekaya sor'}</strong>
        </span>
      </button>

      {open ? (
        <>
          <div className="ai-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="ai-panel" role="dialog" aria-label="NeyeBinsem.com Yapay Zekâ Asistanı">
            <header className="ai-head">
              <div className="ai-head-title">
                <AiEmblem size={38} />
                <div>
                  <strong>NeyeBinsem.com · Yapay zekaya sor</strong>
                  <small>
                    Yalnızca Araç &amp; İlan Asistanı
                    {quota ? ` · Günlük hak: ${quota.remaining}/${quota.limit}` : ' · Günlük 5 ücretsiz soru'}
                  </small>
                </div>
              </div>
              <button type="button" className="round" onClick={() => setOpen(false)} aria-label="Asistanı kapat">
                <Icon n="x" />
              </button>
            </header>

            {s.user ? (
              <div className="ai-tabs" role="tablist" aria-label="Yapay zekâ modu">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === 'search'}
                  className={activeMode === 'search' ? 'on' : ''}
                  onClick={() => setMode('search')}
                >
                  <Icon n="search" /> Araç Bul &amp; Alarm
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === 'publish'}
                  className={activeMode === 'publish' ? 'on' : ''}
                  onClick={() => setMode('publish')}
                >
                  <Icon n="camera" /> Benim Yerime İlan Paylaş
                </button>
              </div>
            ) : null}

            {activeMode === 'publish' ? (
              <ChatPublishPane onClose={() => setOpen(false)} />
            ) : (
              <>
                <div className="ai-body" ref={listRef}>
                  {quota ? (
                    <div className={`ai-quota-bar${exhausted ? ' zero' : ''}`}>
                      <Icon n="spark" />
                      <span>
                        {exhausted
                          ? `Bugünkü ücretsiz ${quota.limit} soru hakkın doldu (yarın otomatik yenilenir).`
                          : `Ücretsiz günlük yapay zekâ soru hakkın: ${quota.remaining} / ${quota.limit}`}
                      </span>
                    </div>
                  ) : null}

                  {turns.map((t) => (
                    <div key={t.id} className={`ai-turn ${t.role}`}>
                      <div className="ai-bubble">{t.text}</div>

                      {t.cards && t.cards.length > 0 ? (
                        <div className="ai-cards">
                          {t.cards.map((c) => (
                            <Link key={c.id} href={c.href} className="ai-card" onClick={() => setOpen(false)}>
                              <div className="ai-card-media">
                                {c.thumb ? (
                                  <img src={c.thumb} alt={c.title} width={160} height={120} loading="lazy" />
                                ) : (
                                  <Shot art="sedan" />
                                )}
                              </div>
                              <div className="ai-card-info">
                                <b>{c.title}</b>
                                <span className="ai-card-price num">{c.priceText}</span>
                                <small className="num">
                                  {[c.year, c.usageText, c.colorText, c.fuelGearText, c.cityText].filter(Boolean).join(' · ')}
                                </small>
                              </div>
                            </Link>
                          ))}
                        </div>
                      ) : null}

                      {t.role === 'assistant' && t.watchDraft?.budgetMax && t.searchHref ? (
                        <BudgetStretchBox searchHref={t.searchHref} currentMax={t.watchDraft.budgetMax} />
                      ) : null}

                      {t.role === 'assistant' && (t.createdWatch || t.watchDraft) ? (
                        <WatchCard
                          draft={t.watchDraft}
                          initialCreated={t.createdWatch}
                          initialPushState={t.pushState}
                          defaultExpanded={(t.totalMatched ?? 0) === 0}
                          onCreated={(c, st) => {
                            setTurns((cur) =>
                              cur.map((row) =>
                                row.id === t.id ? { ...row, createdWatch: c, watchDraft: null, pushState: st } : row,
                              ),
                            );
                          }}
                        />
                      ) : null}

                      {t.role === 'assistant' && (t.searchHref || t.requestHref) ? (
                        <div className="ai-actions">
                          {t.totalMatched && t.totalMatched > 0 && t.searchHref ? (
                            <Link href={t.searchHref} className="btn s main" onClick={() => setOpen(false)}>
                              Tüm eşleşenleri aç ({t.totalMatched}) <Icon n="right" />
                            </Link>
                          ) : null}
                          {t.requestHref && !t.watchDraft && !t.createdWatch ? (
                            <Link href={t.requestHref} className="btn s line" onClick={() => setOpen(false)}>
                              Detaylı araç talebi formu
                            </Link>
                          ) : null}
                        </div>
                      ) : null}

                      {t.prompts && t.prompts.length > 0 && t.id === turns[turns.length - 1]?.id && !exhausted ? (
                        <div className="ai-prompts">
                          {t.prompts.map((p) => (
                            <button key={p} type="button" onClick={() => void ask(p)}>
                              {p}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                  {busy ? (
                    <div className="ai-turn assistant">
                      <div className="ai-bubble loading-pulse">Sitedeki ilanları senin için tarıyorum…</div>
                    </div>
                  ) : null}
                </div>

                <form
                  className="ai-foot"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void ask(input);
                  }}
                >
                  <button
                    type="button"
                    className="round"
                    aria-label="Fotoğrafını çek, aynısını bul"
                    title="Fotoğrafla benzer araç ara"
                    onClick={() => setPhotoSearchOpen(true)}
                  >
                    <Icon n="camera" />
                  </button>
                  <VoiceMicButton
                    compact
                    label="Mikrofonla araç sor"
                    onText={(txt) => setInput(txt)}
                    onFinal={(txt) => void ask(txt)}
                  />
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      exhausted
                        ? `Günlük ${quota?.limit ?? 5} soru hakkın doldu (bildirim için Evet yazabilirsin)`
                        : 'Konuş veya yaz (örn: 950 bine beyaz Egea)…'
                    }
                    aria-label="Yapay zekâya araç sor"
                    maxLength={500}
                  />
                  <button className="btn main s" disabled={input.trim().length < 2}>
                    <Icon n="send" />
                    Bul
                  </button>
                </form>
              </>
            )}
          </aside>
        </>
      ) : null}
      {photoSearchOpen ? <PhotoSearchModal onClose={() => setPhotoSearchOpen(false)} /> : null}
    </>
  );
}
