import { headers } from 'next/headers';

/** İçerik kullanıcıdan gelebildiği için "<" kaçırılır; Proxy'nin nonce'ı kullanılır. */
export async function JsonLd({ data }: { data: unknown }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
