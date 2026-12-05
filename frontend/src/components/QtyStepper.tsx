import { IconMinus, IconPlus } from './Icons';

export function QtyStepper({ value, onChange, max = 10, small }: { value: number; onChange: (v: number) => void; max?: number; small?: boolean }) {
  const h = small ? 'h-9' : 'h-12';
  return (
    <div className={`inline-flex items-center border border-line ${h}`}>
      <button type="button" className={`grid ${h} w-9 place-items-center disabled:opacity-30`} onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Decrease quantity"><IconMinus size={14} /></button>
      <span className="w-8 text-center text-sm tabular-nums" aria-live="polite" aria-label={`Quantity ${value}`}>{value}</span>
      <button type="button" className={`grid ${h} w-9 place-items-center disabled:opacity-30`} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Increase quantity"><IconPlus size={14} /></button>
    </div>
  );
}
