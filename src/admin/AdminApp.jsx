import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import { db, ConfirmProvider } from './ui';
import { useSeo } from '../lib/seo';
import Overview from './Overview';
import Products, { ProductEditor } from './Products';
import Inventory from './Inventory';
import Orders, { OrderDetail } from './Orders';
import ManualSales from './ManualSales';
import Promotions from './Promotions';
import Delivery from './Delivery';
import Reports from './Reports';
import Content from './Content';
import Settings from './Settings';
import '../styles.css';

const NAV = [['', 'Overview'], ['products', 'Products'], ['inventory', 'Inventory'], ['orders', 'Orders'], ['manual-sales', 'Manual sales'], ['promotions', 'Sales & promotions'], ['delivery', 'Delivery & pickup'], ['reports', 'Sales reports'], ['content', 'Website content'], ['settings', 'Store settings']];

function Login() {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setBusy(true); setErr(null); const { error } = await db.auth.signInWithPassword({ email, password: pw }); if (error) setErr('Incorrect email or password.'); setBusy(false); };
  return <form className="login" onSubmit={go}><img src="/logo-black-full.png" alt="Tyrem Beauty" style={{ height: 110, margin: '0 auto 20px' }} /><h1 style={{ fontSize: '1.8rem', textAlign: 'center' }}>Admin sign in</h1>
    {err && <div className="alert err" role="alert">{err}</div>}
    <div className="field"><label className="f" htmlFor="e">Email</label><input id="e" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
    <div className="field"><label className="f" htmlFor="p">Password</label><input id="p" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></div>
    <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form>;
}

export default function AdminApp() {
  useSeo({ title: 'Admin', noindex: true });
  const [session, setSession] = useState(undefined), [isAdmin, setIsAdmin] = useState(null), [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { db.auth.getSession().then(({ data }) => setSession(data.session)); const { data } = db.auth.onAuthStateChange((_e, s) => setSession(s)); return () => data.subscription.unsubscribe(); }, []);
  useEffect(() => {
    if (!session) { setIsAdmin(null); return; }
    db.from('admin_users').select('user_id').eq('user_id', session.user.id).maybeSingle().then(({ data }) => setIsAdmin(!!data));   // server-side RLS decides what this user can do regardless
  }, [session?.user?.id]);
  useEffect(() => setOpen(false), [loc.pathname]);

  if (session === undefined) return <div className="loading"><span className="spinner" /></div>;
  if (!session) return <Login />;
  if (isAdmin === null) return <div className="loading"><span className="spinner" /></div>;
  if (!isAdmin) return <div className="login"><div className="alert err">This account does not have admin access.</div><button className="btn ghost" onClick={() => db.auth.signOut()}>Sign out</button></div>;

  return (
    <ConfirmProvider>
      <div className="adm">
        {open && <div className="adm-scrim" onClick={() => setOpen(false)} />}
        <aside className={`adm-side${open ? ' open' : ''}`}><img src="/logo-white-wordmark.png" alt="Tyrem Beauty" />
          <nav aria-label="Admin">{NAV.map(([to, l]) => <NavLink key={to} to={`/admin/${to}`} end={to === ''} className={({ isActive }) => (isActive ? 'active' : '')}>{l}</NavLink>)}</nav>
          <div style={{ padding: '16px 14px', fontSize: '.8rem', color: '#bbb' }}>{session.user.email}<br /><a href="/" target="_blank" rel="noreferrer" style={{ color: 'var(--pink)', padding: 0, display: 'inline' }}>View store ↗</a> · <button className="link" style={{ color: 'var(--pink)' }} onClick={() => db.auth.signOut()}>Sign out</button></div></aside>
        <div><div className="adm-top"><button className="icon-btn" aria-label="Menu" onClick={() => setOpen(true)}><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button><b>Tyrem Beauty admin</b></div>
          <main className="adm-main"><Routes>
            <Route index element={<Overview />} /><Route path="products" element={<Products />} /><Route path="products/:id" element={<ProductEditor />} />
            <Route path="inventory" element={<Inventory />} /><Route path="orders" element={<Orders />} /><Route path="orders/:id" element={<OrderDetail />} />
            <Route path="manual-sales" element={<ManualSales />} /><Route path="promotions" element={<Promotions />} /><Route path="delivery" element={<Delivery />} />
            <Route path="reports" element={<Reports />} /><Route path="content" element={<Content />} /><Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/admin" replace />} /></Routes></main></div>
      </div>
    </ConfirmProvider>
  );
}
