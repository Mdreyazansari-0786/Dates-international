import type { ReactNode } from 'react';
import { cx } from '@/lib/util';

export function AdminPage({ title, actions, children, subtitle }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-[13px] text-smoke">{subtitle}</p>}</div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, children, className, actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={cx('border border-line bg-paper', className)}>
      {title && <div className="flex items-center justify-between border-b border-line px-4 py-3"><h2 className="text-[12px] font-semibold uppercase tracking-[0.16em]">{title}</h2>{actions}</div>}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return <div className="border border-line bg-paper p-4"><p className="text-[11px] uppercase tracking-[0.16em] text-smoke">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>{hint && <p className="mt-1 text-[12px] text-smoke">{hint}</p>}</div>;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto border border-line bg-paper">
      <table className="w-full min-w-[640px] text-left text-[13px]">
        <thead className="bg-bone"><tr>{head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-smoke">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-smoke">Nothing to show.</p>}
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cx('px-3 py-2.5 align-middle', className)}>{children}</td>;

/** Accessible bar chart (values in paise or counts). Real data only — renders nothing for empty data. */
export function BarChart({ data, format, height = 160 }: { data: { label: string; value: number }[]; format: (v: number) => string; height?: number }) {
  if (!data.length) return <p className="text-[13px] text-smoke">No data for this period.</p>;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <figure>
      <div className="flex items-end gap-[3px]" style={{ height }} role="img" aria-label={`Bar chart, peak ${format(max)}`}>
        {data.map((d) => (
          <div key={d.label} className="group relative flex-1" style={{ height: '100%' }}>
            <div className="absolute bottom-0 w-full bg-ink transition-colors group-hover:bg-champagne-dark" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value > 0 ? 2 : 0 }} />
            <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap bg-ink px-2 py-1 text-[11px] text-white group-hover:block">{d.label}: {format(d.value)}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between text-[11px] text-smoke"><span>{data[0].label}</span><span>{data[data.length - 1].label}</span></figcaption>
    </figure>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-[12px] text-smoke">{hint}</span>}</label>;
}

export const inputCls = 'field h-10 text-[14px]';
export const btn = 'inline-flex h-9 items-center justify-center gap-2 border border-ink bg-ink px-4 text-[12px] font-semibold uppercase tracking-[0.12em] text-white hover:bg-neutral-800 disabled:opacity-40';
export const btnGhost = 'inline-flex h-9 items-center justify-center gap-2 border border-line bg-paper px-4 text-[12px] font-semibold uppercase tracking-[0.12em] hover:border-ink disabled:opacity-40';
export const btnDanger = 'inline-flex h-9 items-center justify-center gap-2 border border-sale px-4 text-[12px] font-semibold uppercase tracking-[0.12em] text-sale hover:bg-sale hover:text-white disabled:opacity-40';

/** Convert between rupee input strings and integer paise. */
export const toPaise = (rupees: string) => Math.round(Number(rupees.replace(/,/g, '')) * 100);
export const toRupees = (paise: number | null | undefined) => (paise == null ? '' : (paise / 100).toString());
