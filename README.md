# GLITCH — DEFY THE CODE

Mobile-first streetwear storefront and merchant console for Nepal. The Next.js App Router application, REST handlers, background worker, validators, seed and tests are JavaScript ES modules. MySQL is authoritative for identities, delivery areas, catalog data, stock and money. Prices are integer paisa (100 paisa = Rs. 1).

## Run locally

Requirements: Node.js 22.12+ with npm, and **XAMPP MySQL** (phpMyAdmin). Docker is not required. The build downloads Orbitron and Inter once through `next/font/google` and serves them from the application thereafter.

1. Start **Apache + MySQL** in the XAMPP Control Panel.
2. Open phpMyAdmin and confirm (or create) database **`glitch_db`** — user `root`, host `localhost`, **blank password**.

```sh
npm ci
npm run env:init
npm run dev:database
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

`dev:database` connects to XAMPP MySQL and runs `CREATE DATABASE IF NOT EXISTS glitch_db`. Default connection:

```dotenv
DATABASE_URL="mysql://root@127.0.0.1:3306/glitch_db"
DB_USERNAME="root"
DB_PASSWORD=""
```

In another terminal, run `npm run worker` and optionally `npm run dev:mail` for local SMTP (1025) with inbox at [http://127.0.0.1:8025](http://127.0.0.1:8025). Open [the store](http://localhost:3000), [admin](http://localhost:3000/admin), or [Swagger UI](http://localhost:3000/api-docs). Use the same hostname as `NEXT_PUBLIC_APP_URL` when submitting forms.

`env:init` refuses to overwrite an existing `.env`. It generates JWT secrets and keeps the XAMPP MySQL defaults. For the requested **local** admin, enter `Admin@123` at the initial-password prompt. The seed creates Scilent Knight (`scilentknight512@gmail.com`, `+9779861252006`), verified, with a cost-12 bcrypt hash. Reseeding never resets an existing admin password. Use a distinct private bootstrap password on a VPS. Remove `SEED_ADMIN_PASSWORD` there after first use.

For schema changes on a development database with shadow-DB permission: `npx prisma migrate dev --name descriptive_name`. Deployment only needs `migrate deploy`.

## Configuration and integrations

Start from `.env.example`. `src/lib/env.js` validates server configuration with Zod; the client never receives signing keys, password hashes, OTPs, SMTP credentials or payment credentials. `.env` and uploaded files are excluded from Git and Docker build contexts.

- Set `NEXT_PUBLIC_APP_URL` to the canonical **HTTPS** origin in production. It controls cookies, gateway return URLs and absolute links. Set two different high-entropy JWT secrets (at least 32 characters each).
- Development mail is intentionally captured locally. For Gmail set `MAIL_HOST=smtp.gmail.com`, `MAIL_PORT=465`, `MAIL_ENCRYPTION=ssl`, the mailbox as `MAIL_USERNAME`/`MAIL_FROM_ADDRESS`, and a fresh app password as `MAIL_PASSWORD`. Quote values containing spaces. Port 465 uses implicit TLS; `tls` selects STARTTLS. Do not copy a live password into `.env.example`.
- The shipped eSewa configuration is the **public EPAYTEST sandbox** profile. Keep the product code, signing key and both endpoint URLs from the same environment. For production use values issued by eSewa.
- Khalti requires a merchant `KHALTI_SECRET_KEY` and its matching `KHALTI_BASE_URL`. ConnectIPS requires the registered merchant ID, app ID, app name, PEM-encoded RSA private key (escaped `\n` accepted), API password, hosted payment URL and verification URL. Register `/api/v1/payments/callback/connectips` on the canonical origin with the merchant. Absent merchant credentials must not be interpreted as a successful payment.
- OTP verification defaults on: six digits, 300-second expiry, 30-second resend cooldown, five wrong attempts per challenge. Password reset uses a separate challenge purpose.
- The worker dispatches transactional mail, schedules releases and reconciles unresolved online attempts. `npm run worker -- --once` runs a single pass for local diagnosis. SMTP acceptance is not proof of inbox delivery; interrupted sends may be retried.

### Reading an order's payment status

The order number identifies the purchase; each gateway attempt has a separate transaction identifier. An eSewa return must match the signed fields and the server-to-server status lookup. Khalti uses its `pidx` lookup; ConnectIPS uses its merchant transaction verification service. A pending or ambiguous result is not a sale. The receipt exposes recovery options without revealing a guest order to someone who knows only its number.

`CONFIRMED` means the order can enter fulfillment. For COD the payment is still `DUE`; delivery records collection. Online captures decrement stock and add ledger entries inside the same transaction. A second capture or a capture arriving after its inventory hold expired is recorded for merchant review rather than silently fulfilling twice. Do not retry a charge to resolve an uncertain refund. Use the merchant portal for gateways without an automated refund API, then reconcile the verified status. Khalti supports a merchant-authorized full refund; some bank payments require the customer's Khalti mobile number.

## Test each stage

1. **JavaScript setup and design:** `npm run lint`; start the site and inspect `/` with reduced motion enabled. Display and body fonts are defined in `src/app/layout.jsx`, token values in `tailwind.config.js` and the global stylesheet.
2. **Shared policy:** `npm test -- tests/validation.test.js tests/address-book.test.js`. The suite covers name normalization, Nepal and international numbers, cumulative password errors, ward bounds, duplicate place names and mismatched parent IDs.
3. **Schema and bootstrap:** `npx prisma validate && npx prisma migrate deploy`, then `npx prisma db seed` twice. Expect **7 / 77 / 753** on both runs. The seed also installs a four-product starter collection with editable SKUs and WebP photography.
4. **Auth:** register from the sign-in sheet, open the local inbox, paste the OTP, then sign out. Retry with the phone number, test reset, and confirm the old password no longer works. A customer must not be able to read `/api/v1/admin/orders`.
5. **Catalog, bag and checkout:** browse `/shop`, choose a size and color, add to the bag, refresh, edit quantity, and check out without signing in. Changing a province clears the district, municipality and ward. A mismatched API submission returns 422 with field errors and a summary.
6. **Payment and fulfillment:** place a COD order and inspect its receipt, inventory movement and captured confirmation email. For eSewa initiate a sandbox payment, finish hosted checkout, then reload the return URL: the order should confirm once. Use a reachable sandbox callback origin and merchant-issued credentials for hosted provider acceptance. A redirect or screenshot alone is never proof of payment.
7. **Admin:** sign in, open `/admin`, change the catalog or homepage, inspect a district-filtered order and download its invoice. Generate the example XLSX with `npm run excel:template`. The admin download uses current categories; preview an invalid row and a valid one, download the rejections, then commit. Prices in Excel are rupees, API prices are paisa.
8. **Contracts and release:** `npm run docs` regenerates `docs/openapi.json`, checks route coverage and fails on unresolved schema references. `npm run build && npm start` serves the production bundle. The interactive explorer is `/api-docs`; the machine-readable document is `/api-docs/json`.

For automated checks:

```sh
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

