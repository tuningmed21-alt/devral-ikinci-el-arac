import { env } from '@/server/env';
import { runJobs } from '@/server/jobs';
import { safeEqual } from '@/server/security';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
/** vercel.json'daki zamanlayıcı çağırır; başka bir zamanlayıcı da aynı başlıkla çağırabilir. */
export async function GET(req: Request) {
  if (!env.cronSecret || !safeEqual(req.headers.get('authorization') ?? '', `Bearer ${env.cronSecret}`)) return new Response('Yetkisiz', { status: 401 });
  return Response.json(await runJobs());
}
