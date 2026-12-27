import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
// Marka işareti: src/views/ui.tsx içindeki Mark ile aynı harf
const d = 'M24 7.500h6v25h-5.600v-2.500a8 8 0 0 1-6.200 3c-5 0-8.700-4-8.700-9.400s3.700-9.400 8.700-9.400a8 8 0 0 1 5.800 2.500ZM19.700 19.400a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400Z';
const svg = (r, k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${r}" fill="#d5311f"/><g transform="translate(${32 - 19.75 * k} ${32 - 20.25 * k}) scale(${k})"><path d="${d}" fill="#fff"/></g></svg>`;
writeFileSync('public/icon.svg', svg(12, 1.6));
for (const [f, s, r, k] of [['icon-192', 192, 12, 1.6], ['icon-512', 512, 12, 1.6], ['icon-maskable', 512, 0, 1.2], ['apple-touch-icon', 180, 0, 1.45]]) await sharp(Buffer.from(svg(r, k)), { density: 600 }).resize(s, s).png().toFile(`public/${f}.png`);
