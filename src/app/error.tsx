'use client';
import { Empty } from '@/views/ui';
export default function ErrorPage({ reset }: { reset: () => void }) { return <div className="wrap sec"><Empty art="excavator" title="Bir şey ters gitti" action={<button className="btn main" onClick={reset}>Yeniden dene</button>}>Sorun bizden kaynaklanıyor. Birazdan yeniden dener misin?</Empty></div>; }
