# Tyrem Beauty — Store and Admin Dashboard

A storefront and private admin dashboard for Tyrem Beauty.

- **Hosting and server functions:** Netlify
- **Database, image storage, admin login:** Supabase
- **Payments:** Paystack (NGN)
- **Emails:** Resend (from hello@tyrembeauty.com.ng)

> **Status:** The database logic, pricing and delivery logic are tested (see "What has been tested"). Paystack, Resend and the Netlify functions have **not** been run against live accounts. Nothing is operational until you complete the steps below and run the test-mode checklist in section 9.

---

## 1. What you need

Free accounts at: [GitHub](https://github.com), [Netlify](https://netlify.com), [Supabase](https://supabase.com), [Paystack](https://paystack.com), [Resend](https://resend.com). You also need access to the DNS settings of tyrembeauty.com.ng.

Install [Node.js 20+](https://nodejs.org) if you want to run the site on your computer.

## 2. Supabase (database, images, admin login)

1. Create a new project. Save the database password somewhere safe.
2. Open **SQL Editor**. Run each file from `supabase/migrations/` **in this order**, pasting the contents and clicking Run:
   1. `0001_schema.sql`
   2. `0002_functions.sql`
   3. `0003_security.sql`
   4. `0004_seed.sql`
   5. `0005_catalogue_update.sql`
   6. `0006_contact_update.sql` (Instagram @tyrembeauty_, TikTok removed)

   **Already ran the earlier files?** Just run `0005_catalogue_update.sql` and `0006_contact_update.sql`. It is safe to run on top of the old seed: it moves the products into the five categories, renames the "Shade 1–10" placeholders to the real lip gloss shade names (it never touches a shade you have already renamed), and adds the shade-archive feature.
3. **Create your admin login:** Authentication → Users → Add user → enter your email and a strong password (tick "Auto confirm").
4. **Authorise that user as admin.** In the SQL Editor run (use your own email):
   ```sql
   insert into admin_users (user_id, email)
   select id, email from auth.users where email = 'you@example.com';
   ```
5. **Turn off public sign-ups:** Authentication → Sign In / Providers → disable "Allow new users to sign up". This matters: only people you create should be able to log in.
6. **Images:** Storage → confirm a bucket named `product-images` exists (migration 0003 creates it, public read, admin-only write). If it is missing, create it as a public bucket and re-run the storage part of `0003_security.sql`.
7. Project Settings → API: copy the **Project URL**, the **anon public** key, and the **service_role** key. The service_role key is a secret. It goes only into Netlify environment variables, never into the frontend or into GitHub.

## 3. Paystack

1. Dashboard → Settings → API Keys & Webhooks.
2. Use the **Test** secret key first (`sk_test_...`).
3. Set the **Test Webhook URL** to `https://YOUR-SITE/api/paystack-webhook`.
4. Test with Paystack's test cards (listed in Paystack's docs) as in section 9.
5. Only after every test passes: switch to the Live key and Live webhook URL.

## 4. Resend

1. Resend → Domains → Add `tyrembeauty.com.ng`. Add the DNS records Resend shows you at your domain registrar, then click Verify. Emails from hello@tyrembeauty.com.ng will not send until the domain is verified.
2. API Keys → create a key. Keep it secret.

## 5. Environment variables

Copy `.env.example` to `.env` for local use. On Netlify set the same names under Site configuration → Environment variables.

| Name | Where it comes from |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon public key |
| `SUPABASE_URL` | Same Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key (secret) |
| `PAYSTACK_SECRET_KEY` | Paystack secret key (secret) |
| `RESEND_API_KEY` | Resend key (secret) |
| `EMAIL_FROM` | e.g. `Tyrem Beauty <hello@tyrembeauty.com.ng>` |
| `SITE_URL` | Your live site address, e.g. `https://tyrembeauty.com.ng` |
| `ADMIN_NOTIFY_EMAIL` | Where admin alerts (new orders, quote requests, low stock) go |

Only the two `VITE_` values are visible in the browser, and both are safe to expose. Never put any other key in a `VITE_` variable.

## 6. Deploy on Netlify

1. Put this folder in a GitHub repository. The `.gitignore` already excludes `.env` and `node_modules`.
2. Netlify → Add new site → Import from Git → pick the repo. Build settings are read from `netlify.toml` (build `npm run build`, publish `dist`, functions `netlify/functions`).
3. Add the environment variables from section 5, then deploy.
4. The function `release-reservations` runs every 10 minutes by itself and frees stock held by abandoned checkouts.

## 7. Custom domain

Netlify → Domain management → Add domain `tyrembeauty.com.ng`. Follow the DNS instructions shown (either Netlify nameservers, or an A record/CNAME at your registrar). HTTPS is provisioned automatically. Then set `SITE_URL` to the final address and update the Paystack webhook URL.

## 8. Running locally

```
npm install
cp .env.example .env     # fill in values
npx netlify dev          # runs site and functions together
```
`npm run dev:web` runs the storefront only (checkout and admin actions need the functions).

## 9. Test-mode checklist (do this before going live)

Work through these with Paystack in **test mode**. Tick them off yourself; none have been confirmed against real accounts yet.

- [ ] Log in at `/admin`, and confirm a non-admin account cannot see anything.
- [ ] Add category, product, shades, upload several photos per shade, set stock, publish.
- [ ] Storefront: switch shades and confirm the gallery, price and stock change.
- [ ] Guest checkout, home delivery in Lagos with a configured rate, then outside Lagos.
- [ ] Destination with no rate: confirm a quotation request is created, set the fee in admin, and pay the link you receive.
- [ ] Self pickup and own dispatch rider: set the pickup address in Admin → Delivery & Pickup, mark ready, and confirm the email contains it.
- [ ] Paystack test payment succeeds: order flips to paid, stock deducted once, emails arrive.
- [ ] Re-send the same webhook from the Paystack dashboard: nothing is duplicated.
- [ ] Abandon a checkout and confirm the stock is released after 30 minutes.
- [ ] Create a sale and a discount code; confirm sale prices appear and end correctly, and that the Sale link disappears.
- [ ] Manual sale with partial payment, then add the balance (stock must not deduct twice).
- [ ] Record a partial refund; check the reports.
- [ ] Track an order at `/track` with order number and email.
- [ ] Export CSV from Reports.
- [ ] Edit the brand expression, hide it, and change contact details.

## 10. The catalogue (what is pre-loaded)

| Category | Product | Regular price | Shades |
|---|---|---:|---|
| Lip Gloss | Lip Gloss | ₦4,500 | Shine, Claire, Mocha, Stardust, Petal, Flirt, Rose, Cherie, Blush, Barbie |
| Lip Oils | Lip Oil | ₦3,500 | none |
| Lip Care | Lip Butter | ₦4,000 | none |
| Lip Care | Lip Scrub | ₦3,500 | none |
| Lipliners | Transfer Proof Lipliner | ₦6,000 | Jade, Nyx, Ruby, Noir |
| Accessories | Silicone Lip Brush | ₦1,000 | none |

**New products and categories:** Admin → Products → **Add product** (choose a category, or pick "+ New category…" to create one on the spot) or **Manage categories** to add, rename, reorder or hide categories. The shop menu lists a category once it has a published product; the desktop menu shows the first five and puts any others under "More".

Coco is not included (unavailable until further notice). To bring it, or any discontinued shade, back later: Admin → Products → open the product → **Add shade** (or **Restore shade** if you archived it).

Everything is loaded **unpublished with zero stock and no invented quantities**. Per shade, in Admin you can: rename it, set its regular price (blank = product price), set a promotional price, upload any number of photos (swatches included), drag them into order, choose the primary photo, set its stock under Inventory, and publish, unpublish, archive or restore it.

On the product page the customer must pick a shade before they can add to the bag. Selecting a shade switches the photos, price and availability. Sold-out shades stay visible but cannot be bought.

## 11. Preview without a database

To look at and click through the whole storefront before Supabase exists:

```
VITE_PREVIEW=true npm run dev:web
```
- All six products and every shade appear with **clearly labelled grey placeholder photos** (no invented photos or shade colours).
- Every shade has **zero stock** by default, like the real database. The banner at the top has a button to switch on **sample stock** so you can test the shade picker, sold-out state and bag. Sample stock exists only in your browser and is clearly labelled.
- **Checkout is disabled** and nothing is sent to any server, so no order, payment or stock change is possible.
- Add `?previewsale=1` to any address to see a sample 20% sale on Lip Oil.
- The admin dashboard is not part of the preview (it needs Supabase).
- Checkout works up to the payment step using the same pricing and delivery rules as the live site. Lagos vs outside Lagos is detected automatically. With no rates set, delivery asks for a quotation, as on the real site. Paying ends in a clear "prototype only" message: no order, payment or stock change ever happens.
- URL options: `?stock=sample`, `?previewsale=1`, `?rates=1` (illustrative Lagos and Abuja fees, not your real rates).
- **One-file clickable prototype to share:** `npm run build:prototype` creates `dist-prototype/prototype.html`, a single page with everything inside it.
- **Never set `VITE_PREVIEW` on the real Netlify site.**

## 12. Content you must supply

The system deliberately does not invent business information:

- Descriptions, ingredients, directions, photographs, stock quantities, delivery rates and the pickup address are empty. Enter them in Admin.
- Everything is seeded **unpublished**. Publish products when ready.
- Privacy Policy and Terms are **drafts** marked for review; have a qualified adviser review them before launch. The returns text is the wording you supplied.

## 13. Tests

```
node tests/logic.test.mjs        # pricing (incl. per-shade prices) and delivery rules
node tests/paystack.test.mjs     # Paystack key handling, error logging, webhook signature, admin diagnostic (mock Paystack)
node tests/payment_start.test.mjs  # failed payment start releases stock (mock Supabase + Paystack)
```
(`npm test` runs all three.)
Database tests need a local PostgreSQL. Create a scratch database, then:
```
psql scratch -f tests/supabase_stub.sql
psql scratch -f supabase/migrations/0001_schema.sql
psql scratch -f supabase/migrations/0002_functions.sql
psql scratch -f supabase/migrations/0003_security.sql
psql scratch -f supabase/migrations/0004_seed.sql
psql scratch -f supabase/migrations/0005_catalogue_update.sql
psql scratch -f tests/catalogue_test.sql      # categories, prices, shade names
psql scratch -f tests/shade_stock_test.sql    # per-shade stock, visibility, archive (rolls back)
psql scratch -f tests/db_test.sql             # payments, reservations, refunds (run on a fresh copy)
```
The stub stands in for Supabase's auth and storage schemas. Never run it on your real Supabase project.

## 14. What has been tested

Tested here:
- Migrations apply on PostgreSQL 16.
- Stock reservation, paid-once finalisation, repeat finalisation, amount mismatch, oversell prevention, expired reservations, late payments, manual sales, partial payments, refunds with restock, cancellations, rate limiter.
- Six simultaneous purchases of the last unit: exactly one succeeds.
- Row-level security: public visitors see only published data and cannot read orders, stock counts or codes; non-admins see nothing; admin edits are audit logged.
- Pricing, sale, discount-code and delivery-resolution logic.
- The production build, and the storefront in preview mode driven in a real browser at desktop (1280px) and mobile (390px): five categories in both menus, Lip Care showing Lip Butter and Lip Scrub, all ten gloss shades and four lipliner shades with exact names and prices, no shade pre-selected, add-to-bag blocked until a shade is chosen, gallery switching per shade, sold-out shades unbuyable, shade names in the bag, checkout disabled, a sample sale, and no horizontal scrolling.
- Per-shade stock on the real seeded catalogue: a website order or manual sale of one shade deducts only that shade; a sold-out shade cannot be reserved; archived, unpublished and draft items are invisible to the public.

**Not tested** (needs your credentials): Paystack payments and webhooks, Resend email delivery, the Netlify functions end to end, the admin dashboard screens (shade editor, archive/restore, shade promotional price, image upload and reorder) against a live Supabase project, and tablet widths.

## 15. Known limitations

- Pickup closures are stored but not yet shown on the storefront.
- Social-share previews are set in the browser, so some crawlers may show site-wide values rather than per-product ones.
- "Excel" export is a CSV file that Excel opens.
- Delivery rate destinations are readable by visitors (needed for the area suggestions); the pickup address is not.
- Quotation orders keep the prices from the moment of the request.
- Refunds are recorded by you after you pay them out; the site never issues or approves refunds automatically.

## 16. Security notes

- Secrets live only in Netlify environment variables.
- Admin pages and order/payment pages send `noindex` headers.
- Payments are confirmed only by server-side Paystack verification and signed webhooks; the browser return never marks an order paid.
- Disable Supabase sign-ups (step 2.5).

## 17. Troubleshooting payments ("Invalid key", payments not starting)

**Where to look first: Admin > Store settings > Payments > "Check Paystack connection".** It is read-only (it creates, changes and charges nothing) and it never shows the key. It tells you:
- whether the backend can see `PAYSTACK_SECRET_KEY` at all,
- whether the value is a test key, live key, or the wrong kind (a public `pk_` key),
- how long the value is, and a short one-way *fingerprint* of it,
- whether Paystack accepted the key, and Paystack's own message,
- plain-English next steps, plus the webhook address Paystack should call.

**What the backend now does with the key.** It cleans the usual copy-and-paste mistakes before using it (spaces, new lines, quote marks, a pasted `Bearer ` or `PAYSTACK_SECRET_KEY=` prefix, invisible characters), and it uses the same cleaned key to start payments, verify payments and check webhook signatures. A correct key is used unchanged. A public key, an empty value, or one with characters that cannot go in an HTTP header is refused locally with a clear log line instead of being sent to Paystack.

**Customers** now see a safe message ("We could not start your payment right now. You have not been charged...") instead of Paystack's wording. Stock reserved for the failed attempt is released straight away, as before.

**Reading the logs.** Netlify > Logs > Functions > `checkout` (or `pay-order`, `paystack-webhook`). Look for lines starting `[paystack]`. Each is one line of JSON with a `code`:

| code | meaning |
|---|---|
| `PAYSTACK_KEY_MISSING` | the backend has no `PAYSTACK_SECRET_KEY` (check scopes include Functions/Runtime, context includes Production, then redeploy) |
| `PAYSTACK_KEY_IS_PUBLIC` | the value is a `pk_` public key |
| `PAYSTACK_KEY_MALFORMED` | the value contains characters that cannot be sent; re-paste it |
| `PAYSTACK_AUTH_FAILED` | Paystack answered "Invalid key" / 401 for the key the backend holds |
| `PAYSTACK_REJECTED` | Paystack refused the request for another reason; `paystack_message` says why |
| `PAYSTACK_BAD_RESPONSE` | Paystack replied with something that was not JSON |
| `PAYSTACK_TIMEOUT` / `PAYSTACK_UNREACHABLE` | the backend could not reach Paystack in time |
| `PAYSTACK_NO_AUTH_URL` | Paystack replied OK but gave no checkout address |

`[payment-start-failed]` lines add the order number. Logs contain: the code, the endpoint name, the HTTP status, Paystack's message, the key's type/length/fingerprint, and the order number. They never contain the key, authorization headers, request bodies, customer emails or phone numbers.

**Check the Paystack key fingerprint (Windows PowerShell).** To confirm Netlify holds the same key you tested, compute the same fingerprint locally and compare it with the one the admin check shows:
```powershell
$k = Read-Host "Paste your Paystack secret key"
$h = [System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes($k.Trim()))
(($h[0..3] | ForEach-Object { $_.ToString('x2') }) -join '')
```
Eight characters are printed. If they equal the fingerprint in the admin check, Netlify holds the key you tested. If they differ, Netlify holds a different value. (The fingerprint is a one-way hash: it cannot be turned back into the key.)

**Netlify variable settings that matter:** the variable must exist for the **Production** deploy context, its **scopes must include Functions** (and Runtime), and a **new deploy** is needed after any change. Do not wrap the value in quotes.
