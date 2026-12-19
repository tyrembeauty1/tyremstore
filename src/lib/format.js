export { money } from '../../shared/pricing.js';
const TZ = 'Africa/Lagos';
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-NG', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-NG', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
// Africa/Lagos is UTC+1 all year (no daylight saving), so a fixed offset is exact.
export const lagosDayStart = (ymd) => new Date(`${ymd}T00:00:00+01:00`);
export const lagosDayEnd = (ymd) => new Date(`${ymd}T23:59:59.999+01:00`);
export const lagosYmd = (d = new Date()) => new Date(d.getTime() + 3600000).toISOString().slice(0, 10);
// <input type="datetime-local"> in Lagos time <-> ISO
export const toLagosInput = (iso) => (iso ? new Date(new Date(iso).getTime() + 3600000).toISOString().slice(0, 16) : '');
export const fromLagosInput = (v) => (v ? new Date(`${v}:00+01:00`).toISOString() : null);
export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');
export const STATUS_LABELS = {
  awaiting_payment: 'Awaiting payment', payment_confirmed: 'Payment confirmed', awaiting_delivery_quotation: 'Awaiting delivery quotation', awaiting_delivery_payment: 'Awaiting delivery payment',
  preparing: 'Preparing order', ready_for_pickup: 'Ready for pickup', ready_for_own_dispatch: 'Ready for customer arranged dispatch', dispatched: 'Dispatched', delivered: 'Delivered',
  collected: 'Collected', cancelled: 'Cancelled', refunded: 'Refunded',
};
export const PAY_LABELS = { pending: 'Pending', paid: 'Paid', partially_paid: 'Partially paid', unpaid: 'Unpaid', failed: 'Failed', abandoned: 'Abandoned', refunded: 'Refunded', partially_refunded: 'Partially refunded' };
export const CHANNEL_LABELS = { website: 'Website', whatsapp: 'WhatsApp', instagram: 'Instagram', tiktok: 'TikTok', physical: 'Physical sale', other: 'Other' };
export const payTone = (s) => ({ paid: 'green', partially_paid: 'amber', pending: 'amber', unpaid: 'red', failed: 'red', abandoned: 'grey', refunded: 'grey', partially_refunded: 'amber' }[s] || '');
export const statusTone = (s) => ({ delivered: 'green', collected: 'green', cancelled: 'red', refunded: 'grey', awaiting_payment: 'amber', awaiting_delivery_quotation: 'amber', awaiting_delivery_payment: 'amber' }[s] || '');
