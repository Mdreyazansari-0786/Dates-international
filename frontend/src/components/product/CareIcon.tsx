import type { ReactNode } from 'react';
import { cx } from '@/lib/util';

type Kind = 'wash' | 'hand' | 'tumble' | 'bleach' | 'iron' | 'line' | 'clean' | 'sun' | 'hanger' | 'drop' | 'leaf';

const PATHS: Record<Kind, ReactNode> = {
  wash: <><path d="M5 11h22l-2.6 14H7.6L5 11Z" /><path d="M5 11c1.8-1.8 3.7-1.8 5.5 0s3.7 1.8 5.5 0 3.7-1.8 5.5 0 3.7 1.8 5.5 0" /></>,
  hand: <><path d="M5 14h22l-2.2 11H7.2L5 14Z" /><path d="M12.5 14V8.5a1.5 1.5 0 0 1 3 0V13m0-5.5V6.5a1.5 1.5 0 0 1 3 0V13m0-4a1.5 1.5 0 0 1 3 0v5" /></>,
  tumble: <><rect x="6" y="6" width="20" height="20" rx="1.5" /><circle cx="16" cy="16" r="6.5" /></>,
  bleach: <path d="M16 5 28 26H4L16 5Z" />,
  iron: <><path d="M5 23h22c0-5.5-3.6-9-9-9h-7.5" /><path d="M10.5 14 8 19M5 23l3-4" /><circle cx="14" cy="19.5" r=".8" fill="currentColor" /></>,
  line: <><rect x="6" y="6" width="20" height="20" rx="1.5" /><path d="M6 11c4.5 3.5 15.5 3.5 20 0" /></>,
  clean: <><circle cx="16" cy="16" r="10.5" /><path d="M13 20.5V11.5h3.5a3 3 0 0 1 0 6H13" /></>,
  sun: <><circle cx="16" cy="16" r="5" /><path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.1 2.1M22.4 22.4l2.1 2.1M7.5 24.5l2.1-2.1M22.4 9.6l2.1-2.1" /></>,
  hanger: <path d="M13.5 9.5A2.5 2.5 0 1 1 16 12v1.5L4.5 21.5a1 1 0 0 0 .6 1.8h21.8a1 1 0 0 0 .6-1.8L16 13.5" />,
  drop: <path d="M16 5c5 6 7.5 10 7.5 13.5a7.5 7.5 0 0 1-15 0C8.5 15 11 11 16 5Z" />,
  leaf: <><path d="M7 25C7 14 13.5 7 25 7c0 11.5-7 18-18 18Z" /><path d="M7 25 17 15" /></>,
};

/**
 * A laundry-style symbol for one care instruction, picked from its words ("Machine wash cold", "Do not bleach",
 * "Dry flat in shape"…); an instruction that starts with "Do not", "Never", "Avoid" or "Keep away" is crossed out.
 * Decorative only: the instruction's own text is always shown beside it.
 */
export function CareIcon({ text, className }: { text: string; className?: string }) {
  const t = text.toLowerCase();
  const not = /^(do not|don't|never|avoid|keep away)\b/.test(t);
  const kind: Kind = /dry clean|specialist/.test(t) ? 'clean' : /hand wash/.test(t) ? 'hand' : /tumble/.test(t) ? 'tumble'
    : /bleach/.test(t) ? 'bleach' : /\biron|steam/.test(t) ? 'iron' : /line dry|dry flat|dry in shade|hang to dry|drip dry/.test(t) ? 'line'
    : /wash|spot clean/.test(t) ? 'wash' : /heat|sun/.test(t) ? 'sun' : /hanger|store/.test(t) ? 'hanger' : /condition/.test(t) ? 'drop' : 'leaf';
  return (
    <svg viewBox="0 0 32 32" width={30} height={30} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden className={cx('shrink-0', className)}>
      {PATHS[kind]}
      {not && <path d="M5 5l22 22M27 5 5 27" />}
    </svg>
  );
}
