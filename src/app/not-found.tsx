import Link from 'next/link';
import { Empty } from '@/views/ui';
export default function NotFound() { return <div className="wrap sec"><Empty art="tractorunit" title="Bu sayfa burada değil" action={<Link className="btn main" href="/ilanlar">İlanlara bak</Link>}>İlan satılmış veya kaldırılmış olabilir.</Empty></div>; }
