'use client';
/**
 * 07 — Uzaktan Canlı Araç İnceleme:
 * - Mevcut görüşme içinde görüntülü randevu isteği, onay/ret/yeniden planlama/iptal ve kontrol listesi
 * - Yalnız doğrulanmış iki tarafın erişebildiği süreli WebRTC odası + sunucusuz HTTP sinyalleşme
 * - Satıcı arka/ön kamera seçer, alıcı isterse yalnız sesle katılır; varsayılan kayıt YOK
 * - Kapanınca tüm MediaStream izleri ve RTCPeerConnection kesin olarak kapatılır
 * - STUN/TURN yapılandırmasını dürüstçe bildirir; bağlantı koparsa yeniden dene / randevu değiştir / özel video iste sunar
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { LiveRoomItem, ThreadLiveRoomsResponse } from '@/client/types';
import { LIVE_CHECKLIST_OPTIONS, type IceServerConfig } from '@/domain/passport';
import { Check, Icon, Loading, Note, Sheet, Text, useLoad } from './ui';

function LiveCallSession({
  room,
  role,
  iceServers,
  turnConfigured,
  onEnd,
  onRequestPrivateVideo,
}: {
  room: LiveRoomItem;
  role: 'alici' | 'satici';
  iceServers: IceServerConfig[];
  turnConfigured: boolean;
  onEnd: () => void;
  onRequestPrivateVideo: () => void;
}) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);
  const afterIdRef = useRef(0);

  const [connState, setConnState] = useState<'hazir' | 'baglaniyor' | 'bagli' | 'koptu'>('hazir');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [audioOnly, setAudioOnly] = useState(role === 'alici');
  const [muted, setMuted] = useState(false);
  const [err, setErr] = useState('');

  const cleanup = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (pcRef.current) { try { pcRef.current.close(); } catch { /* sessiz */ } pcRef.current = null; }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const startCall = async (useFacing = facing, useAudioOnly = audioOnly) => {
    cleanup();
    setErr('');
    setConnState('baglaniyor');
    if (typeof RTCPeerConnection === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErr('Bu tarayıcı WebRTC görüntülü görüşmeyi desteklemiyor.');
      setConnState('koptu');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: useAudioOnly ? false : { facingMode: { ideal: useFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (localVideoRef.current && !useAudioOnly) {
        localVideoRef.current.srcObject = stream;
        void localVideoRef.current.play().catch(() => {});
      }

      const pc = new RTCPeerConnection({ iceServers: iceServers.length ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }] });
      pcRef.current = pc;
      for (const track of stream.getTracks()) pc.addTrack(track, stream);

      pc.ontrack = (ev) => {
        if (remoteVideoRef.current && ev.streams[0]) {
          remoteVideoRef.current.srcObject = ev.streams[0];
          void remoteVideoRef.current.play().catch(() => {});
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void api.sendLiveSignal(room.id, 'ice', { candidate: ev.candidate.toJSON() }).catch(() => {});
        }
      };
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setConnState('bagli');
        else if (st === 'failed' || st === 'disconnected' || st === 'closed') setConnState('koptu');
      };

      // Satıcı teklif (offer) oluşturur; alıcı hazır (ready) sinyali gönderir
      if (role === 'satici') {
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
        await pc.setLocalDescription(offer);
        await api.sendLiveSignal(room.id, 'offer', { sdp: offer.sdp, type: offer.type });
      } else {
        await api.sendLiveSignal(room.id, 'ready', {});
      }

      pollRef.current = window.setInterval(async () => {
        try {
          const { signals } = await api.pollLiveSignals(room.id, afterIdRef.current);
          for (const sig of signals) {
            afterIdRef.current = Math.max(afterIdRef.current, sig.id);
            if (sig.kind === 'bye') {
              setConnState('koptu');
              cleanup();
              return;
            }
            if (sig.kind === 'ready' && role === 'satici' && pc.localDescription) {
              await api.sendLiveSignal(room.id, 'offer', { sdp: pc.localDescription.sdp, type: pc.localDescription.type });
            } else if (sig.kind === 'offer' && role === 'alici' && typeof sig.payload.sdp === 'string') {
              await pc.setRemoteDescription({ type: 'offer', sdp: sig.payload.sdp });
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await api.sendLiveSignal(room.id, 'answer', { sdp: answer.sdp, type: answer.type });
            } else if (sig.kind === 'answer' && role === 'satici' && typeof sig.payload.sdp === 'string') {
              await pc.setRemoteDescription({ type: 'answer', sdp: sig.payload.sdp });
            } else if (sig.kind === 'ice' && sig.payload.candidate) {
              await pc.addIceCandidate(sig.payload.candidate as RTCIceCandidateInit).catch(() => {});
            }
          }
        } catch (e) {
          setErr((e as Error).message || 'Sinyal bağlantısı kesildi.');
          setConnState('koptu');
        }
      }, 1500);
    } catch {
      setErr('Kamera veya mikrofon izni alınamadı. İstersen yalnız sesle katılabilir ya da özel video isteyebilirsin.');
      setConnState('koptu');
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
  };

  const hangup = () => {
    void api.sendLiveSignal(room.id, 'bye', {}).catch(() => {});
    cleanup();
    onEnd();
  };

  return (
    <div className="box stack" style={{ gap: 14 }}>
      <div className="row between" style={{ gap: 8 }}>
        <span className={`tag ${connState === 'bagli' ? 'ok' : connState === 'koptu' ? 'bad' : 'warn'}`}>
          Durum: {{ hazir: 'Katılıma hazır', baglaniyor: 'Bağlanıyor…', bagli: 'Canlı bağlı', koptu: 'Bağlantı kesildi' }[connState]}
        </span>
        <span className="small soft">Görüşme varsayılan olarak kaydedilmez</span>
      </div>

      {!turnConfigured ? (
        <Note kind="warn" icon="info">
          Bu ortamda özel TURN aktarım sunucusu yapılandırılmamıştır (yalnız doğrudan/STUN bağlantı denenir). Kısıtlı mobil/şirket ağlarında bağlantı kurulamazsa aşağıdan özel video talep edebilirsin.
        </Note>
      ) : null}

      {room.checklist.length ? (
        <div className="brands">
          {room.checklist.map((item) => <span key={item} className="tag">✓ {item}</span>)}
        </div>
      ) : null}

      {err ? <Note kind="bad" icon="warn">{err}</Note> : null}

      <div className="two">
        <div style={{ background: '#071324', borderRadius: 12, overflow: 'hidden', aspectRatio: '16/10', position: 'relative' }}>
          <video ref={remoteVideoRef} playsInline autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <span className="tag solid" style={{ position: 'absolute', bottom: 8, left: 8 }}>Karşı taraf</span>
        </div>
        <div style={{ background: '#071324', borderRadius: 12, overflow: 'hidden', aspectRatio: '16/10', position: 'relative' }}>
          <video ref={localVideoRef} playsInline muted autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <span className="tag solid" style={{ position: 'absolute', bottom: 8, left: 8 }}>{audioOnly ? 'Sen (yalnız ses)' : 'Senin kameran'}</span>
        </div>
      </div>

      {role === 'alici' && connState === 'hazir' ? (
        <Check checked={audioOnly} onChange={setAudioOnly}>Yalnız sesle katıl (kameramı açma)</Check>
      ) : null}

      <div className="row" style={{ gap: 8 }}>
        {connState === 'hazir' || connState === 'koptu' ? (
          <button type="button" className="btn main" onClick={() => void startCall(facing, audioOnly)}>
            <Icon n="camera" /> {connState === 'koptu' ? 'Yeniden Dene' : 'Canlı Görüşmeye Katıl'}
          </button>
        ) : null}
        {connState !== 'hazir' ? (
          <>
            <button type="button" className="btn s line" onClick={toggleMute}>{muted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}</button>
            {!audioOnly ? (
              <button type="button" className="btn s line" onClick={() => { const nf = facing === 'environment' ? 'user' : 'environment'; setFacing(nf); void startCall(nf, false); }}>Arka/Ön Kamera</button>
            ) : null}
            <button type="button" className="btn s bad" onClick={hangup}>Görüşmeyi Bitir</button>
          </>
        ) : null}
        {connState === 'koptu' ? (
          <button type="button" className="btn s line" onClick={onRequestPrivateVideo}>Özel Video Talep Et</button>
        ) : null}
      </div>
    </div>
  );
}

