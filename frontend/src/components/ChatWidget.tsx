import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type ChatReply } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/context/Auth';
import { formatINR } from '@shared';
import { IconChat, IconClose, IconArrow } from './Icons';
import { EMAIL_RE } from '@shared';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { afterLoad } from '@/lib/idle';

type Msg = { from: 'user' | 'bot'; text: string; reply?: ChatReply };
const QUICK = ['Track my order', 'Return policy', 'Shipping times', 'Size help', 'Talk to a person'];

const OPEN_EVENT = 'dates:open-chat';
/** Opens the help chat from anywhere (footer link, help pages), so it is always reachable even while the floating button is tucked away. */
export const openChat = () => window.dispatchEvent(new Event(OPEN_EVENT));

// Anything a customer can press or type into. The floating button must never sit on top of one of these.
const CONTROL = 'a[href],button,input,select,textarea,summary,label,[role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="radio"],[role="switch"],[tabindex]:not([tabindex="-1"])';

/**
 * True when the button's spot (plus an 8 px margin) would cover a control. Large controls such as a whole
 * product photo link only count when a real share of them (20 %) would be hidden: the rest stays usable.
 * Compares the spot with the box of every control on the page (a few hundred at most), so even a thin
 * text link that only grazes the corner is caught.
 */
function spotIsBusy(spot: DOMRect, ignore: (Element | null)[]): boolean {
  const pad = 8;
  const l = spot.left - pad, t = spot.top - pad, r = spot.right + pad, b = spot.bottom + pad;
  const area = (r - l) * (b - t);
  for (const el of document.querySelectorAll(CONTROL)) {
    const box = el.getBoundingClientRect();
    if (box.right <= l || box.left >= r || box.bottom <= t || box.top >= b || box.width < 2 || box.height < 2) continue;
    if (ignore.some((n) => n?.contains(el))) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.opacity === '0' || st.pointerEvents === 'none') continue;
    const ox = Math.min(box.right, r) - Math.max(box.left, l);
    const oy = Math.min(box.bottom, b) - Math.max(box.top, t);
    const size = box.width * box.height;
    if (size < area * 4 || (ox * oy) / size > 0.2) return true;
  }
  return false;
}

/**
 * Keeps the floating button off page controls: while its corner would cover a button, link or form field
 * it slides out of the way, and it comes back once the spot has been clear for a moment. It never hides
 * while the chat is open or while the button has keyboard focus.
 */
function useTuckAway(open: boolean) {
  const slot = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [tucked, setTucked] = useState(true); // start tucked; the first check decides
  // Nothing to check while the page is still loading: the button appears once it has loaded (or on first interaction).
  const [started, setStarted] = useState(false);
  useEffect(() => afterLoad(() => setStarted(true), 500), []);
  useEffect(() => {
    if (!started) return;
    let frame = 0;
    let clearSince = 0;
    const check = () => {
      frame = 0;
      const s = slot.current;
      if (!s) return;
      const focused = button.current != null && button.current === document.activeElement;
      if (open || focused) { clearSince = 0; setTucked(false); return; }
      if (spotIsBusy(s.getBoundingClientRect(), [s, button.current, panel.current])) { clearSince = 0; setTucked(true); return; }
      const now = performance.now();
      if (!clearSince) clearSince = now;
      if (now - clearSince >= 250) setTucked(false);
      else frame = requestAnimationFrame(check);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    schedule();
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule);
    // Content also moves without scrolling (pages loading, menus, banners), so look again twice a second.
    const timer = setInterval(() => { if (!document.hidden) schedule(); }, 500);
    return () => { removeEventListener('scroll', schedule); removeEventListener('resize', schedule); clearInterval(timer); if (frame) cancelAnimationFrame(frame); };
  }, [open, started]);
  return { slot, button, panel, tucked: tucked && !open };
}

// Distance from the screen edges, clear of the iPhone home indicator and notches.
const EDGE = 'right-[max(1rem,calc(env(safe-area-inset-right)+0.75rem))] bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] md:right-6 md:bottom-6';
const SIZE = 'h-[52px] w-[52px] md:h-14 md:w-14';

