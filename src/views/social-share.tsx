'use client';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '@/client/store';
import { provinceName } from '@/domain/geo';
import { generateQrMatrix } from '@/domain/qr';
import { SITE_NAME, SITE_TAGLINE } from '@/domain/site';
import { formatPrice, nf } from '@/domain/text';
import type { Listing } from '@/domain/types';
import { Icon, Sheet } from './ui';

export type SocialPlatformId =
  | 'whatsapp'
  | 'instagram'
  | 'tiktok'
  | 'facebook'
  | 'telegram'
  | 'linkedin'
  | 'pinterest'
  | 'threads'
  | 'x';

export type ShareCardFormat = 'story' | 'post';

export type ShareBackgroundPreset = {
  id: string;
  label: string;
  imageUrl?: string;
  stops: [string, string, string];
  glow: string;
};

/**
 * Arka plan şablonları:
 * İşletmeci özel arka plan görsellerini gönderdiğinde buraya imageUrl ('/gorsel/paylasim-bg-1.webp' vb.) olarak eklenir
 * ve tüm hikâye/gönderi tasarımlarında canlı seçilebilir hale gelir.
 */
export const SHARE_BACKGROUNDS: readonly ShareBackgroundPreset[] = [
  {
    id: 'antrasit-studyo',
    label: 'Antrasit Showroom',
    stops: ['#14181f', '#1f242e', '#101318'],
    glow: 'rgba(198, 244, 29, 0.16)',
  },
  {
    id: 'karbon-pist',
    label: 'Karbon & Fıstık Işık',
    stops: ['#0d1115', '#17211c', '#0b0e12'],
    glow: 'rgba(198, 244, 29, 0.24)',
  },
  {
    id: 'gece-asfalt',
    label: 'Gece Vitrini',
    stops: ['#101521', '#1b2436', '#0d111a'],
    glow: 'rgba(148, 184, 255, 0.16)',
  },
];

export type ShareTargetInput = {
  id: number;
  title: string;
  year?: number | null;
  price?: number | null;
  usage?: number | null;
  city?: number | null;
  district?: string | null;
  thumb?: string | null;
  isUrgent?: boolean;
  meritLabel?: string | null;
};

export function listingToShareInput(l: Listing): ShareTargetInput {
  return {
    id: l.id,
    title: l.title,
    year: l.year,
    price: l.price,
    usage: l.usage,
    city: l.city,
    district: l.district,
    thumb: l.photos[0]?.url ?? l.photos[0]?.thumb ?? null,
    isUrgent: l.isUrgent,
    meritLabel: l.merits?.[0]?.label ?? null,
  };
}

export type SocialPlatformMeta = {
  id: SocialPlatformId;
  name: string;
  sub: string;
  accent: string;
  bg: string;
  logo: ReactNode;
};