export function LiveInspectionSheet({
  threadId,
  role,
  onClose,
  onFallbackMessage,
}: {
  threadId: string;
  role: 'alici' | 'satici';
  onClose: () => void;
  onFallbackMessage?: () => void;
}) {
  const s = useStore();
  const f = useLoad<ThreadLiveRoomsResponse>(() => api.threadLiveRooms(threadId), [threadId]);
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [hour, setHour] = useState('15:00');
  const [checks, setChecks] = useState<string[]>([LIVE_CHECKLIST_OPTIONS[0], LIVE_CHECKLIST_OPTIONS[1]]);
  const [activeRoom, setActiveRoom] = useState<LiveRoomItem | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Sheet wide title="Uzaktan Canlı Araç İnceleme" onClose={onClose}>
      <Loading state={f}>
        {f.data ? (
          <div className="stack" style={{ gap: 18 }}>
            {activeRoom ? (
              <LiveCallSession
                room={activeRoom}
                role={role}
                iceServers={f.data.iceServers}
                turnConfigured={f.data.turnConfigured}
                onEnd={() => {
                  void api.manageLiveRoom(activeRoom.id, 'tamamla').catch(() => {});
                  setActiveRoom(null);
                  void f.reload(true);
                }}
                onRequestPrivateVideo={() => {
                  void s.run(() => api.send(threadId, { body: 'Canlı bağlantı kurulamadı; mümkünse gösterge, motor çalıştırma ve kaporta için kısa özel video paylaşabilir misiniz?' }), 'Özel video isteği mesaja yazıldı.');
                  setActiveRoom(null);
                  onFallbackMessage?.();
                }}
              />
            ) : null}

            <section className="box stack-s">
              <h3>Yeni Canlı Görüntülü İnceleme İste</h3>
              <div className="two">
                <Text label="Gün" type="date" value={day} onChange={setDay} />
                <Text label="Saat" type="time" value={hour} onChange={setHour} />
              </div>
              <div className="stack-s">
                <p className="small b">İnceleme Kontrol Listesi</p>
                {LIVE_CHECKLIST_OPTIONS.map((item) => (
                  <Check
                    key={item}
                    checked={checks.includes(item)}
                    onChange={(on) => setChecks((cur) => (on ? [...cur, item] : cur.filter((x) => x !== item)))}
                  >
                    {item}
                  </Check>
                ))}
              </div>
              <button
                type="button"
                className="btn main s"
                style={{ justifySelf: 'start' }}
                disabled={busy || !day}
                onClick={async () => {
                  setBusy(true);
                  await s.run(async () => {
                    await api.createLiveRoom(threadId, { scheduledAt: new Date(`${day}T${hour}`).toISOString(), checklist: checks });
                    await f.reload(true);
                  }, 'Canlı inceleme randevusu istendi.');
                  setBusy(false);
                }}
              >
                <Icon n="calendar" /> Canlı İnceleme İste
              </button>
            </section>

            <section className="stack-s">
              <h3>Bu Görüşmedeki Canlı İnceleme Randevuları</h3>
              {f.data.rooms.length ? (
                f.data.rooms.map((r) => (
                  <div key={r.id} className="box stack-s" style={{ padding: 13 }}>
                    <div className="row between" style={{ gap: 8 }}>
                      <b>{new Date(r.scheduledAt).toLocaleString('tr-TR')}</b>
                      <span className={`tag ${r.status === 'onaylandi' ? 'ok' : ['reddedildi', 'iptal'].includes(r.status) ? 'warn' : ''}`}>{r.status}</span>
                    </div>
                    {r.checklist.length ? <p className="small soft">İstenenler: {r.checklist.join(', ')}</p> : null}
                    <div className="row" style={{ gap: 8 }}>
                      {r.status === 'istendi' && !r.requestedByMe ? (
                        <>
                          <button type="button" className="btn s main" onClick={() => void s.run(async () => { await api.manageLiveRoom(r.id, 'onayla'); await f.reload(true); }, 'Canlı inceleme onaylandı.')}>Onayla</button>
                          <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.manageLiveRoom(r.id, 'reddet'); await f.reload(true); }, 'İstek reddedildi.')}>Reddet</button>
                        </>
                      ) : null}
                      {r.status === 'onaylandi' ? (
                        <button type="button" className="btn s sea" onClick={() => setActiveRoom(r)}><Icon n="camera" /> Canlı Odaya Katıl</button>
                      ) : null}
                      {['istendi', 'onaylandi'].includes(r.status) ? (
                        <button type="button" className="btn s line" onClick={() => void s.run(async () => { await api.manageLiveRoom(r.id, 'iptal'); await f.reload(true); }, 'Randevu iptal edildi.')}>İptal Et</button>
                      ) : null}
                    </div>
                  </div>
                ))
              ) : (
                <p className="small soft">Henüz canlı inceleme isteği oluşturulmadı.</p>
              )}
            </section>
          </div>
        ) : null}
      </Loading>
    </Sheet>
  );
}
