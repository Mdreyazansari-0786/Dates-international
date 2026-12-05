import { IconStar } from './Icons';

export function Stars({ value, size = 14, count }: { value: number; size?: number; count?: number }) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <span className="inline-flex items-center gap-1.5" aria-label={`Rated ${value.toFixed(1)} out of 5${count != null ? ` from ${count} reviews` : ''}`}>
      <span className="inline-flex text-ink">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="relative" style={{ width: size, height: size }}>
            <IconStar size={size} filled={false} className="absolute inset-0 text-neutral-300" />
            {rounded >= i - 0.5 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: rounded >= i ? '100%' : '50%' }}>
                <IconStar size={size} />
              </span>
            )}
          </span>
        ))}
      </span>
      {count != null && <span className="text-[12px] text-smoke">({count})</span>}
    </span>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`} onClick={() => onChange(i)} className="p-0.5">
          <IconStar size={26} filled={i <= value} className={i <= value ? 'text-ink' : 'text-neutral-300'} />
        </button>
      ))}
    </div>
  );
}
