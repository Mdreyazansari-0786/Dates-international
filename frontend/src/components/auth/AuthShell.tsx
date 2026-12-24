import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { errorMessage } from '@/lib/errors';
import { cx } from '@/lib/util';
import { useDepthScene } from '@/lib/useDepthScene';
import { Logo } from '@/components/Header';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { Crest3D } from './Crest3D';

/**
 * The shared sign-in design used by BOTH the customer login (/login) and the admin sign-in (/admin/*): the campaign
 * photograph with a short story on the left (desktop), and on the right an ivory glass card over warm beige light with
 * the 3D DATES crest centred on its top edge. On phones and tablets the photograph becomes a soft backdrop under a beige wash.
 *
 * Presentation only. Each page keeps its own forms, Firebase calls, validation and redirects; this component only
 * lays them out. `standalone` is for a page shown outside the store layout (the admin sign-in): it fills the screen,
 * uses a <main> landmark and shows the DATES logo in the photo panel, because there is no store header above it.
 */
export function AuthShell({ photo, story, title, lead, badge, footer, standalone = false, children }: {
  photo: { src: string; position?: string };
  story: { kicker: string; title: string; body: string };
  title: string;
  lead: ReactNode;
  /** Optional small label above the title, e.g. "Admin portal". */
  badge?: ReactNode;
  /** One line under the card: links and the secure-connection note. */
  footer: ReactNode;
  standalone?: boolean;
  children: ReactNode;
}) {
  const scene = useRef<HTMLDivElement>(null);
  useDepthScene(scene);
  const Panel = standalone ? 'main' : 'div';
  return (
    <div ref={scene} className={cx('relative isolate grid bg-beige text-ink lg:grid-cols-[1.1fr_1fr]', standalone ? 'min-h-[100svh]' : 'min-h-[calc(100svh-72px)]')}>
      {/* DATES photograph: the left column on desktop, a soft full-bleed backdrop behind the glass below that */}
      <aside aria-hidden className="absolute inset-0 -z-10 overflow-hidden lg:relative lg:z-auto">
        <div data-depth="-10" className="absolute -inset-5">
          <div className="portal-img h-full w-full">
            <ResponsiveImage src={photo.src} alt="" sizes="(min-width: 1024px) 55vw, 100vw" priority style={{ objectPosition: photo.position }} className="h-full w-full object-cover" />
          </div>
        </div>
        {/* phones/tablets: a beige wash so the glass card reads as part of the beige scene; desktop: espresso shade at the
            top (logo) and bottom (story) only, so the photograph stays warm and clear */}
        <div className="absolute inset-0 bg-beige/80 lg:bg-transparent lg:bg-[linear-gradient(to_bottom,rgb(var(--shade-rgb)/0.45),transparent_22%,transparent_45%,rgb(var(--shade-rgb)/0.88))]" />
        <div className="relative hidden h-full flex-col justify-between p-12 text-white lg:flex xl:p-16">
          {standalone ? <Logo light /> : <span />}
          <div className="max-w-md">
            <p className="rise-in kicker kicker-light" style={{ '--i': 1 } as CSSProperties}>{story.kicker}</p>
            <p className="rise-in display mt-5 text-5xl leading-[1.05] xl:text-[56px]" style={{ '--i': 2 } as CSSProperties}>{story.title}</p>
            <div className="rise-in mt-6 h-px w-24 bg-champagne/70" style={{ '--i': 3 } as CSSProperties} />
            <p className="rise-in mt-6 text-[14px] leading-relaxed text-white/75" style={{ '--i': 4 } as CSSProperties}>{story.body}</p>
          </div>
        </div>
      </aside>

      {/* The card: warm beige light with slow drifting glows; over the photograph on smaller screens it lets some through */}
      <Panel className="grain relative flex items-center justify-center overflow-hidden px-4 pb-10 pt-14 sm:px-10 lg:pb-12 lg:pt-14">
        <div aria-hidden className="bg-lux-beige absolute inset-0 -z-10 opacity-[0.7] lg:opacity-100" />
        <div aria-hidden className="aurora -z-10" />
        <div className="tilt-stage relative w-full max-w-[440px]">
          <div className="relative">
            <div aria-hidden className="pointer-events-none absolute -top-28 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-champagne/15 blur-[90px]" />
            <div data-tilt="3.5" data-calm className="relative">
              <div data-sheen className="glass-smoke glass-in rounded-[24px] px-5 pb-6 pt-[52px] sm:px-9 sm:pb-7 sm:pt-[60px]">
                <div key={title} className="auth-swap text-center">
                  {badge}
                  <h1 className="display text-[28px] leading-[1.15] sm:text-[32px]">{title}</h1>
                  <p className="mt-1 text-[14px] text-smoke">{lead}</p>
                </div>
                {children}
              </div>
              {/* The DATES crest as the card's emblem: centred on its top edge, in front of the glass, so it is always
                  fully visible. It turns gently toward the mouse and moves with the card. */}
              <Crest3D tilt={12} className="crest-in absolute inset-x-0 -top-10 z-10 mx-auto w-20 sm:-top-[46px] sm:w-[92px]" />
            </div>
          </div>
          <div className="rise-in mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-[12px] text-smoke" style={{ '--i': 2 } as CSSProperties}>
            {footer}
          </div>
        </div>
      </Panel>
    </div>
  );
}

/** Small champagne label above the card title (the admin sign-in uses it for "Admin portal"). */
export function AuthBadge({ children }: { children: ReactNode }) {
  return (
    <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-champagne/60 bg-white/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-bronze">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 3 5 6v5c0 4.4 3 8.4 7 10 4-1.6 7-5.6 7-10V6l-7-3Z" /></svg>
      {children}
    </p>
  );
}

/** Error message under a form: a red rule and tint that read on the ivory glass, announced by screen readers. */
export function FormError({ children, className }: { children: ReactNode; className?: string }) {
  return <p role="alert" className={cx('alert-glass', className)}>{children}</p>;
}

/** Password input with a Show / Hide toggle (the input keeps its id, so its label and autofill still work). */
export function PasswordInput({ id, value, onChange, autoComplete, required, describedBy }: {
  id: string; value: string; onChange: (v: string) => void; autoComplete: string; required?: boolean; describedBy?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} className="field-glass pr-20" value={value} onChange={(e) => onChange(e.target.value)} required={required} aria-describedby={describedBy} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls={id} aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-1 right-1 rounded-lg px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-smoke transition-colors hover:text-bronze">
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

export const LockIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

/** Busy flag and error text around one async auth call (the message comes from lib/errors). */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } };
  return { busy, err, setErr, run };
}
