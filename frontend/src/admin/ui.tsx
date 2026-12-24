import { useState, type CSSProperties, type ReactNode } from 'react';
import type { OrderStatus } from '@shared';
import { ORDER_STATUS_LABEL } from '@shared';
import { cx } from '@/lib/util';

/*
 * Shared admin building blocks. Every admin module renders through these, so the look is set here once:
 * white panels with a warm hairline and soft shadow on an ivory page, an Inter/Playfair type pairing, and
 * champagne only as an accent (rules, icons, focus), never as text on light backgrounds.
 * Tables stay plain and dense on purpose (no glass): they are for reading and acting on data.
 */

export function AdminPage({ title, actions, children, subtitle }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="display text-[28px] leading-tight md:text-[32px]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[13px] text-smoke">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, children, className, actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={cx('min-w-0 rounded-xl border border-line bg-paper shadow-[0_1px_2px_rgb(var(--shade-rgb)/0.04),0_16px_36px_-28px_rgb(var(--shade-rgb)/0.3)]', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.18em]"><span aria-hidden className="inline-block h-1.5 w-1.5 rotate-45 bg-champagne" />{title}</h2>
          {actions}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

/** KPI tile: label, one value, optional hint. `tone="dark"` is for the single headline figure on a page. */
export function Stat({ label, value, hint, icon, tone = 'light', style }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode; tone?: 'light' | 'dark'; style?: CSSProperties }) {
  const dark = tone === 'dark';
  return (
    <div style={style} className={cx('lift rise-in group relative overflow-hidden rounded-xl border p-4 sm:p-5', dark ? 'bg-lux-dark border-white/10 text-white' : 'border-line bg-paper')}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-champagne to-transparent opacity-60 transition-opacity duration-300 group-hover:opacity-100" />
      <div className="flex items-start justify-between gap-3">
        <p className={cx('text-[11px] font-medium uppercase tracking-[0.12em] sm:tracking-[0.16em]', dark ? 'text-white/70' : 'text-smoke')}>{label}</p>
        {icon && <span aria-hidden className={cx('hidden h-9 w-9 shrink-0 place-items-center rounded-full sm:grid', dark ? 'bg-white/10 text-champagne' : 'bg-ivory text-bronze ring-1 ring-line')}>{icon}</span>}
      </div>
      <p className="mt-3 text-[22px] font-semibold leading-none tabular-nums sm:text-[26px] md:text-[28px]">{value}</p>
      {hint && <p className={cx('mt-2 text-[12px]', dark ? 'text-white/65' : 'text-smoke')}>{hint}</p>}
    </div>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-paper">
      <table className="w-full min-w-[640px] text-left text-[13px]">
        <thead className="border-b border-line bg-ivory"><tr>{head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-smoke">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line [&>tr]:transition-colors [&>tr:hover]:bg-ivory/70">{children}</tbody>
      </table>
      {empty && (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-smoke">
          <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-ivory ring-1 ring-line"><span className="inline-block h-1.5 w-1.5 rotate-45 bg-champagne" /></span>
          <p>Nothing to show.</p>
        </div>
      )}
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cx('px-4 py-3 align-middle', className)}>{children}</td>;

/* Order status badge: the status words are the label (never colour alone); the tint only groups them. */
const TONE = {
  amber: 'bg-[#fbf1df] text-[#7a4a06] [--dot:#c58a1a]',
  blue: 'bg-[#e9f0fb] text-[#1d4a8f] [--dot:#3b6fc4]',
  gold: 'bg-[#f5eddc] text-[#6e5428] [--dot:#a8823a]',
  green: 'bg-[#e6f2ea] text-[#1f5e3a] [--dot:#2f8a55]',
  red: 'bg-[#f9e6e6] text-[#8f1d1d] [--dot:#c43b3b]',
  grey: 'bg-[#efebe5] text-[#4f4943] [--dot:#8a8178]',
} as const;
const STATUS_TONE: Record<OrderStatus, keyof typeof TONE> = {
  placed: 'amber', payment_confirmed: 'blue', cod_confirmed: 'blue', processing: 'gold', packed: 'gold',
  shipped: 'blue', out_for_delivery: 'blue', delivered: 'green', payment_failed: 'red', cancelled: 'red',
  return_requested: 'amber', return_approved: 'amber', return_picked_up: 'amber', refund_initiated: 'grey', refunded: 'grey', rto: 'red',
};
export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium leading-none', TONE[STATUS_TONE[status] ?? 'grey'])}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--dot)]" />{ORDER_STATUS_LABEL[status] ?? status}
    </span>
  );
}

/** Round a chart maximum up to a clean number (1, 2, 2.5, 5 × 10ⁿ). */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((s) => s * p >= v) ?? 10) * p;
}
// Chart gold: passes the chroma floor (reads as gold, not grey) and 3:1 against the white panel.
const BAR = 'bg-[#a8823a]';

