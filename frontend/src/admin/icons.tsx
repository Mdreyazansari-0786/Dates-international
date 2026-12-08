/* Line icons for the admin sidebar and stat tiles (24-unit grid, 1.6 stroke, currentColor). Decorative: the text
   label next to each icon is what screen readers read, so every icon is aria-hidden. */
const P: Record<string, string> = {
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  payments: 'M3 6h18v12H3zM3 10h18M7 15h4',
  shipping: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  returns: 'M9 7 5 11l4 4M5 11h10a4 4 0 0 1 0 8h-3',
  products: 'M3 12 12 3h8v8l-9 9zM16 8h.01',
  categories: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
  media: 'M4 5h16v14H4zM4 15l4-4 5 5 3-3 4 4M15 9h.01',
  inventory: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  coupons: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM10 7v10',
  reviews: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z',
  customers: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6',
  reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  support: 'M4 5h16v11H9l-5 4z',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4',
  store: 'M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0',
  signout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  revenue: 'M7 5h10M7 9h10M7 5h3a4 4 0 0 1 0 8H7l7 6',
  pending: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  delivered: 'M5 12.5l4.5 4.5L19 7.5',
  cancelled: 'M6 6l12 12M18 6 6 18',
  alert: 'M12 4 2.5 20h19zM12 10v4M12 17h.01',
  today: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};
export type AdminIconName = keyof typeof P;

export function AdminIcon({ name, size = 18, className }: { name: AdminIconName | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={P[name] ?? P.dashboard} />
    </svg>
  );
}
