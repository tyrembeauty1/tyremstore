import { createClient } from '@supabase/supabase-js';

let _sb;
/** Service-role client. SERVER ONLY — bypasses RLS. */
export function db() {
  if (!_sb) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new HttpError(500, 'Server is not configured: missing Supabase environment variables.');
    _sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return _sb;
}

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

/** Wraps a handler so thrown HttpErrors become clean JSON and unexpected errors never leak internals. */
export const handler = (fn) => async (req, context) => {
  try { return await fn(req, context); }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
    console.error('Unhandled function error:', e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
};

export async function body(req) {
  try { return await req.json(); } catch { throw new HttpError(400, 'Invalid request body.'); }
}

export const clientIp = (req, context) => context?.ip || req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';

export async function rateLimit(key, max, windowSeconds) {
  const { data, error } = await db().rpc('check_rate_limit', { p_key: key, p_max: max, p_window_seconds: windowSeconds });
  if (error) { console.error('rate limit error', error); return; }      // fail open: never block shoppers because the limiter is down
  if (data === false) throw new HttpError(429, 'Too many requests. Please wait a moment and try again.');
}

/** Verifies the Supabase JWT and that the user is in admin_users. Returns { id, email }. */
export async function requireAdmin(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Not signed in.');
  const { data, error } = await db().auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, 'Session expired. Please sign in again.');
  const { data: row } = await db().from('admin_users').select('user_id').eq('user_id', data.user.id).maybeSingle();
  if (!row) throw new HttpError(403, 'You do not have access.');
  return { id: data.user.id, email: data.user.email };
}

export async function getSettings(keys) {
  const { data, error } = await db().from('settings').select('key,value').in('key', keys);
  if (error) throw new HttpError(500, 'Could not load settings.');
  return Object.fromEntries((data || []).map((r) => [r.key, r.value]));
}

export const siteUrl = () => (process.env.SITE_URL || 'http://localhost:8888').replace(/\/$/, '');
export const randomRef = () => Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => b.toString(16).padStart(2, '0')).join('');
export const validEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim()) && String(s).length <= 200;
export const validPhone = (s) => String(s || '').replace(/[^\d]/g, '').length >= 7 && String(s).length <= 25;
export const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
