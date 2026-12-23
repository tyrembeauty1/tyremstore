import { useEffect, useState } from 'react';
import { db, useQuery, must, Loading, Field, Switch, useToast, useSettings } from './ui';
import { adminAction, api } from '../lib/api';
import { fmtDateTime } from '../lib/format';

export default function Settings() {
  const toast = useToast();
  const s = useSettings(['contact', 'store_status', 'notifications', 'email_design']);
  const [d, setD] = useState(null), [to, setTo] = useState(''), [tab, setTab] = useState('store');
  const [pc, setPc] = useState(null), [pcBusy, setPcBusy] = useState(false);
  const [tpls, setTpls] = useState([]), [tpl, setTpl] = useState('order_confirmation'), [tto, setTto] = useState(''), [pv, setPv] = useState(null), [mailBusy, setMailBusy] = useState(''), [logoMode, setLogoMode] = useState('embedded'), [lc, setLc] = useState(null);
  useEffect(() => { if (s.data?.email_design?.logo_mode) setLogoMode(s.data.email_design.logo_mode === 'link' ? 'link' : 'embedded'); }, [s.data]);
  useEffect(() => { if (tab === 'emailtests' && !tpls.length) adminAction('email_templates').then((r) => setTpls(r.templates || [])).catch((e) => toast(e.message, 'err')); }, [tab]);
  const mail = async (what, fn) => { setMailBusy(what); try { await fn(); } catch (e) { toast(e.message, 'err'); } setMailBusy(''); };
  const checkPay = async () => { setPcBusy(true); try { setPc(await api('/api/admin-payment-check', { method: 'POST', admin: true })); } catch (e) { setPc(null); toast(e.message, 'err'); } setPcBusy(false); };
  useEffect(() => { if (s.data) setD({ contact: s.data.contact || {}, store_status: s.data.store_status || {}, notifications: s.data.notifications || { admin_emails: [] } }); }, [s.data]);
  const emails = useQuery(async () => must(await db.from('email_log').select('id,template,subject,to_email,status,error,created_at,order_id').order('created_at', { ascending: false }).limit(60)), []);
  const audit = useQuery(async () => must(await db.from('audit_log').select('*').order('created_at', { ascending: false }).limit(80)), []);
  if (!d) return <Loading q={s} />;
  const c = d.contact, up = (k, p) => setD({ ...d, [k]: { ...d[k], ...p } });
  const save = async () => {
    try {
      const wa = String(c.whatsapp || '').replace(/[^\d]/g, ''); const intl = wa.startsWith('234') ? wa : wa.replace(/^0/, '234');
      const contact = { ...c, whatsapp_link: c.whatsapp ? `https://wa.me/${intl}` : '' };
      await s.save('contact', contact); await s.save('store_status', d.store_status); await s.save('notifications', { admin_emails: (d.notifications.admin_emails || []).filter(Boolean) });
      toast('Settings saved'); s.reload();
    } catch (e) { toast(e.message, 'err'); }
  };
  return (<>
    <div className="inline" style={{ justifyContent: 'space-between' }}><h1>Store settings</h1>{tab === 'store' && <button className="btn rose" onClick={save}>Save settings</button>}</div>
    <div className="tabs">{[['store', 'Store'], ['payments', 'Payments'], ['emailtests', 'Test emails'], ['emails', 'Email log'], ['audit', 'Audit trail']].map(([k, l]) => <button key={k} className={`tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'store' && <>
      <div className="panel"><h2>Temporary store closure</h2><Switch checked={d.store_status.closed} onChange={(v) => up('store_status', { closed: v })} label="Close the store (checkout disabled)" help="Browsing still works; customers can't place orders." /><Field label="Message shown at checkout"><input type="text" value={d.store_status.message || ''} onChange={(e) => up('store_status', { message: e.target.value })} placeholder="We're taking a short break and will be back soon." /></Field></div>
      <div className="panel"><h2>Customer support &amp; social links</h2><p className="muted small">The email is shown as text. Instagram and WhatsApp are shown as icons on the Contact page, footer and homepage, plus the floating WhatsApp button.</p>
        <div className="row"><Field label="Support email"><input type="email" value={c.email || ''} onChange={(e) => up('contact', { email: e.target.value })} /></Field><Field label="WhatsApp number" help="The wa.me link is generated for you."><input type="tel" value={c.whatsapp || ''} onChange={(e) => up('contact', { whatsapp: e.target.value })} /></Field></div>
        <div className="row"><Field label="Instagram handle"><input type="text" value={c.instagram_handle || ''} onChange={(e) => up('contact', { instagram_handle: e.target.value })} /></Field><Field label="Instagram link"><input type="url" value={c.instagram || ''} onChange={(e) => up('contact', { instagram: e.target.value })} /></Field></div>
        </div>
      <div className="panel"><h2>Admin notifications</h2><Field label="Send new-order, quotation and low-stock emails to" help="Comma separated. Blank = your support email."><input type="text" value={(d.notifications.admin_emails || []).join(', ')} onChange={(e) => up('notifications', { admin_emails: e.target.value.split(',').map((x) => x.trim()) })} /></Field>
        <div className="inline"><input type="email" placeholder="Send a test email to…" value={to} onChange={(e) => setTo(e.target.value)} style={{ maxWidth: 280 }} aria-label="Test email address" /><button className="btn ghost sm" onClick={async () => { try { await adminAction('test_email', { to }); toast('Test email sent — check your inbox'); emails.reload(); } catch (e) { toast(e.message, 'err'); } }}>Send test email</button></div></div>
      <div className="panel"><h2>Pickup address, hours &amp; delivery</h2><p className="muted small">These live under <a className="link" href="/admin/delivery">Delivery &amp; pickup</a>.</p></div></>}
    {tab === 'payments' && <div className="panel"><h2>Paystack connection check</h2>
      <p className="muted small">Tests whether the live website backend can sign in to Paystack with the key stored in Netlify. It is read-only: it creates, changes and charges nothing, and it never shows the key.</p>
      <button className="btn rose" onClick={checkPay} disabled={pcBusy}>{pcBusy ? 'Checking…' : 'Check Paystack connection'}</button>
      {pc && <div style={{ marginTop: 16 }}>
        <p className="small muted">Checked {fmtDateTime(pc.checked_at)}</p>
        <table className="tbl"><tbody>
          <tr><td>Key found in Netlify</td><td><span className={`pill ${pc.key.present ? 'green' : 'red'}`}>{pc.key.present ? 'Yes' : 'No'}</span></td></tr>
          <tr><td>Key type</td><td><span className={`pill ${pc.key.mode === 'test' || pc.key.mode === 'live' ? 'green' : 'red'}`}>{{ test: 'Secret key (test mode)', live: 'Secret key (live mode)', public_key: 'PUBLIC key (wrong one)', unrecognised: 'Not a Paystack secret key', missing: 'Missing' }[pc.key.mode] || pc.key.mode}</span></td></tr>
          <tr><td>Key length</td><td>{pc.key.length} characters</td></tr>
          <tr><td>Key fingerprint</td><td><code>{pc.key.fingerprint || '—'}</code> <span className="small muted">(one-way; lets you compare without showing the key)</span></td></tr>
          <tr><td>Extra characters removed automatically</td><td>{pc.key.cleaned.length ? <span className="pill amber">{pc.key.cleaned.join(', ').replace(/_/g, ' ')}</span> : 'None'}</td></tr>
          <tr><td>Reached Paystack</td><td><span className={`pill ${pc.paystack.reached ? 'green' : 'red'}`}>{pc.paystack.reached ? 'Yes' : 'No'}</span></td></tr>
          <tr><td>Paystack accepted the key</td><td><span className={`pill ${pc.paystack.authenticated ? 'green' : 'red'}`}>{pc.paystack.authenticated ? 'Yes' : pc.paystack.problem === 'not_tried' ? 'Not tried' : 'No'}</span>{pc.paystack.message && <div className="small muted">Paystack said: {pc.paystack.message}</div>}</td></tr>
        </tbody></table>
        <h3 style={{ marginTop: 16 }}>What to do</h3>
        <ul>{pc.advice.map((t, i) => <li key={i} className="small" style={{ marginBottom: 6 }}>{t}</li>)}</ul>
      </div>}
    </div>}
    {tab === 'emailtests' && <>
      <div className="panel"><h2>Send a test email</h2>
        <p className="muted small">Sends any automated email to the address you choose, filled with clearly marked sample data. It creates no order, payment or stock change, and your private pickup address is never included. Use it to check how the design looks in Gmail, Zoho, Outlook and Apple Mail.</p>
        <div className="row">
          <Field label="Which email"><select value={tpl} onChange={(e) => { setTpl(e.target.value); setPv(null); }}>{tpls.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.audience})</option>)}</select></Field>
          <Field label="Send to" help="Leave blank to send to your own login email."><input type="email" value={tto} onChange={(e) => setTto(e.target.value)} placeholder="you@example.com" /></Field>
        </div>
        <div className="inline">
          <button className="btn rose" disabled={!!mailBusy || !tpls.length} onClick={() => mail('send', async () => { await adminAction('test_email', { template: tpl, to: tto || undefined }); toast('Test email sent. Check the inbox (and spam).'); emails.reload(); })}>{mailBusy === 'send' ? 'Sending…' : 'Send test email'}</button>
          <button className="btn ghost" disabled={!!mailBusy || !tpls.length} onClick={() => mail('preview', async () => setPv(await adminAction('preview_email', { template: tpl })))}>{mailBusy === 'preview' ? 'Loading…' : 'Preview here'}</button>
        </div>
        {pv && <div style={{ marginTop: 16 }}><p className="small muted">Subject: <b>{pv.subject}</b></p><iframe title="Email preview" sandbox="" srcDoc={pv.html} style={{ width: '100%', maxWidth: 680, height: 640, border: '1px solid var(--line)', borderRadius: 12, background: '#fff' }} /></div>}
      </div>
      <div className="panel"><h2>Logo in emails</h2>
        <p className="muted small">Embedded (recommended) puts the logo inside each email, so it shows even when an inbox blocks images or your website is unreachable. Website link loads it from your site instead.</p>
        <div className="inline">
          <select value={logoMode} onChange={(e) => setLogoMode(e.target.value)} style={{ maxWidth: 280 }} aria-label="Logo method"><option value="embedded">Embedded in the email (recommended)</option><option value="link">Link to the website</option></select>
          <button className="btn ghost sm" onClick={() => mail('mode', async () => { await s.save('email_design', { logo_mode: logoMode }); toast('Logo method saved'); s.reload(); })} disabled={!!mailBusy}>Save</button>
          <button className="btn ghost sm" onClick={() => mail('logo', async () => setLc((await adminAction('email_logo_check')).check))} disabled={!!mailBusy}>{mailBusy === 'logo' ? 'Checking…' : 'Check logo address'}</button>
        </div>
        {lc && <div style={{ marginTop: 16 }}>
          <table className="tbl"><tbody>
            <tr><td>Site address used in emails</td><td><code>{lc.site_url_used}</code></td></tr>
            <tr><td>Logo method in use</td><td>{lc.mode === 'link' ? 'Website link' : 'Embedded'}</td></tr>
            <tr><td>Embedded logo</td><td><span className="pill green">Ready</span> <span className="small muted">{Math.round(lc.embedded.bytes / 1024)} KB</span></td></tr>
            {[['website_copy', 'Website copy of the logo'], ['original_logo', 'Original logo file']].map(([k, label]) => { const r = lc[k]; const ok = r.status === 200 && r.is_png; return <tr key={k}><td>{label}<div className="small muted">{r.url}</div></td><td><span className={`pill ${ok ? 'green' : 'red'}`}>{ok ? 'Loads correctly' : r.status ? `Answered ${r.status}` : r.error === 'timeout' ? 'Timed out' : 'Not reachable'}</span>{r.redirects_to && <div className="small muted">Redirects to {r.redirects_to}</div>}</td></tr>; })}
          </tbody></table>
          {lc.issues.length > 0 && <ul style={{ marginTop: 12 }}>{lc.issues.map((t, i) => <li key={i} className="small err">{t}</li>)}</ul>}
        </div>}
      </div>
    </>}
    {tab === 'emails' && <><Loading q={emails} />{emails.data && (emails.data.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Status</th><th /></tr></thead><tbody>{emails.data.map((e) => <tr key={e.id}><td>{fmtDateTime(e.created_at)}</td><td>{e.to_email}</td><td>{e.subject}</td><td><span className={`pill ${e.status === 'sent' ? 'green' : e.status === 'failed' ? 'red' : 'amber'}`}>{e.status}</span>{e.error && <div className="small err">{e.error}</div>}</td><td>{e.status === 'failed' && <button className="btn ghost sm" onClick={async () => { try { await adminAction('retry_email', { log_id: e.id }); toast('Email sent'); } catch (x) { toast(x.message, 'err'); } emails.reload(); }}>Retry</button>}</td></tr>)}</tbody></table></div> : <div className="empty">No emails yet.</div>)}</>}
    {tab === 'audit' && <><p className="muted small">Who changed what in the dashboard (most recent 80).</p><Loading q={audit} />{audit.data && (audit.data.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Record</th></tr></thead><tbody>{audit.data.map((a) => <tr key={a.id}><td>{fmtDateTime(a.created_at)}</td><td>{a.actor_email}</td><td>{a.action}</td><td>{a.entity}{a.entity_id ? ` · ${String(a.entity_id).slice(0, 8)}` : ''}{a.details?.new?.name ? ` · ${a.details.new.name}` : ''}</td></tr>)}</tbody></table></div> : <div className="empty">No changes recorded yet.</div>)}</>}
  </>);
}
