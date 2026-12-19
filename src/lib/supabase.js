import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = Boolean(url && key);

// Storefront client: ALWAYS anonymous (never carries an admin session), so shoppers — and an admin
// browsing the shop — only ever see published data.
export const publicDb = configured ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) : null;

// Admin client: separate storage key and session. Used only by /admin.
export const adminDb = configured ? createClient(url, key, { auth: { storageKey: 'tyrem-admin-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;

export const VARIANT_COLS = 'id,product_id,name,sku,price_override,available,is_published,sort_order';
