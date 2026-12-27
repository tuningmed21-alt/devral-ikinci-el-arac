import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type OverlayOptions, type Sharp } from 'sharp';
import { SITE_NAME, SITE_TAGLINE } from '@/domain/site';
import { provinceName } from '@/domain/geo';
import { formatPrice, nf } from '@/domain/text';
import { sql } from '@/server/db';
import { getListing } from '@/server/listings';
import { readPrivateMedia } from '@/server/storage';

export const dynamic = 'force-dynamic';

function escSvg(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 3 Seviyeli Markalı Paylaşım Kartı (1200×630 OpenGraph & Sosyal Bağlantı Önizlemesi):
 * 1) Sabit NeyeBinsem.com logosu (köşede zarif)
 * 2) Satıcının otomobili, fotoğrafı ve fiyatı her zaman başrolde (%75+ odak)
 * 3) En altta küçük ama net NeyeBinsem.com sloganı ve adresi
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const rawId = (await ctx.params).id;
  if (!/^\d{1,15}$/.test(rawId)) return new Response('Not found', { status: 404 });
  const l = await getListing(Number(rawId), null, false);
  if (!l || l.status !== 'yayinda') return new Response('Not found', { status: 404 });

  const W = 1200;
  const H = 630;
  const pubDir = path.join(process.cwd(), 'public', 'gorsel');

  // Arka plan şablonu varsa yükle (kullanıcının gönderdiği özel arka plan), yoksa şık antrasit stüdyo zemini oluştur
  let baseCanvas: Sharp;
  const customBgCandidates = ['paylasim-bg-1.webp', 'paylasim-bg-1.png', 'paylasim-bg-1.jpg'];
  let loadedBg: Buffer | null = null;
  for (const fn of customBgCandidates) {
    try {
      loadedBg = await fs.readFile(path.join(pubDir, fn));
      break;
    } catch {
      /* sonraki aday */
    }
  }

  if (loadedBg) {
    baseCanvas = sharp(loadedBg).resize(W, H, { fit: 'cover' });
  } else {
    const bgSvg = Buffer.from(
      `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#14181f"/>
            <stop offset="55%" stop-color="#1d222b"/>
            <stop offset="100%" stop-color="#12151b"/>
          </linearGradient>
          <radialGradient id="glow" cx="0.25" cy="0.2" r="0.65">
            <stop offset="0%" stop-color="#c6f41d" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="#c6f41d" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="${W}" height="${H}" fill="url(#bg)"/>
        <rect width="${W}" height="${H}" fill="url(#glow)"/>
      </svg>`,
    );
    baseCanvas = sharp(bgSvg);
  }

  const composites: OverlayOptions[] = [];

  const place = l.city ? [l.district, provinceName(l.city)].filter(Boolean).join(', ') : '';
  const specs = [l.year ? `${l.year} Model` : '', l.usage !== null ? `${nf.format(l.usage)} km` : '', place]
    .filter(Boolean)
    .join(' · ');
  const titleClean = (l.title || `${l.year} ${l.brandName} ${l.seriesName}`).slice(0, 58);
  const line1 = titleClean.slice(0, 30);
  const line2 = titleClean.length > 30 ? titleClean.slice(30, 58) : '';
  const priceText = l.price ? formatPrice(l.price) : 'Fiyat için ilana bakın';

  const topBadge = l.isUrgent ? 'Acil satılık' : l.merits?.[0]?.label ?? '';
  const frameSvg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="rgba(16,19,24,0.40)"/>
      <rect x="34" y="28" width="676" height="516" rx="16" fill="#181c24" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>
      ${topBadge ? `<rect x="742" y="34" width="${Math.max(176, topBadge.length * 12 + 34)}" height="38" rx="8" fill="${l.isUrgent ? '#c8333a' : '#222630'}"/><text x="758" y="59" fill="${l.isUrgent ? '#ffffff' : '#c6f41d'}" font-family="system-ui,Segoe UI,sans-serif" font-size="18" font-weight="600">${escSvg(topBadge)}</text>` : ''}
      <text x="742" y="175" fill="#ededef" font-family="system-ui,Segoe UI,sans-serif" font-size="34" font-weight="600">${escSvg(line1)}</text>
      ${line2 ? `<text x="742" y="218" fill="#ededef" font-family="system-ui,Segoe UI,sans-serif" font-size="32" font-weight="600">${escSvg(line2)}</text>` : ''}
      <text x="742" y="${line2 ? 288 : 250}" fill="#c6f41d" font-family="system-ui,Segoe UI,sans-serif" font-size="44" font-weight="600">${escSvg(priceText)}</text>
      <text x="742" y="${line2 ? 340 : 304}" fill="#a1a1a6" font-family="system-ui,Segoe UI,sans-serif" font-size="22" font-weight="400">${escSvg(specs)}</text>
      <rect x="742" y="460" width="416" height="56" rx="10" fill="#c6f41d"/>
      <text x="772" y="496" fill="#111316" font-family="system-ui,Segoe UI,sans-serif" font-size="22" font-weight="600">İlanı NeyeBinsem.com’da incele →</text>
      <rect x="0" y="572" width="${W}" height="58" fill="rgba(14,16,20,0.95)"/>
      <line x1="0" y1="572" x2="${W}" y2="572" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
      <text x="40" y="608" fill="#c6f41d" font-family="system-ui,Segoe UI,sans-serif" font-size="20" font-weight="600">${escSvg(SITE_NAME)}</text>
      <text x="225" y="608" fill="#a1a1a6" font-family="system-ui,Segoe UI,sans-serif" font-size="18" font-weight="400">·  ${escSvg(SITE_TAGLINE)}  ·  Karada ve denizde ikinci el taşıt pazarı</text>
    </svg>`,
  );
  composites.push({ input: frameSvg, top: 0, left: 0 });

  // Satıcının otomobil fotoğrafı — başrolde (sol büyük vitrin alanı: 660×500)
  if (l.photos[0]) {
    try {
      const [phRow] = await sql`SELECT storage_key FROM photos WHERE id::text = ${l.photos[0].id}`;
      const media = phRow?.storage_key ? await readPrivateMedia(String(phRow.storage_key)) : null;
      if (media?.bytes) {
        const carImg = await sharp(Buffer.from(media.bytes))
          .resize(660, 500, { fit: 'cover' })
          .composite([
            {
              input: Buffer.from(
                `<svg width="660" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="660" height="500" rx="18" fill="#fff"/></svg>`,
              ),
              blend: 'dest-in',
            },
          ])
          .png()
          .toBuffer();
        composites.push({ input: carImg, left: 42, top: 36 });
      }
    } catch {
      /* foto okunamazsa çerçeve kalır */
    }
  }

  // Sabit NeyeBinsem dairesel logosu (sağ üst köşede zarif, aracı kapatmadan)
  try {
    const logoBuf = await fs.readFile(path.join(pubDir, 'neyebinsem-logo.webp'));
    const logoSmall = await sharp(logoBuf).resize(74, 74).png().toBuffer();
    composites.push({ input: logoSmall, left: W - 112, top: 26 });
  } catch {
    /* logo yoksa metin yeterli */
  }

  const out = await baseCanvas.composite(composites).jpeg({ quality: 88 }).toBuffer();
  return new Response(new Uint8Array(out), {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=300, stale-while-revalidate=3600',
    },
  });
}
