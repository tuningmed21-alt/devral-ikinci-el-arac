import type { MetadataRoute } from 'next';
import { SITE_NAME, SITE_TAGLINE } from '@/domain/site';
export default function manifest(): MetadataRoute.Manifest { return { name: `${SITE_NAME}: ${SITE_TAGLINE}`, short_name: SITE_NAME, lang: 'tr', start_url: '/', display: 'standalone', background_color: '#171A1F', theme_color: '#171A1F', icons: [{ src: '/icon-192.png?v=2', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png?v=2', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }; }