export const SOCIAL_PLATFORMS: readonly SocialPlatformMeta[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    sub: 'Kişi, Grup & Durum',
    accent: '#25D366',
    bg: 'linear-gradient(135deg, #25D366 0%, #128C7E 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.82 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.83-.11-.42-.14-.97-.32-1.67-.62-2.94-1.27-4.86-4.23-5.01-4.43-.15-.2-1.2-1.59-1.2-3.04 0-1.45.76-2.16 1.03-2.46.27-.29.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.49-.15.17-.31.39-.45.52-.15.15-.3.31-.13.61.17.29.76 1.26 1.64 2.04 1.13 1 2.08 1.31 2.38 1.46.29.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.29.39-.25.66-.15.27.1 1.72.81 2.02.96.29.15.49.22.57.34.07.13.07.72-.17 1.4Z"
        />
      </svg>
    ),
  },
  {
    id: 'instagram',
    name: 'Instagram',
    sub: 'Hikâye, Post & Reels',
    accent: '#E1306C',
    bg: 'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M12 2.2c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.22.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.05.41 2.22.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.22a3.72 3.72 0 0 1-2.28 2.28c-.42.16-1.05.36-2.22.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.22-.41a3.72 3.72 0 0 1-2.28-2.28c-.16-.42-.36-1.05-.41-2.22C2.21 15.58 2.2 15.2 2.2 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.22.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.05-.36 2.22-.41C8.42 2.21 8.8 2.2 12 2.2Zm0 1.8c-3.15 0-3.52.01-4.76.07-.98.04-1.51.21-1.86.34-.47.18-.8.4-1.15.75-.35.35-.57.68-.75 1.15-.13.35-.3.88-.34 1.86-.06 1.24-.07 1.61-.07 4.76s.01 3.52.07 4.76c.04.98.21 1.51.34 1.86.18.47.4.8.75 1.15.35.35.68.57 1.15.75.35.13.88.3 1.86.34 1.24.06 1.61.07 4.76.07s3.52-.01 4.76-.07c.98-.04 1.51-.21 1.86-.34.47-.18.8-.4 1.15-.75.35-.35.57-.68.75-1.15.13-.35.3-.88.34-1.86.06-1.24.07-1.61.07-4.76s-.01-3.52-.07-4.76c-.04-.98-.21-1.51-.34-1.86a3.1 3.1 0 0 0-.75-1.15 3.1 3.1 0 0 0-1.15-.75c-.35-.13-.88-.3-1.86-.34-1.24-.06-1.61-.07-4.76-.07Zm0 2.97a5.03 5.03 0 1 1 0 10.06 5.03 5.03 0 0 1 0-10.06Zm0 1.8a3.23 3.23 0 1 0 0 6.46 3.23 3.23 0 0 0 0-6.46Zm6.4-2.01a1.18 1.18 0 1 1-2.36 0 1.18 1.18 0 0 1 2.36 0Z"
        />
      </svg>
    ),
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    sub: 'Dikey Tasarım & Video',
    accent: '#25F4EE',
    bg: 'linear-gradient(135deg, #0d1015 0%, #1c2029 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#25F4EE"
          d="M15.9 3.2h-2.5v11.6a2.65 2.65 0 1 1-1.85-2.53V9.68a5.26 5.26 0 1 0 4.35 5.17V8.88c.95.68 2.12 1.08 3.38 1.08V7.5c-1.86 0-3.38-1.51-3.38-3.38V3.2Z"
        />
        <path
          fill="#FE2C55"
          d="M16.65 3.95h-2.5v11.6a2.65 2.65 0 1 1-1.85-2.53v-2.59a5.26 5.26 0 1 0 4.35 5.17V9.63c.95.68 2.12 1.08 3.38 1.08V8.25c-1.86 0-3.38-1.51-3.38-3.38v-.92Z"
        />
        <path
          fill="#fff"
          d="M16.25 3.55h-2.4v11.55a2.65 2.65 0 1 1-1.85-2.53v-2.5a5.2 5.2 0 1 0 4.25 5.12V9.25c.95.68 2.12 1.08 3.38 1.08V7.9c-1.86 0-3.38-1.51-3.38-3.38v-.97Z"
        />
      </svg>
    ),
  },
  {
    id: 'facebook',
    name: 'Facebook',
    sub: 'Sayfa, Grup & Duvar',
    accent: '#1877F2',
    bg: 'linear-gradient(135deg, #1877F2 0%, #0C5DC7 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.92 3.78-3.92 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.45 2.91h-2.33V22c4.78-.76 8.43-4.92 8.43-9.94Z"
        />
      </svg>
    ),
  },
  {
    id: 'telegram',
    name: 'Telegram',
    sub: 'Kanal & Sohbet',
    accent: '#24A1DE',
    bg: 'linear-gradient(135deg, #2AABEE 0%, #1E88C8 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M20.66 4.35 3.34 11.03c-1.18.47-1.17 1.13-.22 1.42l4.45 1.39 10.3-6.49c.49-.3.94-.14.57.19l-8.35 7.53-.31 4.6c.45 0 .65-.21.9-.45l2.16-2.1 4.49 3.32c.83.46 1.42.22 1.63-.77l2.95-13.9c.3-1.21-.46-1.76-1.25-1.42Z"
        />
      </svg>
    ),
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    sub: 'İş Ağı & Filo',
    accent: '#0A66C2',
    bg: 'linear-gradient(135deg, #0A66C2 0%, #004182 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M6.94 8.5H3.56V20h3.38V8.5ZM5.25 3A1.97 1.97 0 1 0 5.3 6.94 1.97 1.97 0 0 0 5.25 3ZM20.44 13.03c0-3.47-1.85-5.08-4.33-5.08-1.99 0-2.89 1.1-3.39 1.87V8.5H9.35c.04.95 0 11.5 0 11.5h3.37v-6.42c0-.34.03-.69.13-.93.27-.69.89-1.4 1.93-1.4 1.36 0 1.9 1.04 1.9 2.56V20h3.38v-6.97h.38Z"
        />
      </svg>
    ),
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    sub: 'Vitrin & Görsel Pin',
    accent: '#E60023',
    bg: 'linear-gradient(135deg, #E60023 0%, #AD081B 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M12.02 2C6.5 2 3 5.72 3 9.76c0 2.13 1.19 4.78 3.09 5.62.29.13.45.07.51-.2.05-.21.31-1.26.43-1.75.04-.16.02-.3-.11-.45-.62-.73-1.12-2.06-1.12-3.31 0-3.2 2.42-6.3 6.55-6.3 3.57 0 5.87 2.38 5.87 5.79 0 3.85-1.95 6.52-4.49 6.52-1.4 0-2.45-1.16-2.12-2.58.4-1.7 1.19-3.53 1.19-4.75 0-1.1-.59-2.01-1.81-2.01-1.44 0-2.6 1.49-2.6 3.48 0 1.27.43 2.13.43 2.13s-1.43 6.06-1.7 7.18c-.29 1.24-.04 3.01-.02 3.18.02.1.13.13.19.05.1-.13 1.35-1.78 1.72-3.02.13-.47.67-2.58.67-2.58.35.67 1.37 1.23 2.45 1.23 3.22 0 5.54-2.89 5.54-6.47C21 5.61 17.46 2 12.02 2Z"
        />
      </svg>
    ),
  },
  {
    id: 'threads',
    name: 'Threads',
    sub: 'Anlık Akış Gönderisi',
    accent: '#E8ECF2',
    bg: 'linear-gradient(135deg, #101216 0%, #242933 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M15.86 11.17c-.15-.07-.3-.14-.46-.2-.26-2.36-1.64-3.7-3.88-3.72-1.57-.01-2.86.67-3.54 1.88l1.62.94c.44-.74 1.13-.99 1.92-.98 1.29.01 2 .66 2.13 1.87-.6-.13-1.26-.19-1.97-.17-2.26.06-3.74 1.16-3.66 2.86.04 1 .56 1.83 1.43 2.3.75.41 1.68.58 2.63.53 1.26-.07 2.25-.53 2.89-1.36.49-.63.8-1.45.93-2.46.55.33.95.77 1.16 1.31.35.89.37 2.34-.81 3.52-1.01 1.01-2.27 1.45-4.13 1.47-2.1-.02-3.68-.69-4.7-2.01-.96-1.24-1.46-3.04-1.48-5.34.02-2.3.52-4.1 1.48-5.34 1.02-1.32 2.6-1.99 4.7-2.01 2.12.02 3.73.7 4.79 2.02.53.66.93 1.47 1.19 2.42l1.82-.49c-.32-1.18-.84-2.21-1.55-3.09C17.01 2.9 14.92 2.02 12.14 2c-2.76.02-4.83.9-6.17 2.63C4.73 6.23 4.1 8.43 4.08 11.2c.02 2.77.65 4.97 1.89 6.57 1.34 1.73 3.41 2.61 6.17 2.63 2.39-.02 4.1-.65 5.46-2.01 1.8-1.8 1.74-4.03 1.15-5.53-.41-1.05-1.24-1.89-2.39-2.43l-.5-.26Zm-3.83 3.48c-1.07.06-2.11-.38-2.15-1.18-.03-.62.52-1.2 1.86-1.24.59-.02 1.15.03 1.67.14-.13 1.56-.74 2.24-1.38 2.28Z"
        />
      </svg>
    ),
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    sub: 'Anlık İlan Tweeti',
    accent: '#E8ECF2',
    bg: 'linear-gradient(135deg, #0d1117 0%, #21262d 100%)',
    logo: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#fff"
          d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24H16.17l-5.21-6.82-5.97 6.82H1.68l7.73-8.83L1.25 2.25H8.08l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z"
        />
      </svg>
    ),
  },
];