End-to-end tests require a seeded **local** database and local capture SMTP. They use actual development accounts, orders and inventory; run on a disposable development database. The suite checks 320, 360, 390, 768, 1024 and 1440 px, admin authorization, addresses, order totals and replay behavior. If using a system Edge install, set `E2E_BROWSER_CHANNEL=msedge`. `.github/workflows/verify.yml` provisions a fresh MySQL 8.4 database for CI. A Lighthouse target is not a measured score; run mobile Lighthouse against the deployed HTTPS origin and representative catalog images.

## Shared validation

```js
import { capitalizeName, formValidation } from "@/lib/validation/formValidation";

const data = { ...input, firstName: capitalizeName(input.firstName), lastName: capitalizeName(input.lastName) };
const { valid, errors, summary } = formValidation.register.validate(data);
```

`errors` maps field names (including dotted variant paths) to arrays. `summary` lists all failed rules. Frontend forms capitalize names on blur and display both structures after an unsuccessful submit. Backend services normalize again before saving. For addresses call `formValidation.address.validate(input, { province, district, municipality })`. The server resolves these three records by ID from its own database, never from client-supplied names, hierarchy, or ward counts.

### Updating the Nepal address book

Edit **`prisma/data/nepal-address-book.json`**, preserving IDs, keys and parent relationships, then re-run `npx prisma db seed`. The importer checks the dataset before writing; it inserts in chunks of 500 and updates changed fields in dependency order inside a transaction. It rejects missing, duplicate or retired IDs rather than silently deleting a referenced place. Change the count assertions as a reviewed schema/data change if an official boundary revision changes the totals. Rebuild or expire the address-book cache after publishing updates (shared cache TTL: one day). Old orders retain the original printed delivery names and address details.

