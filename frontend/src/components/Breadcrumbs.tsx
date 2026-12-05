import { Link } from 'react-router';

export function Breadcrumbs({ items }: { items: { name: string; path?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-[12px] text-smoke">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden>/</span>}
            {it.path && i < items.length - 1 ? <Link to={it.path} className="hover:text-ink">{it.name}</Link> : <span aria-current={i === items.length - 1 ? 'page' : undefined} className="text-ink">{it.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
