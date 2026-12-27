import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { currentUser, HttpError, requestInfo } from '../http';
import { env, isAllowedOrigin } from '../env';
import { sql } from '../db';

export type Ctx = { req: Request; url: URL; p: Record<string, string>; body: <T extends z.ZodType>(schema: T) => Promise<z.infer<T>> };
export type Handler = (c: Ctx) => Promise<unknown>;
export type Routes = Record<string, Handler>;

const compiled = new Map<Routes, { method: string; re: RegExp; keys: string[]; fn: Handler }[]>();
function match(routes: Routes, method: string, path: string) {
  let list = compiled.get(routes);
  if (!list) compiled.set(routes, (list = Object.entries(routes).map(([k, fn]) => { const [m, p] = k.split(' ') as [string, string]; const keys: string[] = []; return { method: m, re: new RegExp(`^${p.replace(/:(\w+)/g, (_, x) => { keys.push(x); return '([^/]+)'; })}$`), keys, fn }; }).sort((a, b) => a.keys.length - b.keys.length)));
  for (const r of list) if (r.method === method) { const m = r.re.exec(path); if (m) return { fn: r.fn, p: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)])) }; }
  return null;
}

export async function handle(routes: Routes, req: Request, segments: string[]): Promise<Response> {
  const url = new URL(req.url); const path = `/${segments.join('/')}`; const write = req.method !== 'GET'; let status = 200;
  const sensitiveGet = req.method === 'GET' && ['/auth/google/callback', '/eids/donus', '/me/export', '/admin/export', '/admin/access-log'].includes(path);
  const logAccess = write || sensitiveGet;
  try {
    // Origin yoksa yalnız cross-site fetch metadata'si olmayan istekler geçebilir.
    if (write) {
      const origin = req.headers.get('origin');
      if (origin ? !isAllowedOrigin(origin, req.headers.get('host')) : req.headers.get('sec-fetch-site') === 'cross-site') throw new HttpError(403, 'Bu istek kabul edilmedi.');
    }
    const m = match(routes, req.method, path); if (!m) throw new HttpError(404, 'Böyle bir adres yok.');
    const out = await m.fn({ req, url, p: m.p, body: async (schema) => {
      const raw = await req.json().catch(() => { throw new HttpError(400, 'İstek okunamadı.'); });
      const r = schema.safeParse(raw);
      if (!r.success) { const fields: Record<string, string> = {}; for (const i of r.error.issues) fields[i.path.join('.')] ??= i.message; throw new HttpError(422, Object.values(fields)[0] ?? 'Bilgileri kontrol et.', fields); }
      return r.data;
    } });
    if (out instanceof Response) { status = out.status; return out; }
    return NextResponse.json(out ?? { ok: true }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    if (e instanceof HttpError) { status = e.status; return NextResponse.json({ error: e.message, fields: e.fields }, { status, headers: { 'cache-control': 'no-store' } }); }
    status = 500; console.error(req.method, path, e);
    return NextResponse.json({ error: 'Beklenmeyen bir sorun oluştu. Biraz sonra yeniden dene.' }, { status });
  } finally {
    if (logAccess) try { const { ip, port } = await requestInfo(); const u = await currentUser().catch(() => null); await sql`INSERT INTO access_log (ip, port, method, path, status, user_id) VALUES (${ip}, ${port}, ${req.method}, ${`/api${path}`.slice(0, 200)}, ${status}, ${u?.id ?? null})`; } catch (e) { console.error('Kayıt yazılamadı', e); }
  }
}

export const t = {
  text: (min: number, max: number, name: string) => z.string({ error: `${name} yazılmalı.` }).trim().min(min, min > 1 ? `${name} en az ${min} karakter olmalı.` : `${name} yazılmalı.`).max(max, `${name} en fazla ${max} karakter olabilir.`),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email('Geçerli bir e-posta adresi yaz.')),
  password: z.string().min(10, 'Şifre en az 10 karakter olmalı.').max(200).refine((p) => !/^(.)\1+$/.test(p) && !/^(1234567890|sifre12345|password)/i.test(p), 'Daha zor tahmin edilir bir şifre seç.'),
  id: z.coerce.number().int().positive(),
};
export { z, env, HttpError };
