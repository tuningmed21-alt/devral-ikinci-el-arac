import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LegalDoc } from '@/domain/legal';
import { Icon } from './ui';

/** Kendi yazdığımız metinler için küçük bir Markdown okuyucu: başlık, paragraf, liste, tablo, bağlantı, kalın */
function inline(s: string): ReactNode[] {
  return s.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/).map((p, i) => { const a = /^\[([^\]]+)\]\((\/[^)]*)\)$/.exec(p); if (a) return <Link key={i} href={a[2]!}>{a[1]}</Link>; const b = /^\*\*([^*]+)\*\*$/.exec(p); return b ? <b key={i}>{b[1]}</b> : p; });
}
export function Markdown({ text }: { text: string }) {
  return <>{text.trim().split(/\n\n+/).map((b, i) => {
    const l = b.split('\n'); const out: ReactNode[] = []; let rest = l;
    if (l[0]!.startsWith('## ')) { out.push(<h2 key="h">{l[0]!.slice(3)}</h2>); rest = l.slice(1); }
    if (rest[0]?.startsWith('- ')) out.push(<ul key="u">{rest.map((x) => <li key={x}>{inline(x.slice(2))}</li>)}</ul>);
    else if (rest[0]?.startsWith('|')) { const rows = rest.filter((x) => !/^\|[-|]+\|$/.test(x)).map((x) => x.slice(1, -1).split('|').map((c) => c.trim())); const [head, ...body] = rows; out.push(<div className="scroll" key="t"><table>{head!.some(Boolean) ? <thead><tr>{head!.map((c) => <th key={c}>{c}</th>)}</tr></thead> : null}<tbody>{body.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>); }
    else if (rest.length && rest[0]) out.push(<p key="p">{inline(rest.join(' '))}</p>);
    return <div key={i}>{out}</div>;
  })}</>;
}
export const DocView = ({ doc }: { doc: LegalDoc }) => <article className="wrap sec doc">{doc.draft ? <div className="note warn" style={{ marginBottom: 22 }}><Icon n="warn" /><div>Bu metin taslaktır. Yayına alınmadan önce bir avukat tarafından işletmenin durumuna göre düzenlenmeli, köşeli ayraçlar doldurulmalıdır.</div></div> : null}<h1>{doc.title}</h1><Markdown text={doc.body} /></article>;
