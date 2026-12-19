import { db } from './_lib/util.js';
export const config = { schedule: '*/10 * * * *' };

// Every 10 minutes: free stock held by unpaid checkouts and tidy old rate-limit rows.
export default async () => {
  const sb = db();
  const { data } = await sb.rpc('release_expired_reservations');
  await sb.from('rate_limits').delete().lt('window_start', new Date(Date.now() - 86400000).toISOString());
  console.log('released reservations:', data);
};
