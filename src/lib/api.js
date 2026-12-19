import { adminDb } from './supabase';
import { PREVIEW } from './preview-flag';

export async function api(path, { method = 'GET', body, admin = false } = {}) {
  if (PREVIEW) { const { previewApi } = await import('./preview-api.js'); return previewApi(path, body); }
  const headers = { 'content-type': 'application/json' };
  if (admin) {
    const { data } = await adminDb.auth.getSession();
    if (data?.session) headers.authorization = `Bearer ${data.session.access_token}`;
  }
  let res;
  try { res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw Object.assign(new Error('Network error. Check your connection and try again.'), { data: {} }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { data, status: res.status });
  return data;
}

export const adminAction = (action, payload = {}) => api('/api/admin-action', { method: 'POST', admin: true, body: { action, ...payload } });
