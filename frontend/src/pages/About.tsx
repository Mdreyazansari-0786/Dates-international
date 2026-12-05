import { Link } from 'react-router';
import { Seo } from '@/components/Seo';
import { Reveal } from '@/components/Reveal';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { SITE_IMAGES } from '@/config/imageAssets';

export default function About() {
  return (
    <>
      <Seo title="Our story" description="DATES is a premium fashion label for men, women and kids, designed in Ludhiana." path="/about" />
      <section className="relative h-[70vh] min-h-[480px] overflow-hidden bg-ink text-white">
        <ResponsiveImage src={SITE_IMAGES.brandStory.src} alt="" sizes="100vw" priority className="absolute inset-0 h-full w-full object-cover opacity-70" />
        <div className="container-x relative flex h-full flex-col justify-end pb-16"><p className="eyebrow !text-champagne">Our story</p><h1 className="display mt-4 max-w-3xl text-5xl md:text-7xl">Made in Ludhiana. Worn everywhere.</h1></div>
      </section>
      <Reveal className="container-x grid gap-12 py-20 md:grid-cols-3">
        {[['Considered design', 'We design fewer, better pieces — modern silhouettes that work across seasons and generations.'], ['Honest materials', 'Cotton, linen and denim chosen for how they feel and how they last, from mills we know.'], ['Close to home', 'Our studio and warehouse sit in India’s knitwear capital, so we can watch quality at every step.']].map(([t, d]) => (
          <div data-reveal key={t}><h2 className="display text-3xl">{t}</h2><p className="mt-4 text-smoke">{d}</p></div>
        ))}
      </Reveal>
      <div className="container-x pb-24 text-center"><Link to="/collections/new" className="btn-dark">Shop new arrivals</Link></div>
    </>
  );
}
