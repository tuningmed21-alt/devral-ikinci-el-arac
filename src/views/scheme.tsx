'use client';
import { PANELS, PANEL_STATES, panelSummary, type PanelMap } from '@/domain/attributes';

/** Taşıtın üstten görünüşü. Ön taraf yukarıda, "sol" sürücünün soludur. */
const SHAPES: Record<string, string> = {
  'on-tampon': 'M52 14Q110-4 168 14L174 34Q110 18 46 34Z', kaput: 'M62 40Q110 26 158 40L152 106Q110 94 68 106Z', tavan: 'M70 142Q110 132 150 142V240Q110 248 70 240Z', bagaj: 'M68 276Q110 288 152 276L158 330Q110 342 62 330Z', 'arka-tampon': 'M46 338Q110 356 174 338L168 358Q110 376 52 358Z',
  'sol-on-camurluk': 'M44 40L56 42 62 106 40 112Q34 74 44 40Z', 'sol-on-kapi': 'M40 118L62 112 64 188 36 188Q36 150 40 118Z', 'sol-arka-kapi': 'M36 194H64V262L40 262Q36 230 36 194Z', 'sol-arka-camurluk': 'M40 268H62L56 330 46 332Q36 302 40 268Z',
};
export function Scheme({ value, onPick }: { value: PanelMap; onPick?: (panel: string) => void }) {
  const cell = (key: string, label: string) => {
    const right = key.startsWith('sag-'); const d = SHAPES[right ? key.replace('sag-', 'sol-') : key]!; const st = value[key]; const text = `${label}: ${PANEL_STATES.find(([s]) => s === st)?.[1] ?? 'belirtilmedi'}`;
    return <path key={key} d={d} className={`p-${st ?? 'yok'}`} {...(right ? { transform: 'matrix(-1 0 0 1 220 0)' } : {})} {...(onPick ? { role: 'button', tabIndex: 0, 'aria-label': text, onClick: () => onPick(key), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(key); } } } : {})}><title>{text}</title></path>;
  };
  return <svg viewBox="0 0 220 374" role={onPick ? 'group' : 'img'} aria-label={onPick ? 'Boya ve değişen şeması, parçaya dokunarak işaretle' : `Boya ve değişen durumu: ${panelSummary(value) ?? 'belirtilmedi'}`}>
    <path d="M70 110Q110 98 150 110L148 136Q110 126 72 136ZM72 246Q110 254 148 246L150 270Q110 282 70 270Z" style={{ fill: 'var(--sea)', opacity: 0.35 }} />{PANELS.map(([k, l]) => cell(k, l))}</svg>;
}
export const SchemeKey = () => <div className="key">{PANEL_STATES.map(([v, l]) => <span key={v}><i className={`i-${v}`} />{l}</span>)}</div>;