export function buildListingShareUrl(id: number, source?: SocialPlatformId | 'kopya'): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://neyebinsem.vercel.app';
  return source ? `${origin}/ilan/${id}?kaynak=${source}` : `${origin}/ilan/${id}`;
}

export function buildListingShareCopy(
  item: ShareTargetInput,
  source?: SocialPlatformId | 'kopya',
): {
  url: string;
  headline: string;
  fullText: string;
  hashtags: string;
} {
  const url = buildListingShareUrl(item.id, source);
  const place = item.city ? [item.district, provinceName(item.city)].filter(Boolean).join(', ') : '';
  const specs = [
    item.year ? `${item.year} Model` : '',
    item.usage !== null && item.usage !== undefined ? `${nf.format(item.usage)} km` : '',
    item.price ? formatPrice(item.price) : '',
    place,
  ]
    .filter(Boolean)
    .join(' · ');

  const urgentPrefix = item.isUrgent ? 'Acil satılık · ' : item.meritLabel ? `${item.meritLabel} · ` : '';
  const headline = `${urgentPrefix}${item.title}${specs ? ` (${specs})` : ''}`;
  const hashtags = '#NeyeBinsem #İkinciElAraç #SatılıkAraba #Otomobil';
  const fullText = `${headline}\n\nİlanın tüm detaylarını ${SITE_NAME} üzerinden incele:\n${url}\n\n${SITE_NAME} — ${SITE_TAGLINE}\n${hashtags}`;
  return { url, headline, fullText, hashtags };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = src;
  });
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 3 Seviyeli Markalı Viral Görsel Üretici (1080×1920 Hikâye & 1080×1350 Gönderi):
 * 1) Seviye 1 — Sabit NeyeBinsem.com dairesel logosu sağ üst köşede zarifçe yer alır.
 * 2) Satıcının otomobili, fotoğrafı ve fiyatı her zaman başrolde (%75+ vitrin alanı) kalır; satıcı reklam hissi yaşamadan gururla paylaşır.
 * 3) Seviye 3 — En altta küçük ama net NeyeBinsem.com sloganı, adresi ve doğrudan ilana götüren QR kod yer alır.
 */
