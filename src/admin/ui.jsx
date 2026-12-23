import { useEffect, useState, useCallback, createContext, useContext, useRef } from 'react';
import { adminDb } from '../lib/supabase';
import { useToast } from '../components/Toast';

export const db = adminDb;
export { useToast };

export function Field({ label, help, children, htmlFor }) { return <div className="field">{label && <label className="f" htmlFor={htmlFor}>{label}</label>}{children}{help && <div className="help">{help}</div>}</div>; }
export function Switch({ checked, onChange, label, help }) {
  return <label className="switch" style={{ marginBottom: 12 }}><input type="checkbox" role="switch" checked={!!checked} onChange={(e) => onChange(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--rose)' }} /><span>{label}{help && <span className="help" style={{ display: 'block' }}>{help}</span>}</span></label>;
}
export function Modal({ title, children, onClose, wide, actions }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{children}{actions && <div className="actions">{actions}</div>}</div></div>;
}

const ConfirmCtx = createContext(() => Promise.resolve(false));
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }) {
  const [st, setSt] = useState(null);
  const ask = useCallback((o) => new Promise((res) => setSt({ ...(typeof o === 'string' ? { message: o } : o), res })), []);
  const close = (v) => { st.res(v); setSt(null); };
  return <ConfirmCtx.Provider value={ask}>{children}{st && <Modal title={st.title || 'Are you sure?'} onClose={() => close(false)} actions={<><button className="btn ghost" onClick={() => close(false)}>Cancel</button><button className={`btn ${st.danger === false ? 'rose' : 'danger'}`} onClick={() => close(true)}>{st.confirm || 'Confirm'}</button></>}><p>{st.message}</p></Modal>}</ConfirmCtx.Provider>;
}

/** Load + reload helper for admin tables */
export function useQuery(fn, deps = []) {
  const [s, setS] = useState({ loading: true, data: null, error: null });
  const run = useCallback(async () => { setS((x) => ({ ...x, loading: true })); try { setS({ loading: false, data: await fn(), error: null }); } catch (e) { console.error(e); setS({ loading: false, data: null, error: e.message || 'Failed to load' }); } }, deps); // eslint-disable-line
  useEffect(() => { run(); }, [run]);
  return { ...s, reload: run };
}
export const must = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function fetchAll(build, page = 1000) {
  const out = []; for (let from = 0; ; from += page) { const { data, error } = await build().range(from, from + page - 1); if (error) throw error; out.push(...data); if (data.length < page) break; }
  return out;
}

export function Loading({ q }) { return q.loading && !q.data ? <div className="loading"><span className="spinner" /></div> : q.error ? <div className="alert err">{q.error}</div> : null; }

/* ───────── image handling: resize in the browser, upload to Supabase Storage ───────── */
async function toBlob(file, max, quality = 0.82) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/webp', quality));
}
export async function uploadImage(file, folder) {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not an image.`);
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB.`);
  const id = crypto.randomUUID(), base = `${folder}/${id}`;
  const [full, thumb] = await Promise.all([toBlob(file, 1600), toBlob(file, 480, 0.78)]);
  const up = async (path, blob) => { const { error } = await db.storage.from('product-images').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000' }); if (error) throw new Error(error.message); return db.storage.from('product-images').getPublicUrl(path).data.publicUrl; };
  const [url, thumb_url] = await Promise.all([up(`${base}.webp`, full), up(`${base}-thumb.webp`, thumb)]);
  return { url, thumb_url, storage_path: `${base}.webp` };
}
export const removeStored = (path) => path && db.storage.from('product-images').remove([path, path.replace('.webp', '-thumb.webp')]);

/** Single image field (hero, banners, about…). */
export function ImageField({ value, onChange, folder = 'content', label }) {
  const [busy, setBusy] = useState(false); const toast = useToast(); const ref = useRef();
  const pick = async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { const r = await uploadImage(f, folder); onChange(r.url); } catch (x) { toast(x.message, 'err'); } setBusy(false); e.target.value = ''; };
  return <Field label={label}><div className="inline">{value ? <img src={value} alt="" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 12 }} /> : <div style={{ width: 96, height: 96, borderRadius: 12, background: 'var(--blush)', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--muted)' }}>No image</div>}
    <div className="stack"><input ref={ref} type="file" accept="image/*" onChange={pick} hidden /><button type="button" className="btn ghost sm" disabled={busy} onClick={() => ref.current.click()}>{busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}</button>{value && <button type="button" className="btn danger sm" onClick={() => onChange('')}>Remove</button>}</div></div></Field>;
}

/* ───────── settings (key/value rows) ───────── */
export const PRIVATE_KEYS = ['pickup_private', 'own_rider_private', 'notifications', 'email_design'];
export function useSettings(keys) {
  const q = useQuery(async () => Object.fromEntries(must(await db.from('settings').select('key,value').in('key', keys)).map((r) => [r.key, r.value])), [keys.join()]);
  const save = async (key, value) => { must(await db.from('settings').upsert({ key, value, is_public: !PRIVATE_KEYS.includes(key), updated_at: new Date().toISOString() })); };
  return { ...q, save };
}

export function downloadCsv(name, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
