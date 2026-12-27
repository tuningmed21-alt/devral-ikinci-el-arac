'use client';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/client/store';
import { Icon } from './ui';

type SpeechResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechResultEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

type SpeechCtor = new () => BrowserSpeechRecognition;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * 0 TL tarayıcı yerleşik Türkçe sesli dikte düğmesi (Web Speech API).
 * Hem sesle araç aramada hem de konuşarak ilan yazmada kullanılır.
 */
export function VoiceMicButton({
  onText,
  onFinal,
  label = 'Konuşarak yaz',
  compact = false,
  className = '',
}: {
  onText: (transcript: string) => void;
  onFinal?: (transcript: string) => void;
  label?: string;
  compact?: boolean;
  className?: string;
}) {
  const s = useStore();
  const [listening, setListening] = useState(false);
  const recRef = useRef<BrowserSpeechRecognition | null>(null);
  const latestRef = useRef('');

  useEffect(() => {
    return () => {
      try { recRef.current?.stop(); } catch { /* kapalı */ }
    };
  }, []);

  const toggle = () => {
    if (listening) {
      try { recRef.current?.stop(); } catch { /* kapalı */ }
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      s.toast('Bu tarayıcıda sesli yazma desteklenmiyor; Chrome, Edge veya Safari kullanabilirsin.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'tr-TR';
      rec.continuous = false;
      rec.interimResults = true;
      latestRef.current = '';
      rec.onresult = (ev) => {
        let full = '';
        for (let i = 0; i < ev.results.length; i++) {
          full += ev.results[i]?.[0]?.transcript ?? '';
        }
        const cleaned = full.trim();
        if (cleaned) {
          latestRef.current = cleaned;
          onText(cleaned);
        }
      };
      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed') {
          s.toast('Mikrofon izni verilmedi. Tarayıcı adres çubuğundan mikrofona izin ver.');
        }
      };
      rec.onend = () => {
        setListening(false);
        if (latestRef.current && onFinal) {
          onFinal(latestRef.current);
        }
      };
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      s.toast('Mikrofon başlatılamadı.');
    }
  };

  return (
    <button
      type="button"
      className={`voice-btn${listening ? ' on' : ''}${compact ? ' compact' : ''} ${className}`.trim()}
      onClick={toggle}
      aria-pressed={listening}
      aria-label={listening ? 'Dinlemeyi durdur' : label}
      title={listening ? 'Dinleniyor… durdurmak için dokun' : label}
    >
      <Icon n="mic" />
      {!compact ? <span>{listening ? 'Dinleniyor… (Konuş)' : label}</span> : null}
    </button>
  );
}