## Source map

```text
src/app/                  Store pages, customer account, admin and API docs
src/app/api/v1/           REST Route Handlers with adjacent @swagger contracts
src/components/store/     Campaign, shopping navigation and search
src/components/commerce/  Account sheets, persistent bag and purchase flow
src/components/address/   Lazy-loading searchable Nepal address cascade
src/components/ui/        Brand SVGs, image/text effects and UI primitives
src/lib/validation/       Browser-safe policies and Zod integration
src/lib/admin/            Merchant queries, transactions, uploads and Excel
src/lib/payments/         Provider adapters and verification protocol
prisma/                   Schema, SQL migrations, address source and seed
scripts/                  Developer setup, docs, template and background worker
docs/openapi.json          Generated OpenAPI 3 contract
tests/                    Unit, service and Playwright acceptance tests
deploy/                   PM2 process configuration and Nginx site
```

## VPS deployment

1. Use a non-root deployment account. Check out the repository, install Node.js and MySQL 8, create `glitch_db` (utf8mb4) and a database-scoped merchant application login. Keep MySQL and the application server on private interfaces. Back up the DB **and** `public/uploads`, and preserve the upload directory across releases.
2. Install with `npm ci`; configure `.env` with the production origin, SMTP, private bootstrap credentials and approved merchant accounts. Protect the file with `chmod 600 .env`. Run `npx prisma migrate deploy`, `npx prisma db seed`, `npm test`, `npm run lint`, and `npm run build`. A build host needs HTTPS access to Google Fonts and the Prisma engine downloads on first install.
3. Install PM2, then from the repository root run `pm2 start deploy/ecosystem.config.json && pm2 save`. Run `pm2 startup` and follow its printed service-install command. `pm2 status` should show both `glitch-web` and `glitch-worker`. Use `pm2 logs glitch-worker` for mail/reconciliation errors. The web server binds to loopback; Nginx overwrites the trusted real-IP header.
4. Set the real domain in `deploy/nginx.conf`, install it in `/etc/nginx/sites-available/glitch`, enable the site, then `nginx -t && systemctl reload nginx`. Point DNS to the VPS. Run `certbot --nginx -d your-domain.example --redirect` and `certbot renew --dry-run`. Only ports 80/443 need public web access.
5. For updates deploy from a reviewed Git revision, install the lockfile, migrate, build and `pm2 reload deploy/ecosystem.config.json --update-env`. Test a fresh customer session, an admin-only page, an OTP, a COD order, sandbox callbacks and the invoice before enabling live providers.

**Container alternative:** build with `docker build --secret id=glitch_env,src=.env -t glitch-store .`. The BuildKit secret is mounted only for the build. Run one web container with `--env-file .env -p 127.0.0.1:3000:3000 -v glitch-uploads:/app/public/uploads` and one worker container from the same image with command `node scripts/worker.js`. On a Docker network, use the MySQL service hostname and **container port 3306** in `DATABASE_URL`, and `mailpit:1025` for local SMTP. Do not use loopback container addresses to reach another container. Apply migrations with the same image/configuration prior to starting the new release.