/**
 * Accessible column chart (values in paise or counts). Real data only — renders nothing for empty data.
 * Single series, so no legend: the panel title says what is plotted. Columns ≤ 24 px with 4 px rounded tops on a
 * single baseline, a 2 px gap between neighbours, hairline gridlines at 0 / half / max, a hover tooltip per day
 * (the hit target is the whole column, not just the bar) and a table view of every value.
 */
export function BarChart({ data, format, tickFormat, height = 180 }: { data: { label: string; value: number }[]; format: (v: number) => string; tickFormat?: (v: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <p className="text-[13px] text-smoke">No data for this period.</p>;
  const max = Math.max(...data.map((d) => d.value), 0);
  const top = niceMax(max);
  const tick = tickFormat ?? format;
  const mid = Math.floor((data.length - 1) / 2);
  const peak = data.reduce((a, d) => (d.value > a.value ? d : a), data[0]);
  return (
    <figure>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        {max === 0 && <p className="absolute inset-x-14 top-1/2 -translate-y-1/2 text-center text-[13px] text-smoke">No sales recorded in this period.</p>}
        {(max === 0 ? [0] : [0, top / 2, top]).map((t) => (
          <div key={t} aria-hidden className="absolute left-14 right-0 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -left-14 w-12 -translate-y-1/2 text-right text-[11px] tabular-nums text-smoke">{tick(t)}</span>
          </div>
        ))}
        <div className="absolute inset-y-0 left-14 right-0 flex items-end gap-[2px]" role="img" aria-label={`Column chart of ${data.length} days. Highest: ${peak.label}, ${format(peak.value)}. Full values are in the table below.`}>
          {data.map((d, i) => {
            const pct = (d.value / top) * 100;
            return (
              <div key={d.label} className="relative h-full flex-1" onMouseEnter={() => setHover(i)}>
                <div className={cx('bar-grow absolute inset-x-0 bottom-0 mx-auto max-w-[24px] rounded-t-[4px] transition-colors duration-200', hover === i ? 'bg-espresso' : BAR)}
                  style={{ height: `${pct}%`, minHeight: d.value > 0 ? 2 : 0, '--i': i } as CSSProperties} />
                {hover === i && (
                  <span className={cx('pointer-events-none absolute z-10 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-[11px] text-white shadow-lg', i < 4 ? 'left-0' : i > data.length - 5 ? 'right-0' : 'left-1/2 -translate-x-1/2')}
                    style={{ bottom: `calc(${pct}% + 8px)` }}>
                    <span className="text-white/70">{d.label}</span> · <span className="font-semibold tabular-nums">{format(d.value)}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <figcaption className="ml-14 mt-2 flex justify-between text-[11px] text-smoke">
        <span>{data[0].label}</span><span className="hidden sm:inline">{data[mid].label}</span><span>{data[data.length - 1].label}</span>
      </figcaption>
      <details className="mt-3 text-[12px]">
        <summary className="cursor-pointer select-none text-smoke hover:text-ink">View as table</summary>
        <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-line">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-ivory"><tr><th scope="col" className="px-3 py-2 font-semibold">Date</th><th scope="col" className="px-3 py-2 text-right font-semibold">Value</th></tr></thead>
            <tbody className="divide-y divide-line">{data.map((d) => <tr key={d.label}><td className="px-3 py-1.5">{d.label}</td><td className="px-3 py-1.5 text-right tabular-nums">{format(d.value)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Horizontal bars with the row label on the left and the value at the bar's tip (counts). */
export function HBarChart({ rows }: { rows: { label: string; value: number; hint?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-4">
      {rows.map((r, i) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-4 text-[13px]">
          <span className="truncate" title={r.hint}>{r.label}</span>
          <span className="flex items-center gap-2.5">
            <span className="relative h-3 flex-1">
              <span aria-hidden className={cx('bar-grow-x absolute inset-y-0 left-0 rounded-r-[4px]', BAR)} style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value > 0 ? 3 : 0, '--i': i } as CSSProperties} />
            </span>
            <span className="w-10 shrink-0 text-right font-semibold tabular-nums">{r.value.toLocaleString('en-IN')}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-[12px] text-smoke">{hint}</span>}</label>;
}

export const inputCls = 'field h-10 text-[14px]';
const btnBase = 'inline-flex h-9 items-center justify-center gap-2 px-4 text-[12px] font-semibold uppercase tracking-[0.12em] transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-luxe active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';
export const btn = `${btnBase} border border-ink bg-ink text-white hover:bg-[#1f1a16] hover:shadow-[inset_0_0_0_1px_rgb(var(--gold-rgb)/0.6),0_8px_18px_-10px_rgb(0_0_0/0.5)]`;
export const btnGhost = `${btnBase} border border-line bg-paper hover:border-ink`;
export const btnDanger = `${btnBase} border border-sale bg-paper text-sale hover:bg-sale hover:text-white`;

/** Convert between rupee input strings and integer paise. */
export const toPaise = (rupees: string) => Math.round(Number(rupees.replace(/,/g, '')) * 100);
export const toRupees = (paise: number | null | undefined) => (paise == null ? '' : (paise / 100).toString());
