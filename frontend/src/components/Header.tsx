import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { useCart } from '@/context/Cart';
import { useAuth } from '@/context/Auth';
import { useWishlist } from '@/context/Wishlist';
import { useSite, subcategoriesOf } from '@/context/Settings';
import { IconBag, IconChevron, IconClose, IconHeart, IconMenu, IconSearch, IconUser } from './Icons';
import { Modal } from './Modal';
import { cx } from '@/lib/util';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { categoryImage } from '@/config/imageAssets';
import { HERO_SLIDES } from '@/config/heroSlides';
import { ThemeSwitch, ThemeToggle } from './ThemeSwitch';

const GENDERS = [
  { id: 'women', label: 'Women' },
  { id: 'men', label: 'Men' },
  { id: 'kids', label: 'Kids' },
] as const;

const WORDMARK = ['D', 'A', 'T', 'E', 'S'] as const;

/**
 * The DATES crest and wordmark. With `animate` (the store header, the first time the homepage is shown in a page load)
 * it assembles: the gold coin flips in from its back while D-A-T-E-S rise one after another from behind a line under
 * the word, each arriving in gold and cooling to ink, then a gold light sweeps the word (index.css, "Navbar wordmark").
 * Transform, opacity and colour only: every letter already holds its final place, so nothing shifts and the link works
 * from the first frame.
 *
 * With `live` (the store and checkout headers) it keeps moving gently on every page: every 5 seconds the crest turns
 * once like a gold coin (a front and back face with a thin gold edge) with a light glinting across it, then a gold light
 * sweeps across the letters. On hover the coin flips and the letters lift a little.
 * Reduced motion (for example Windows with "Animation effects" off): the assembly is gentler (the coin fades in, the
 * letters rise a short way) and the coin does not turn, but the gold light still sweeps the word every 5 seconds.
 * The moving parts carry `bm` / `bm-fx` so the site-wide reduced-motion rule leaves them to these gentler rules.
 */
export function Logo({ light, animate, live }: { light?: boolean; animate?: boolean; live?: boolean }) {
  const crest = <img src="/brand/dates-badge-64.png" srcSet="/brand/dates-badge-128.webp 2x" alt="" width={34} height={34} className="h-[34px] w-[34px]" />;
  return (
    <span className={cx('wordmark flex items-center gap-2.5', light && 'wordmark-light', animate && 'wm-play', live && 'wm-live')}>
      <span aria-hidden className="wm-crest wm-coin bm">
        <span className="wm-coin-flip">
          <span className="wm-coin-spin">
            {live && <>
              <span className="wm-coin-face wm-coin-back">{crest}</span>
              {[1, 2, 3].map((k) => <span key={k} className="wm-coin-edge" style={{ '--z': `${-k * 0.7}px` } as CSSProperties} />)}
            </>}
            <span className="wm-coin-face wm-coin-front bm-fx">{crest}</span>
          </span>
        </span>
      </span>
      <span className={cx('relative text-[22px] font-semibold tracking-[0.32em]', light ? 'text-white' : 'text-ink')}>
        <span className="sr-only">DATES</span>
        <span aria-hidden className="wm-letters">
          {WORDMARK.map((l, i) => <span key={l} className="wm-l bm" style={{ '--i': i } as CSSProperties}>{l}</span>)}
        </span>
        {/* the sweep's copy of the word is CSS content, so the link's visible text stays "DATES" (matches its name) */}
        {live && <span aria-hidden className="wm-sheen bm" data-text="DATES" />}
      </span>
    </span>
  );
}

/** Set once the wordmark has assembled in this page load (a refresh plays it again; moving between pages does not). */
let wordmarkShown = false;

/**
 * True while the wordmark should assemble: the first time the homepage is shown in this page load (whether the visit
 * starts on the homepage or reaches it later), not again when the visitor comes back to it, and never on other pages.
 * Decided before the first paint when the visit starts on the homepage, so the letters never show and then vanish.
 */
function useWordmarkPlay(pathname: string) {
  const [play, setPlay] = useState(() => {
    if (pathname !== '/' || wordmarkShown) return false;
    wordmarkShown = true;
    return true;
  });
  useEffect(() => {
    if (pathname !== '/' || wordmarkShown) return;
    wordmarkShown = true;
    setPlay(true);
  }, [pathname]);
  return play;
}