/** Rule-based support assistant (answers come from the supportChat function: live stock, the customer's own orders, policies). */
export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const { slot, button, panel, tucked } = useTuckAway(open);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    addEventListener(OPEN_EVENT, onOpen);
    return () => removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'bot', text: 'Hi, I am the DATES assistant. Ask me about products, sizes, your order, shipping or returns.' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }); }, [msgs, handoff]);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setInput('');
    setMsgs((m) => [...m, { from: 'user', text: t }]);
    setBusy(true);
    try {
      const reply = await api.supportChat({ message: t });
      setMsgs((m) => [...m, { from: 'bot', text: reply.text, reply }]);
      if (reply.actions?.some((a) => a.value === 'contact')) setHandoff(true);
    } catch (e) {
      setMsgs((m) => [...m, { from: 'bot', text: errorMessage(e) }]);
    } finally { setBusy(false); }
  };

  return (
    <>
      {/* Fixed, invisible marker of the button's home spot: what lies under it decides whether the button shows. */}
      <div ref={slot} aria-hidden className={`pointer-events-none fixed ${EDGE} ${SIZE}`} />
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close help chat' : 'Open help chat'}
        inert={tucked} data-tucked={tucked ? 'true' : 'false'}
        className={`no-print fixed ${EDGE} ${SIZE} z-[60] grid place-items-center rounded-full bg-ink text-white shadow-[0_12px_28px_-10px_rgb(0_0_0/0.55)] ring-1 ring-champagne/70 ring-offset-2 ring-offset-transparent transition-[transform,opacity] duration-200 ease-luxe motion-reduce:transition-opacity ${tucked ? 'pointer-events-none translate-x-[calc(100%+2rem)] opacity-0 motion-reduce:translate-x-0' : 'opacity-100 hover:scale-105 active:scale-95'}`}>
        {open ? <IconClose /> : <IconChat />}
      </button>
      {open && (
        <section ref={panel} aria-label="DATES assistant" className="panel-in no-print fixed bottom-[calc(max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))+64px)] right-4 z-[60] flex h-[min(560px,calc(100dvh-8rem))] w-[min(380px,calc(100vw-2rem))] flex-col border border-line bg-paper shadow-2xl md:bottom-[5.5rem] md:right-6">
          <header className="flex items-center gap-3 border-b border-line px-5 py-4">
            <img src="/brand/dates-badge-64.png" alt="" className="h-8 w-8" />
            <div><p className="text-[12px] font-semibold uppercase tracking-[0.2em]">DATES Assistant</p><p className="text-[11px] text-smoke">Automated help · a person can follow up</p></div>
          </header>
          <div ref={list} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-[14px]" aria-live="polite">
            {msgs.map((m, i) => (
              <div key={i} className={m.from === 'user' ? 'flex justify-end' : ''}>
                <div className={m.from === 'user' ? 'max-w-[85%] bg-ink px-4 py-2.5 text-white' : 'max-w-[92%] bg-bone px-4 py-2.5'}>
                  <p className="whitespace-pre-line leading-relaxed">{m.text}</p>
                  {m.reply?.products && (
                    <ul className="mt-3 space-y-2">
                      {m.reply.products.map((p) => (
                        <li key={p.slug}><Link to={`/product/${p.slug}`} onClick={() => setOpen(false)} className="flex items-center gap-3 bg-paper p-2 hover:outline hover:outline-1">
                          <ResponsiveImage src={p.image} alt="" sizes="44px" className="h-14 w-11 object-cover" />
                          <span className="flex-1 text-[13px]"><span className="block font-medium">{p.name}</span><span className="text-smoke">{formatINR(p.price)} · {p.sizes.length ? `In stock: ${p.sizes.join(', ')}` : 'Out of stock'}</span></span>
                        </Link></li>
                      ))}
                    </ul>
                  )}
                  {m.reply?.orders && (
                    <ul className="mt-3 space-y-2">
                      {m.reply.orders.map((o) => <li key={o.id}><Link to={`/account/orders/${o.id}`} onClick={() => setOpen(false)} className="block bg-paper p-2.5 text-[13px] hover:outline hover:outline-1"><b>{o.orderNumber}</b> · {o.label}</Link></li>)}
                    </ul>
                  )}
                  {m.reply?.actions && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {m.reply.actions.filter((a) => a.value !== 'contact').map((a) => (
                        <button key={a.value} type="button" onClick={() => { if (a.value.startsWith('/')) { setOpen(false); nav(a.value); } else void send(a.value); }}
                          className="border border-ink/20 bg-paper px-3 py-1.5 text-[12px] hover:border-ink">{a.label}</button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <p className="text-[13px] text-smoke">Typing…</p>}
            {handoff && <Handoff transcript={msgs} onDone={() => setHandoff(false)} />}
          </div>
          {msgs.length < 2 && (
            <div className="hide-scrollbar flex gap-2 overflow-x-auto px-4 pb-3">
              {QUICK.map((q) => <button key={q} type="button" onClick={() => void send(q)} className="shrink-0 border border-line px-3 py-1.5 text-[12px] hover:border-ink">{q}</button>)}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex border-t border-line">
            <label htmlFor="chat-in" className="sr-only">Message</label>
            <input id="chat-in" value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} placeholder="Type your question…" className="h-14 flex-1 px-4 text-[14px] outline-none" />
            <button type="submit" disabled={busy || !input.trim()} className="px-4 disabled:opacity-30" aria-label="Send"><IconArrow /></button>
          </form>
        </section>
      )}
    </>
  );
}

function Handoff({ transcript, onDone }: { transcript: Msg[]; onDone: () => void }) {
  const { user, profile } = useAuth();
  const [name, setName] = useState(profile?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState('');
  if (state === 'done') return <p className="bg-bone px-4 py-3 text-[13px]">Thanks — our team has your message (ref {ref}) and will email you within one working day.</p>;
  return (
    <form className="space-y-2 border border-line p-3" onSubmit={async (e) => {
      e.preventDefault(); setErr('');
      if (name.trim().length < 2 || !EMAIL_RE.test(email.trim()) || message.trim().length < 5) return setErr('Please add your name, a valid email and a short message.');
      setState('busy');
      try {
        const r = await api.contactSupport({ name: name.trim(), email: email.trim(), message: message.trim(), transcript: transcript.slice(-20).map((m) => ({ from: m.from, text: m.text.slice(0, 2000) })) });
        setRef(r.reference); setState('done'); setTimeout(onDone, 8000);
      } catch (e2) { setErr(errorMessage(e2)); setState('idle'); }
    }}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.18em]">Message our team</p>
      <input className="field h-10 text-[13px]" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
      <input className="field h-10 text-[13px]" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
      <textarea className="field-area text-[13px]" rows={3} placeholder="How can we help?" value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message" />
      {err && <p className="text-[12px] text-sale">{err}</p>}
      <button className="btn-dark btn-sm w-full" disabled={state === 'busy'} aria-busy={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send to support'}</button>
    </form>
  );
}
