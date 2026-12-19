import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { StoreProvider } from './lib/store';
import { CartProvider } from './lib/cart';
import { ToastProvider } from './components/Toast';
import Layout from './components/Layout';
import Home from './pages/Home';
import Shop from './pages/Shop';
import Product from './pages/Product';
import Bag from './pages/Bag';
import Checkout from './pages/Checkout';
import Track from './pages/Track';
import { Confirmation, PayLink } from './pages/Order';
import { Policy, About, Faqs, Contact, NotFound } from './pages/Content';
import { Spinner } from './components/bits';
import { configured } from './lib/supabase';
import { PREVIEW } from './lib/preview-flag';

const Admin = PREVIEW ? null : lazy(() => import('./admin/AdminApp'));

function PreviewAdmin() {
  return <div className="wrap section narrow"><h1>Admin dashboard</h1><div className="alert info">The admin dashboard saves to your own database, so it is not part of this storefront prototype. It becomes available as soon as the site is connected to Supabase (README, section 2).</div><a className="btn" href="#" onClick={(e) => { e.preventDefault(); history.back(); }}>Go back</a></div>;
}

function Setup() {
  return <div className="wrap section narrow"><h1>Almost there</h1><div className="alert warn">The site isn't connected to Supabase yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in your Netlify environment variables (see README.md) and redeploy.</div></div>;
}

export default function App() {
  if (!configured && !PREVIEW) return <Setup />;
  return (
    <ToastProvider>
      <Routes>
        <Route path="/admin/*" element={PREVIEW ? <PreviewAdmin /> : <Suspense fallback={<Spinner />}><Admin /></Suspense>} />
        <Route element={<StoreProvider><CartProvider><Layout /></CartProvider></StoreProvider>}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="category/:slug" element={<Shop mode="category" />} />
          <Route path="sale" element={<Shop mode="sale" />} />
          <Route path="product/:slug" element={<Product />} />
          <Route path="bag" element={<Bag />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="order/confirmation" element={<Confirmation />} />
          <Route path="pay/:order" element={<PayLink />} />
          <Route path="track" element={<Track />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          <Route path="faqs" element={<Faqs />} />
          <Route path="delivery-and-pickup" element={<Policy k="policy_delivery" />} />
          <Route path="returns-and-refunds" element={<Policy k="policy_returns" />} />
          <Route path="privacy-policy" element={<Policy k="policy_privacy" />} />
          <Route path="terms-and-conditions" element={<Policy k="policy_terms" />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
