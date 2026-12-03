import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type ChatReply } from '@/lib/api';
import { errorMessage } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { formatINR } from '@shared';
import { IconChat, IconClose, IconArrow } from './Icons';
import { EMAIL_RE } from '@shared';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

type Msg = { from: 'user' | 'bot'; text: string; reply?: ChatReply };
const QUICK = ['Track my order', 'Return policy', 'Shipping times', 'Size help', 'Talk to a person'];

/** Rule-based support assistant (answers come from the supportChat function: live stock, the customer's own orders, policies). */
export function ChatWidget() {
  const [open, setOpen] = useState(false);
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
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close help chat' : 'Open help chat'}
        className="no-print fixed bottom-5 right-5 z-[60] grid h-14 w-14 place-items-center rounded-full bg-ink text-white shadow-xl transition-transform duration-150 ease-luxe hover:scale-105 active:scale-95">
        {open ? <IconClose /> : <IconChat />}
      </button>
      {open && (
        <section aria-label="DATES assistant" className="no-print fixed bottom-24 right-4 z-[60] flex h-[min(560px,calc(100vh-8rem))] w-[min(380px,calc(100vw-2rem))] flex-col border border-line bg-paper shadow-2xl">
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
      <button className="btn-dark btn-sm w-full" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send to support'}</button>
    </form>
  );
}
