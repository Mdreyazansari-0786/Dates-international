import { discountPercent, effectivePrice, formatINR } from '@shared';
import { cx } from '@/lib/util';

export function Price({ p, className, large }: { p: { price: number; salePrice: number | null }; className?: string; large?: boolean }) {
  const off = discountPercent(p);
  return (
    <div className={cx('flex flex-wrap items-baseline gap-x-2.5', large ? 'text-xl' : 'text-[14px]', className)}>
      <span className={cx('font-medium', off > 0 && 'text-sale')}>{formatINR(effectivePrice(p))}</span>
      {off > 0 && (
        <>
          <s className="text-smoke" aria-label={`Was ${formatINR(p.price)}`}>{formatINR(p.price)}</s>
          <span className={cx('font-medium text-sale', large ? 'text-sm' : 'text-[12px]')}>{off}% off</span>
        </>
      )}
    </div>
  );
}
