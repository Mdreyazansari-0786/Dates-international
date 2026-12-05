import { Link } from 'react-router';
import { Seo } from '@/components/Seo';

export default function NotFound() {
  return (
    <div className="container-x py-28 text-center">
      <Seo title="Page not found" noindex />
      <p className="eyebrow">404</p>
      <h1 className="display mt-4 text-5xl">We couldn't find that page.</h1>
      <p className="mt-4 text-smoke">It may have moved, or the product may no longer be available.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3"><Link to="/" className="btn-dark">Home</Link><Link to="/collections/new" className="btn-outline">New arrivals</Link></div>
    </div>
  );
}
