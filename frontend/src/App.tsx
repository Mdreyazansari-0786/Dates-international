import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './context/Auth';
import { CartProvider } from './context/Cart';
import { WishlistProvider } from './context/Wishlist';
import { SiteProvider } from './context/Settings';
import { ToastProvider } from './context/Toast';
import { ThemeProvider } from './context/Theme';
import { Layout, PageLoader } from './components/Layout';
// The homepage is lazy like every other page, so its film and animation code (GSAP) only load on `/`.
// When the visitor lands on `/`, start fetching it straight away instead of after React's first render.
const loadHome = () => import('./pages/Home');
if (typeof location !== 'undefined' && location.pathname === '/') void loadHome();

const Home = lazy(loadHome);
const Shop = lazy(() => import('./pages/Shop'));
const Collection = lazy(() => import('./pages/Collection'));
const Search = lazy(() => import('./pages/Search'));
const Product = lazy(() => import('./pages/Product'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderConfirmation = lazy(() => import('./pages/OrderConfirmation'));
const Login = lazy(() => import('./pages/Login'));
const About = lazy(() => import('./pages/About'));
const Help = lazy(() => import('./pages/help/Help'));
const NotFound = lazy(() => import('./pages/NotFound'));
const AccountLayout = lazy(() => import('./pages/account/AccountLayout'));
const Overview = lazy(() => import('./pages/account/Overview'));
const Orders = lazy(() => import('./pages/account/Orders'));
const OrderDetail = lazy(() => import('./pages/account/OrderDetail'));
const Invoice = lazy(() => import('./pages/account/Invoice'));
const Returns = lazy(() => import('./pages/account/Returns'));
const Wishlist = lazy(() => import('./pages/account/Wishlist'));
const Addresses = lazy(() => import('./pages/account/Addresses'));
const Profile = lazy(() => import('./pages/account/Profile'));
const MyReviews = lazy(() => import('./pages/account/MyReviews'));
const Notifications = lazy(() => import('./pages/account/Notifications'));
const AdminApp = lazy(() => import('./admin/AdminApp'));

export function App() {
  return (
    <ThemeProvider>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <SiteProvider>
            <WishlistProvider>
              <CartProvider>
                <Suspense fallback={<PageLoader />}>
                  <Routes>
                    <Route path="/checkout" element={<Checkout />} />
                    <Route path="/account/orders/:id/invoice" element={<Invoice />} />
                    <Route path="/admin/*" element={<AdminApp />} />
                    <Route element={<Layout />}>
                      <Route index element={<Home />} />
                      <Route path="shop/:gender" element={<Shop />} />
                      <Route path="shop/:gender/:sub" element={<Shop />} />
                      <Route path="collections/:slug" element={<Collection />} />
                      <Route path="search" element={<Search />} />
                      <Route path="product/:slug" element={<Product />} />
                      <Route path="cart" element={<Cart />} />
                      <Route path="order/:id/confirmation" element={<OrderConfirmation />} />
                      <Route path="login" element={<Login />} />
                      <Route path="about" element={<About />} />
                      <Route path="help/:page" element={<Help />} />
                      <Route path="account" element={<AccountLayout />}>
                        <Route index element={<Overview />} />
                        <Route path="orders" element={<Orders />} />
                        <Route path="orders/:id" element={<OrderDetail />} />
                        <Route path="returns" element={<Returns />} />
                        <Route path="wishlist" element={<Wishlist />} />
                        <Route path="addresses" element={<Addresses />} />
                        <Route path="profile" element={<Profile />} />
                        <Route path="reviews" element={<MyReviews />} />
                        <Route path="notifications" element={<Notifications />} />
                      </Route>
                      <Route path="*" element={<NotFound />} />
                    </Route>
                  </Routes>
                </Suspense>
              </CartProvider>
            </WishlistProvider>
          </SiteProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
    </ThemeProvider>
  );
}
