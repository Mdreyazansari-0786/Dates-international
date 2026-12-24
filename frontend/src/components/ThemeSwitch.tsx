import { useRef, type KeyboardEvent } from 'react';
import { THEMES, useTheme, type ThemeName } from '@/context/Theme';
import { cx } from '@/lib/util';

/**
 * The colour-theme switch in the navbar's left corner (context/Theme.tsx).
 *
 * ThemeSwitch: a pill with one option per theme (a swatch and its name) and a light thumb that slides under the
 * active one. It is a radio group: Tab reaches the active option, the arrow keys change it, Enter/Space choose.
 * `labels`: 'always' shows the names, 'wide' only from the xl breakpoint (compact swatches below it).
 *
 * ThemeToggle: the same choice as one round button (phones and tablets, where the header has no room for the pill).
 * Its swatch shows the active theme; pressing it switches to the other one.
 */
export function ThemeSwitch({ labels = 'wide', className }: { labels?: 'always' | 'wide'; className?: string }) {
  const { theme, setTheme } = useTheme();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = THEMES.findIndex((t) => t.id === theme);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (active + step + THEMES.length) % THEMES.length;
    setTheme(THEMES[i].id, refs.current[i]);
    refs.current[i]?.focus();
  };

  return (
    <div role="radiogroup" aria-label="Colour theme" onKeyDown={onKey}
      className={cx('theme-switch relative grid h-9 shrink-0 grid-cols-2 items-center rounded-full border border-line/90 bg-paper/45 p-[3px] backdrop-blur-md', className)}
      style={{ '--tab': active } as React.CSSProperties}>
      <span aria-hidden className="theme-thumb absolute inset-y-[3px] left-[3px] rounded-full bg-paper shadow-[0_4px_12px_-6px_rgb(var(--shade-rgb)/0.45)] ring-1 ring-line/70" />
      {THEMES.map((t, i) => {
        const on = t.id === theme;
        return (
          <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
            aria-label={`${t.label} theme`} title={`${t.label} theme`}
            onClick={(e) => setTheme(t.id, e.currentTarget)}
            className={cx('press relative z-10 flex h-full items-center justify-center gap-2 rounded-full px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] transition-colors duration-300',
              on ? 'text-ink' : 'text-smoke hover:text-ink', labels === 'wide' && 'min-w-[30px] xl:px-3')}>
            <Swatch id={t.id} />
            <span className={cx(labels === 'wide' && 'hidden xl:inline')}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const now = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  const other = THEMES.find((t) => t.id !== theme) ?? THEMES[1];
  return (
    <button type="button" onClick={(e) => setTheme(other.id, e.currentTarget)}
      aria-label={`Colour theme: ${now.label}. Switch to ${other.label}`} title={`${now.label} theme (switch to ${other.label})`}
      className={cx('icon-btn grid h-10 w-10 place-items-center rounded-full', className)}>
      <span className="relative grid h-[22px] w-[22px] place-items-center rounded-full border border-ink/25 bg-paper/60">
        {THEMES.map((t) => (
          <span key={t.id} aria-hidden className={cx('absolute inset-[3px] rounded-full transition-[opacity,transform] duration-300 ease-luxe', t.id === theme ? 'scale-100 opacity-100' : 'scale-75 opacity-0')}
            style={{ background: t.swatch }} />
        ))}
      </span>
    </button>
  );
}

function Swatch({ id }: { id: ThemeName }) {
  const t = THEMES.find((x) => x.id === id)!;
  return <span aria-hidden className="h-3 w-3 shrink-0 rounded-full ring-1 ring-ink/20" style={{ background: t.swatch }} />;
}
