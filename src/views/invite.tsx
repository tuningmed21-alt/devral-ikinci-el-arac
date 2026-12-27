'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getCategory } from '@/domain/categories';
import { provinceName } from '@/domain/geo';
import { formatPrice, nf } from '@/domain/text';
import { api } from '@/client/api';
import { useStore } from '@/client/store';
import type { InvitePrefill } from '@/client/types';
import { Icon, Mark, Note } from './ui';

export function InviteView({ token }: { token: string }) {
  const s = useStore();
  const [d, setD] = useState<{ contactName: string; prefill: InvitePrefill; status: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  useEffect(() => { api.invite(token).then(setD, (e) => setErr((e as Error).message)); }, [token]);
  const next = `/ilan-ver?davet=${encodeURIComponent(token)}`;
  const f = d?.prefill ?? {};
  const cat = f.category ? getCategory(f.category) : null;
  const vehicle = [f.year, f.brandName, f.seriesName].filter(Boolean).join(' ') || cat?.name;

  return (
    <div className="wrap">
      <div className="narrow">
        <div className="auth-card stack" style={{ gap: 18 }}>
          <span style={{ width: 60, height: 60 }}><Mark /></span>
          {err ? <Note kind="bad" icon="warn">{err}</Note> : !d ? <span className="loading-pulse" role="status">Yükleniyor…</span> : declined || d.status === 'reddetti' ? (
            <>
              <h1 style={{ fontSize: 28 }}>Teşekkürler</h1>
              <p className="soft">Talebini aldık, seninle bu konuda tekrar iletişime geçmeyeceğiz.</p>
              <Link className="btn line" href="/">Ana sayfaya dön</Link>
            </>
          ) : d.status === 'yayinlandi' ? (
            <>
              <h1 style={{ fontSize: 28 }}>İlanın zaten yayında</h1>
              <Link className="btn main" href="/hesabim">İlanlarıma git</Link>
            </>
          ) : (
            <>
              <div>
                <span className="eyebrow">Ücretsiz İlan Daveti</span>
                <h1 style={{ fontSize: 'clamp(26px, 3.2vw, 34px)' }}>Merhaba{d.contactName ? ` ${d.contactName}` : ''},</h1>
                <p className="soft" style={{ marginTop: 8 }}>Satışta olan {vehicle ? <b>{vehicle}</b> : 'taşıtın'} için NeyeBinsem.com’da da <b>tamamen ücretsiz</b> ilan açabilirsin. Şu anda komisyon, paket veya gizli ücret yoktur; ileride ücretli hizmet olursa önceden ayrıca açıklanır.</p>
              </div>
              {cat ? (
                <ul className="ticks">
                  {f.price ? <li><Icon n="check" className="y" />Fiyat: {formatPrice(f.price)}</li> : null}
                  {f.usage ? <li><Icon n="check" className="y" />{nf.format(f.usage)} {cat.usage}</li> : null}
                  {f.city ? <li><Icon n="check" className="y" />{f.district ? `${f.district}, ` : ''}{provinceName(f.city)}</li> : null}
                  <li><Icon n="check" className="y" />Bilgiler önceden dolduruldu, sen kontrol edip fotoğraflarını eklersin</li>
                </ul>
              ) : null}
              <Note kind="ok" icon="shield">İlan yalnız senin onayınla ve senin hesabınla yayınlanır. İstediğin an tek tıkla kaldırabilirsin.</Note>
              <p className="small soft">Davet ve ön doldurma bilgileri ilan davetini iletmek için kullanılır. Ayrıntılar <Link className="link" href="/sayfa/aydinlatma-metni" target="_blank">KVKK aydınlatma metninde</Link>.</p>
              {s.user ? (
                <Link className="btn main block" href={next}><Icon n="plus" />İlanımı ücretsiz yayınla</Link>
              ) : (
                <>
                  <a className="btn-google" href={`/api/auth/google?devam=${encodeURIComponent(next)}`}><span>Google ile devam et</span></a>
                  <Link className="btn main block" href={`/giris?devam=${encodeURIComponent(next)}`}>E-posta ile devam et</Link>
                </>
              )}
              <button className="link" onClick={() => void s.run(async () => { await api.declineInvite(token); setDeclined(true); })}>İlgilenmiyorum, bir daha yazmayın</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