export async function renderBrandedShareCardBlob(
  item: ShareTargetInput,
  opts: { format?: ShareCardFormat; bgId?: string } = {},
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const format = opts.format ?? 'story';
  const preset = SHARE_BACKGROUNDS.find((b) => b.id === opts.bgId) ?? SHARE_BACKGROUNDS[0]!;
  const W = 1080;
  const H = format === 'story' ? 1920 : 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Arka Plan Şablonu (Özel görsel varsa onu çiz, yoksa seçili showroom gradyanı)
  let bgDrawn = false;
  if (preset.imageUrl) {
    try {
      const bgImg = await loadImage(preset.imageUrl);
      const ratio = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * ratio;
      const dh = bgImg.naturalHeight * ratio;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.fillStyle = 'rgba(15, 18, 24, 0.42)';
      ctx.fillRect(0, 0, W, H);
      bgDrawn = true;
    } catch {
      /* gradyan yedeğe düş */
    }
  }
  if (!bgDrawn) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, preset.stops[0]);
    bgGrad.addColorStop(0.52, preset.stops[1]);
    bgGrad.addColorStop(1, preset.stops[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const rad = ctx.createRadialGradient(W * 0.5, H * 0.18, 40, W * 0.5, H * 0.25, W * 0.72);
    rad.addColorStop(0, preset.glow);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);
  }

  const topPad = format === 'story' ? 86 : 48;

  // Sol üst: varsa Acil satılık veya sınıf rozeti; Sağ üst: Sabit zarif NeyeBinsem logosu (Seviye 1)
  const topLabel = item.isUrgent ? 'Acil satılık' : item.meritLabel || 'Satılık taşıt';
  const badgeW = Math.max(210, topLabel.length * 16 + 48);
  if (item.isUrgent) {
    ctx.fillStyle = '#c8333a';
    roundRectPath(ctx, 56, topPad + 10, badgeW, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 24px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(topLabel, 80, topPad + 44);
  } else {
    ctx.fillStyle = 'rgba(25, 28, 34, 0.9)';
    roundRectPath(ctx, 56, topPad + 10, badgeW, 52, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(198, 244, 29, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = item.meritLabel ? '#c6f41d' : '#ededef';
    ctx.font = '500 23px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(topLabel, 80, topPad + 44);
  }

  // Sabit NeyeBinsem.com Logosu (Sağ üstte kibar, aracın önüne geçmeyen kurumsal mühür)
  try {
    const logoImg = await loadImage('/gorsel/neyebinsem-logo.webp?v=3');
    const lSize = 74;
    const lx = W - 56 - lSize;
    const ly = topPad;
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx + lSize / 2, ly + lSize / 2, lSize / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logoImg, lx, ly, lSize, lSize);
    ctx.restore();
  } catch {
    /* logo yüklenemezse devam */
  }

  // 2. BAŞROL: Satıcının Otomobili, Büyük Vitrin Fotoğrafı ve Fiyatı (%78 ana alan!)
  const photoTop = topPad + 92;
  const photoH = format === 'story' ? 1040 : 720;
  const cardX = 56;
  const cardW = W - 112;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#1e232c';
  roundRectPath(ctx, cardX, photoTop, cardW, photoH, 28);
  ctx.fill();
  ctx.restore();

  if (item.thumb) {
    try {
      const carImg = await loadImage(item.thumb);
      const ratio = Math.max(cardW / carImg.naturalWidth, photoH / carImg.naturalHeight);
      const dw = carImg.naturalWidth * ratio;
      const dh = carImg.naturalHeight * ratio;
      ctx.save();
      roundRectPath(ctx, cardX, photoTop, cardW, photoH, 28);
      ctx.clip();
      ctx.drawImage(carImg, cardX + (cardW - dw) / 2, photoTop + (photoH - dh) / 2, dw, dh);
      ctx.restore();
    } catch {
      /* fotoğraf okunamazsa koyu kart zemini kalır */
    }
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, cardX, photoTop, cardW, photoH, 28);
  ctx.stroke();

  // Otomobil Başlığı, Fiyatı ve Özellik Kartı (Çok net, satıcı odaklı)
  const infoTop = photoTop + photoH + (format === 'story' ? 44 : 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${format === 'story' ? 48 : 42}px system-ui, -apple-system, Segoe UI, sans-serif`;
  const words = (item.title || 'Satılık Taşıt').split(/\s+/);
  let line = '';
  let ty = infoTop + 42;
  const maxLines = 2;
  let drawnLines = 0;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > W - 120 && line) {
      ctx.fillText(line, 56, ty);
      drawnLines++;
      line = w;
      ty += format === 'story' ? 56 : 48;
      if (drawnLines >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && drawnLines < maxLines) {
    ctx.fillText(line, 56, ty);
    ty += format === 'story' ? 56 : 48;
  }

  if (item.price) {
    ctx.fillStyle = '#c6f41d';
    ctx.font = `900 ${format === 'story' ? 62 : 52}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.fillText(formatPrice(item.price), 56, ty + 24);
    ty += format === 'story' ? 76 : 64;
  }

  const place = item.city ? [item.district, provinceName(item.city)].filter(Boolean).join(', ') : '';
  const metaLine = [
    item.year ? `${item.year} Model` : '',
    item.usage !== null && item.usage !== undefined ? `${nf.format(item.usage)} km` : '',
    place,
  ]
    .filter(Boolean)
    .join('   ·   ');
  if (metaLine) {
    ctx.fillStyle = '#bcc5d4';
    ctx.font = `600 ${format === 'story' ? 33 : 28}px system-ui, sans-serif`;
    ctx.fillText(metaLine, 56, ty + 8);
  }

  // 3. Seviye 3 — En Altta Küçük Ama Görünür Marka Sloganı, Adresi ve QR Bağlantı
  const footH = format === 'story' ? 148 : 118;
  const footY = H - footH;
  ctx.fillStyle = 'rgba(13, 16, 21, 0.92)';
  ctx.fillRect(0, footY, W, footH);
  ctx.strokeStyle = 'rgba(198, 244, 29, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, footY);
  ctx.lineTo(W, footY);
  ctx.stroke();

  const qrSize = format === 'story' ? 104 : 84;
  const qx = W - 56 - qrSize;
  const qy = footY + Math.round((footH - qrSize) / 2);
  const url = buildListingShareUrl(item.id);
  const qr = generateQrMatrix(url);
  ctx.fillStyle = '#ffffff';
  roundRectPath(ctx, qx - 7, qy - 7, qrSize + 14, qrSize + 14, 10);
  ctx.fill();
  const cell = qrSize / qr.size;
  ctx.fillStyle = '#101418';
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r]?.[c]) {
        ctx.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  const brandY = footY + (format === 'story' ? 58 : 48);
  ctx.font = `600 ${format === 'story' ? 30 : 26}px system-ui, sans-serif`;
  ctx.fillStyle = '#c6f41d';
  ctx.fillText('Neye', 56, brandY);
  const neyeW = ctx.measureText('Neye').width;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Binsem.com', 56 + neyeW, brandY);

  ctx.fillStyle = '#aeb7c6';
  ctx.font = `400 ${format === 'story' ? 24 : 21}px system-ui, sans-serif`;
  ctx.fillText(`${SITE_TAGLINE}  ·  İlan no: #${item.id}`, 56, brandY + (format === 'story' ? 40 : 34));

  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 0.94));
}