export function Header() {
  const { pathname } = useLocation();
  const overHero = pathname === '/';
  const [scrolled, setScrolled] = useState(false);
  const [mega, setMega] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const cart = useCart();
  const wl = useWishlist();
  const { user } = useAuth();
  const { settings, categories } = useSite();
  const closeTimer = useRef<number>(0);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => { setMega(null); setMobile(false); setSearch(false); }, [pathname]);

  const transparent = overHero && !scrolled && !mega;
  // The hero is light beige, so the header keeps dark text even while it is transparent over it.
  const tone = 'text-ink';
  const playMark = useWordmarkPlay(pathname);

  return (
    <>
      {settings.announcement && (
        <div className="bg-ink px-4 py-2 text-center text-[11px] tracking-[0.18em] text-white/90">{settings.announcement}</div>
      )}
      <header
        className={cx('header-in sticky top-0 z-50 transition-colors duration-500', transparent ? 'bg-transparent' : 'border-b border-line/80 bg-ivory/80 shadow-[0_10px_30px_-24px_rgb(var(--shade-rgb)/0.35)] backdrop-blur-xl backdrop-saturate-150', overHero && '-mb-[72px]')}
        onMouseLeave={() => { closeTimer.current = window.setTimeout(() => setMega(null), 120); }}
        onMouseEnter={() => clearTimeout(closeTimer.current)}
      >
        <div className={cx('container-x flex h-[72px] items-center justify-between gap-4', tone)}>
          <div className="flex flex-1 items-center gap-1 lg:gap-4 xl:gap-5 2xl:gap-8">
            <button type="button" className="icon-btn -ml-2 p-2 lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu"><IconMenu /></button>
            {/* colour theme, in the left corner: one round swatch button on phones and tablets, a pill on desktop */}
            <ThemeToggle className="lg:hidden" />
            <ThemeSwitch className="hidden lg:grid" />
            <nav aria-label="Primary" className="hidden lg:block">
              <ul className="flex items-center gap-4 text-[12px] font-medium uppercase tracking-[0.16em] xl:tracking-[0.2em] 2xl:gap-7">
                {GENDERS.map((g) => (
                  <li key={g.id} onMouseEnter={() => setMega(g.id)}>
                    <NavLink to={`/shop/${g.id}`} className="inline-block py-6" onFocus={() => setMega(g.id)}><span className="nav-line">{g.label}</span></NavLink>
                  </li>
                ))}
                <li onMouseEnter={() => setMega(null)}><NavLink to="/collections/new" className="inline-block py-6"><span className="nav-line">New In</span></NavLink></li>
                <li onMouseEnter={() => setMega(null)}><NavLink to="/collections/sale" className="inline-block py-6"><span className="nav-line">Sale</span></NavLink></li>
              </ul>
            </nav>
          </div>
          <Link to="/" aria-label="DATES home" className="shrink-0"><Logo animate={playMark} live /></Link>
          <div className="flex flex-1 items-center justify-end gap-0.5 sm:gap-2">
            <button type="button" className="icon-btn p-2" onClick={() => setSearch(true)} aria-label="Search"><IconSearch /></button>
            <Link to={user ? '/account' : '/login'} className="icon-btn hidden p-2 sm:block" aria-label={user ? 'My account' : 'Sign in'}><IconUser /></Link>
            <Link to="/account/wishlist" className="icon-btn relative hidden p-2 sm:block" aria-label={`Wishlist (${wl.ids.length})`}>
              <IconHeart />
              {wl.ids.length > 0 && <span key={wl.ids.length} className="badge-pop absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-champagne-dark" />}
            </Link>
            <button type="button" className="icon-btn relative p-2" onClick={() => cart.setDrawerOpen(true)} aria-label={`Bag, ${cart.count} items`}>
              <IconBag />
              {cart.count > 0 && <span key={cart.count} className={cx('badge-pop absolute -right-0.5 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-semibold', 'bg-ink text-white')}>{cart.count}</span>}
            </button>
          </div>
        </div>

        {/* desktop mega menu */}
        {mega && (
          <div key={mega} className="menu-in absolute inset-x-0 top-full hidden border-b border-line bg-ivory shadow-[0_24px_40px_-24px_rgb(var(--shade-rgb)/0.25)] lg:block">
            <div className="container-x grid grid-cols-[minmax(9rem,1fr)_minmax(9rem,1fr)_auto] gap-10 py-8">
              <div>
                <p className="kicker mb-5">Shop {GENDERS.find((g) => g.id === mega)?.label}</p>
                <ul className="space-y-3 text-[15px]">
                  <li><Link to={`/shop/${mega}`} className="hover-line">View all</Link></li>
                  {subcategoriesOf(categories, mega).map((c) => (
                    <li key={c.id}><Link to={`/shop/${mega}/${c.slug}`} className="hover-line">{c.name}</Link></li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="kicker mb-5">Highlights</p>
                <ul className="space-y-3 text-[15px]">
                  <li><Link to={`/collections/new?gender=${mega}`} className="hover-line">New arrivals</Link></li>
                  <li><Link to={`/collections/bestsellers?gender=${mega}`} className="hover-line">Best sellers</Link></li>
                  <li><Link to={`/collections/sale?gender=${mega}`} className="hover-line">Sale</Link></li>
                  <li><Link to="/help/size-guide" className="hover-line">Size guide</Link></li>
                </ul>
              </div>
              <MegaCards gender={mega} />
            </div>
          </div>
        )}
      </header>

      {/* mobile navigation */}
      <Modal open={mobile} onClose={() => setMobile(false)} title="Menu" side="left">
        <MobileNav />
      </Modal>

      <SearchOverlay open={search} onClose={() => setSearch(false)} />
    </>
  );
}

function MobileNav() {
  const { categories } = useSite();
  const { user } = useAuth();
  const [open, setOpen] = useState<string | null>('women');
  return (
    <nav aria-label="Mobile" className="px-6 py-4">
      {GENDERS.map((g) => (
        <div key={g.id} className="border-b border-line">
          <button type="button" className="flex w-full items-center justify-between py-4 text-[14px] font-medium uppercase tracking-[0.18em]" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id}>
            {g.label}<IconChevron dir={open === g.id ? 'up' : 'down'} size={16} />
          </button>
          {open === g.id && (
            <ul className="menu-in space-y-3 pb-5 pl-1 text-[15px]">
              <li><Link to={`/shop/${g.id}`}>View all</Link></li>
              {subcategoriesOf(categories, g.id).map((c) => <li key={c.id}><Link to={`/shop/${g.id}/${c.slug}`}>{c.name}</Link></li>)}
            </ul>
          )}
        </div>
      ))}
      <ul className="space-y-4 py-6 text-[15px]">
        <li><Link to="/collections/new">New in</Link></li>
        <li><Link to="/collections/sale">Sale</Link></li>
        <li><Link to="/collections/seasonal">Seasonal edit</Link></li>
        <li><Link to={user ? '/account' : '/login'}>{user ? 'My account' : 'Sign in / Register'}</Link></li>
        <li><Link to="/account/wishlist">Wishlist</Link></li>
        <li><Link to="/help/contact">Help &amp; contact</Link></li>
      </ul>
      <div className="flex items-center justify-between gap-4 border-t border-line py-5">
        <span className="text-[12px] font-medium uppercase tracking-[0.18em] text-smoke">Colour theme</span>
        <ThemeSwitch labels="always" />
      </div>
    </nav>
  );
}

/**
 * The pictures in the desktop mega menu: the collection poster, whole (3:4; its DATES title is part of the picture, so
 * it is never cropped), and the second look of that collection's built-in campaign, linked to the garment it shows.
 */
function MegaCards({ gender }: { gender: string }) {
  const look = HERO_SLIDES.find((c) => c.id === gender)?.looks[1];
  const card = 'group relative block h-[min(340px,calc(100svh-12rem))] overflow-hidden bg-bone shadow-[0_24px_50px_-28px_rgb(var(--shade-rgb)/0.55)]';
  const label = 'absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-white';
  const arrow = <span aria-hidden className="transition-transform duration-200 ease-luxe group-hover:translate-x-1">→</span>;
  const img = 'h-full w-full object-cover transition-transform duration-[900ms] ease-luxe group-hover:scale-[1.03]';
  const shade = <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />;
  return (
    <div className="flex gap-4">
      <Link to={`/shop/${gender}`} className={cx(card, 'aspect-[3/4]')}>
        <ResponsiveImage src={categoryImage(gender).src} alt="" width={864} height={1152} sizes="260px" className={img} />
        {shade}
        <span className={label}>Discover {gender}{arrow}</span>
      </Link>
      {look?.slug && (
        <Link to={`/product/${look.slug}`} className={cx(card, 'aspect-[4/5]')}>
          <ResponsiveImage src={look.image.src} alt="" width={864} height={1080} sizes="280px" style={{ objectPosition: look.image.position }} className={img} />
          {shade}
          <span className={label}><span className="min-w-0"><span className="block text-white/70">Shop the look</span><span className="mt-1 block truncate normal-case tracking-[0.04em] text-[13px] font-medium">{look.name}</span></span>{arrow}</span>
        </Link>
      )}
    </div>
  );
}

function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 30); }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  const suggestions = ['Jeans', 'Hoodies', 'Linen shirt', 'Dresses', 'Kids t-shirts', 'Jackets'];
  return (
    <div className="fade-in bg-lux-ivory fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Search">
      <div className="container-x flex h-[72px] items-center justify-end">
        <button type="button" onClick={onClose} aria-label="Close search" className="p-2"><IconClose /></button>
      </div>
      <div className="container-x max-w-3xl pt-10">
        <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); }} role="search">
          <label htmlFor="site-search" className="eyebrow">Search DATES</label>
          <div className="mt-4 flex items-center gap-4 border-b border-ink pb-3">
            <IconSearch size={26} />
            <input id="site-search" ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="What are you looking for?" className="w-full bg-transparent text-2xl outline-none md:text-4xl display" autoComplete="off" />
          </div>
        </form>
        <p className="eyebrow mt-10">Popular</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {suggestions.map((s) => <Link key={s} to={`/search?q=${encodeURIComponent(s)}`} className="rounded-full border border-ink/15 bg-white/60 px-4 py-2 text-sm transition-colors duration-300 ease-luxe hover:border-ink hover:bg-ink hover:text-paper">{s}</Link>)}
        </div>
      </div>
    </div>
  );
}
