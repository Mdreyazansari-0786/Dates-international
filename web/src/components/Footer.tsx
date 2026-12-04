import { Link } from 'react-router';
import { Logo } from './Header';
import { useSite } from '@/context/Settings';
import { IconInstagram, IconFacebook, IconYoutube } from './Icons';
import { CookieSettingsLink } from './ConsentBanner';
import { openChat } from './ChatWidget';

export function Footer() {
  const { settings } = useSite();
  const cols = [
    { title: 'Shop', links: [['Women', '/shop/women'], ['Men', '/shop/men'], ['Kids', '/shop/kids'], ['New arrivals', '/collections/new'], ['Best sellers', '/collections/bestsellers'], ['Sale', '/collections/sale']] },
    { title: 'Help', links: [['Track your order', '/account/orders'], ['Shipping & delivery', '/help/shipping'], ['Returns & refunds', '/help/returns'], ['Size guide', '/help/size-guide'], ['FAQ', '/help/faq'], ['Contact us', '/help/contact']] },
    { title: 'DATES', links: [['Our story', '/about'], ['My account', '/account'], ['Wishlist', '/account/wishlist'], ['Privacy policy', '/help/privacy'], ['Terms of service', '/help/terms']] },
  ];
  return (
    <footer className="bg-ink text-white">
      <div className="container-x grid gap-14 py-20 lg:grid-cols-[1.3fr_2fr]">
        <div className="space-y-6">
          <Logo light />
          <p className="max-w-sm text-[14px] leading-relaxed text-white/65">Premium, modern fashion for men, women and kids. Designed in Ludhiana, made for everywhere.</p>
          <div className="space-y-1 text-[13px] text-white/65">
            <p><a className="hover:text-white" href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a></p>
            <p>{settings.supportPhone}</p>
          </div>
          {/* Only profiles the store has entered in Admin → Content are shown; no placeholder links. */}
          {(() => {
            const links = ([['instagram', 'Instagram', IconInstagram], ['facebook', 'Facebook', IconFacebook], ['youtube', 'YouTube', IconYoutube]] as const)
              .filter(([k]) => /^https:\/\//.test(settings.social?.[k] ?? ''));
            return links.length ? (
              <div className="flex gap-4">
                {links.map(([k, label, Icon]) => <a key={k} href={settings.social[k]} target="_blank" rel="noreferrer noopener" aria-label={`DATES on ${label}`} className="inline-flex text-white/80 hover:text-white"><Icon size={22} /></a>)}
              </div>
            ) : null;
          })()}
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {cols.map((c) => (
            <div key={c.title}>
              <p className="mb-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-champagne">{c.title}</p>
              <ul className="space-y-3 text-[14px] text-white/75">
                {c.links.map(([label, href]) => <li key={href}><Link to={href} className="hover:text-white">{label}</Link></li>)}
                {c.title === 'Help' && <li><button type="button" onClick={openChat} className="text-left hover:text-white">Chat with us</button></li>}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col gap-3 py-6 text-[12px] text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} DATES. All rights reserved. <CookieSettingsLink className="ml-3 underline hover:text-white" /></p>
          <p>Secure payments by Razorpay · UPI · Cards · Net banking · Cash on Delivery</p>
        </div>
      </div>
    </footer>
  );
}