export async function triggerSocialShare(
  platform: SocialPlatformId,
  item: ShareTargetInput,
  toast: (msg: string) => void,
  opts: { format?: ShareCardFormat; bgId?: string } = {},
): Promise<void> {
  const { url, headline, fullText, hashtags } = buildListingShareCopy(item, platform);
  const encUrl = encodeURIComponent(url);
  const encHeadline = encodeURIComponent(headline);
  const encFull = encodeURIComponent(fullText);

  const openPopup = (targetUrl: string) => {
    if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  if (platform === 'whatsapp') {
    openPopup(`https://api.whatsapp.com/send?text=${encFull}`);
    return;
  }
  if (platform === 'facebook') {
    openPopup(`https://www.facebook.com/sharer/sharer.php?u=${encUrl}&quote=${encHeadline}`);
    return;
  }
  if (platform === 'telegram') {
    openPopup(`https://t.me/share/url?url=${encUrl}&text=${encodeURIComponent(`${headline}\n${SITE_NAME} — ${SITE_TAGLINE}\n${hashtags}`)}`);
    return;
  }
  if (platform === 'linkedin') {
    openPopup(`https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`);
    return;
  }
  if (platform === 'pinterest') {
    const brandedMedia = encodeURIComponent(
      typeof window !== 'undefined' ? `${window.location.origin}/api/share-card/${item.id}` : `https://neyebinsem.vercel.app/api/share-card/${item.id}`,
    );
    openPopup(`https://pinterest.com/pin/create/button/?url=${encUrl}&media=${brandedMedia}&description=${encHeadline}`);
    return;
  }
  if (platform === 'threads') {
    openPopup(`https://www.threads.net/intent/post?text=${encFull}`);
    return;
  }
  if (platform === 'x') {
    openPopup(`https://x.com/intent/post?text=${encodeURIComponent(`${headline} ${hashtags}`)}&url=${encUrl}`);
    return;
  }

  // Instagram & TikTok: Profesyonel markalı hikâye/gönderi tasarımını üret + metni panoya kopyala
  try {
    await navigator.clipboard?.writeText(fullText);
  } catch {
    /* pano izni yoksa devam */
  }

  const cardBlob = await renderBrandedShareCardBlob(item, { format: opts.format ?? 'story', bgId: opts.bgId });
  if (cardBlob && typeof navigator !== 'undefined' && navigator.share) {
    const file = new File([cardBlob], `neyebinsem-${platform}-ilan-${item.id}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: item.title, text: fullText, files: [file] });
        toast(`${platform === 'instagram' ? 'Instagram' : 'TikTok'} tasarımın hazır, ilan metni kopyalandı`);
        return;
      } catch {
        return;
      }
    }
  }

  if (cardBlob && typeof document !== 'undefined') {
    const blobUrl = URL.createObjectURL(cardBlob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `neyebinsem-${platform}-ilan-${item.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  }

  if (platform === 'instagram') {
    toast('Markalı hikâye tasarımın indirildi ve ilan metni kopyalandı');
    openPopup('https://www.instagram.com/');
  } else {
    toast('Markalı dikey tasarımın indirildi ve ilan metni kopyalandı');
    openPopup('https://www.tiktok.com/upload');
  }
}

/** 9 Logolu Sosyal Ağ Paylaşım Stüdyosu + Canlı Markalı Hikâye/Gönderi Tasarımı Önizlemesi */
export function SocialSharePanel({
  item,
  compact = false,
  showCardPreview = false,
  title = 'İlanını Sosyal Ağlarda Tek Tıkla Paylaş',
  subtitle = 'Aracın ve fiyatın ön planda olduğu profesyonel NeyeBinsem.com tasarımı ve markalı bağlantı otomatik hazırlanır.',
}: {
  item: ShareTargetInput;
  compact?: boolean;
  showCardPreview?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const s = useStore();
  const [busyId, setBusyId] = useState<SocialPlatformId | 'download' | null>(null);
  const [copied, setCopied] = useState(false);
  const [format, setFormat] = useState<ShareCardFormat>('story');
  const [bgId, setBgId] = useState<string>(SHARE_BACKGROUNDS[0]!.id);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!showCardPreview) return;
    let cancelled = false;
    let currentObjectUrl: string | null = null;
    void renderBrandedShareCardBlob(item, { format, bgId }).then((blob) => {
      if (cancelled || !blob) return;
      currentObjectUrl = URL.createObjectURL(blob);
      setPreviewUrl(currentObjectUrl);
    });
    return () => {
      cancelled = true;
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    };
  }, [showCardPreview, item.id, item.title, item.price, item.year, item.usage, item.city, item.district, item.thumb, item.isUrgent, format, bgId]);

  const handleClick = async (id: SocialPlatformId) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await triggerSocialShare(id, item, s.toast, { format, bgId });
    } finally {
      setBusyId(null);
    }
  };

  const downloadCard = async () => {
    if (busyId) return;
    setBusyId('download');
    try {
      const blob = await renderBrandedShareCardBlob(item, { format, bgId });
      if (!blob) {
        s.toast('Görsel oluşturulamadı.');
        return;
      }
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = `neyebinsem-${format === 'story' ? 'hikaye' : 'gonderi'}-${item.id}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 5000);
      s.toast('Paylaşım görseli indirildi');
    } finally {
      setBusyId(null);
    }
  };

  const copyAll = async () => {
    const { fullText } = buildListingShareCopy(item, 'kopya');
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      s.toast('Markalı ilan bağlantısı ve hazır metin kopyalandı.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      s.toast('Bağlantı kopyalanamadı.');
    }
  };

  return (
    <section className={`social-studio${compact ? ' is-compact' : ''}`} aria-label="Sosyal ağlarda paylaş">
      <div className="social-studio-head">
        <div>
          <span className="social-eyebrow">9 Sosyal Ağ · Markalı Görsel &amp; Bağlantı</span>
          <h3>{title}</h3>
          {!compact ? <p className="small soft">{subtitle}</p> : null}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn s sea" onClick={() => void downloadCard()} disabled={busyId === 'download'}>
            <Icon n="camera" />
            {busyId === 'download' ? 'Hazırlanıyor…' : 'Hikâye Görseli İndir'}
          </button>
          <button type="button" className="btn s line" onClick={() => void copyAll()}>
            <Icon n={copied ? 'check' : 'share'} />
            {copied ? 'Kopyalandı' : 'Linki Kopyala'}
          </button>
        </div>
      </div>

      {showCardPreview ? (
        <div className="social-card-studio">
          <div className="social-card-preview-wrap">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`${item.title} sosyal medya paylaşım tasarımı`}
                className={`social-card-preview-img ${format}`}
              />
            ) : (
              <div className="social-card-preview-loading">Tasarım hazırlanıyor…</div>
            )}
          </div>
          <div className="social-card-controls stack-s">
            <div>
              <b className="small">Tasarım Boyutu</b>
              <div className="row" style={{ marginTop: 6, gap: 6 }}>
                <button
                  type="button"
                  className={`chip${format === 'story' ? ' on' : ''}`}
                  aria-pressed={format === 'story'}
                  onClick={() => setFormat('story')}
                >
                  Instagram Hikâye / TikTok (9:16)
                </button>
                <button
                  type="button"
                  className={`chip${format === 'post' ? ' on' : ''}`}
                  aria-pressed={format === 'post'}
                  onClick={() => setFormat('post')}
                >
                  Gönderi Kartı (4:5)
                </button>
              </div>
            </div>

            {SHARE_BACKGROUNDS.length > 1 ? (
              <div>
                <b className="small">Arka Plan Şablonu</b>
                <div className="row" style={{ marginTop: 6, gap: 6 }}>
                  {SHARE_BACKGROUNDS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      className={`chip${bgId === bg.id ? ' on' : ''}`}
                      aria-pressed={bgId === bg.id}
                      onClick={() => setBgId(bg.id)}
                    >
                      {bg.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <p className="small soft">
              Aracının fotoğrafı ve fiyatı her zaman ön planda kalır; sağ üstte zarif <b>{SITE_NAME}</b> logosu, altta ise doğrudan ilanına getiren QR kod ve adres yer alır.
            </p>
            <button type="button" className="btn main s" onClick={() => void downloadCard()} disabled={busyId === 'download'}>
              <Icon n="camera" />
              {format === 'story' ? '9:16 Hikâye Afişini İndir (PNG)' : '4:5 Gönderi Afişini İndir (PNG)'}
            </button>
          </div>
        </div>
      ) : null}

      <div className="social-grid">
        {SOCIAL_PLATFORMS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="social-brand-btn"
            disabled={busyId === p.id}
            onClick={() => void handleClick(p.id)}
            style={{ '--soc-accent': p.accent } as CSSProperties}
          >
            <span className="social-logo" style={{ background: p.bg }}>
              {p.logo}
            </span>
            <span className="social-meta">
              <b>{p.name}</b>
              {!compact ? <small>{busyId === p.id ? 'Hazırlanıyor…' : p.sub}</small> : null}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** İlan oluştururken ("Paylaş" butonuna basmadan hemen önce) kullanıcının hangi sayfalarda paylaşacağını kendi logolarıyla seçebildiği hızlı bar */
export function SocialPublishPreSelector({
  selected,
  onToggle,
}: {
  selected: SocialPlatformId[];
  onToggle: (id: SocialPlatformId) => void;
}) {
  return (
    <section className="social-studio preselect" aria-label="İlan yayınlanınca paylaşılacak sosyal ağlar">
      <div className="social-studio-head">
        <div>
          <span className="social-eyebrow">Hızlı Sosyal Ağ Yayını · 9 Platform</span>
          <h3>İlanı Paylaşırken Hangi Sayfalarda da Paylaşmak İstersin?</h3>
          <p className="small soft">
            Paylaşmak istediğin uygulamaları logolarından seç; ilanını yayınladığın anda aracının ön planda olduğu profesyonel <b>NeyeBinsem.com</b> hikâye/gönderi tasarımı ve markalı bağlantısıyla hazır açılsın.
          </p>
        </div>
        {selected.length > 0 ? <span className="tag ok">{selected.length} sayfa seçildi</span> : null}
      </div>

      <div className="social-grid">
        {SOCIAL_PLATFORMS.map((p) => {
          const isOn = selected.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={isOn}
              className={`social-brand-btn selectable${isOn ? ' is-selected' : ''}`}
              onClick={() => onToggle(p.id)}
              style={{ '--soc-accent': p.accent } as CSSProperties}
            >
              <span className="social-logo" style={{ background: p.bg }}>
                {p.logo}
              </span>
              <span className="social-meta">
                <b>{p.name}</b>
                <small>{isOn ? '✓ Yayınlanınca hazır' : p.sub}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function SocialShareSheet({
  item,
  onClose,
}: {
  item: ShareTargetInput;
  onClose: () => void;
}) {
  return (
    <Sheet title="Sosyal Ağlarda Hızlı Paylaş" onClose={onClose}>
      <SocialSharePanel
        item={item}
        showCardPreview
        title={item.title || 'İlanı Paylaş'}
        subtitle="Uygulamaya dokun; aracının ön planda olduğu profesyonel NeyeBinsem.com tasarımı ve doğrudan ilana getiren markalı bağlantı otomatik hazırlanır."
      />
    </Sheet>
  );
}
