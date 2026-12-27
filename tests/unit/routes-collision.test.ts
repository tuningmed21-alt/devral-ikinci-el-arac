import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * src/server/api/kit.ts içindeki yönlendirici kuralının birebir kopyasıyla,
 * yeni eklenen bütün route anahtarlarının /me/listings/:id/:action gibi
 * genel yollarla çakışmadığını ve kapsam dışı 09/10 yollarının eklenmediğini doğrular.
 */
function extractRouteKeys(filePath: string): string[] {
  const src = fs.readFileSync(filePath, 'utf8');
  const re = /'(GET|POST|PUT|PATCH|DELETE) (\/[^']+)'\s*:/g;
  const keys: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    keys.push(`${m[1]} ${m[2]}`);
  }
  return keys;
}

function compileMatcher(keys: string[]) {
  const list = keys
    .map((k) => {
      const [method, p] = k.split(' ') as [string, string];
      const params: string[] = [];
      const re = new RegExp(`^${p.replace(/:(\w+)/g, (_, x) => { params.push(x); return '([^/]+)'; })}$`);
      return { key: k, method, params, re };
    })
    .sort((a, b) => a.params.length - b.params.length);

  return (method: string, pathname: string) => {
    for (const r of list) {
      if (r.method === method && r.re.test(pathname)) return r.key;
    }
    return null;
  };
}

test('tüm yeni API yolları benzersizdir ve /me/listings/:id/:action ile çakışmaz', () => {
  const apiDir = path.join(process.cwd(), 'src', 'server', 'api');
  const files = ['auth.ts', 'listings.ts', 'social.ts', 'admin.ts', 'assistant.ts', 'phase1.ts', 'phase2.ts', 'phase3.ts', 'phase4.ts', 'phase5.ts'];
  const allKeys: string[] = [];
  const seen = new Set<string>();

  for (const f of files) {
    for (const k of extractRouteKeys(path.join(apiDir, f))) {
      assert.equal(seen.has(k), false, `Yinelenen route anahtarı: ${k} (${f})`);
      seen.add(k);
      allKeys.push(k);
    }
  }

  const resolve = compileMatcher(allKeys);
  // Yeni literal alt yollar genel :action yolundan önce eşleşmeli
  assert.equal(resolve('POST', '/me/listings/100300001/consistency-check'), 'POST /me/listings/:id/consistency-check');
  assert.equal(resolve('POST', '/me/listings/100300001/improve-preview'), 'POST /me/listings/:id/improve-preview');
  assert.equal(resolve('POST', '/me/listings/100300001/improve-apply'), 'POST /me/listings/:id/improve-apply');
  assert.equal(resolve('POST', '/me/listings/100300001/propose'), 'POST /me/listings/:id/propose');
  assert.equal(resolve('POST', '/me/listings/100300001/deal-stage'), 'POST /me/listings/:id/deal-stage');
  assert.equal(resolve('POST', '/me/listings/100300001/video-jobs'), 'POST /me/listings/:id/video-jobs');
  assert.equal(resolve('GET', '/listings/budget-stretch'), 'GET /listings/budget-stretch');
  assert.equal(resolve('POST', '/listings/photo-match'), 'POST /listings/photo-match');
  // Eski :action yolları bozulmamış olmalı
  assert.equal(resolve('POST', '/me/listings/100300001/durdur'), 'POST /me/listings/:id/:action');
  assert.equal(resolve('POST', '/me/listings/100300001/satildi'), 'POST /me/listings/:id/:action');

  // Kapsam dışı 09 (gezi rotası) ve 10 (gerçek satış fiyatları arşivi) yolları eklenmemiş olmalı
  for (const k of allKeys) {
    assert.ok(!/gezi|rota|sold-archive|real-sales/i.test(k), `Kapsam dışı yol bulundu: ${k}`);
  }
});
