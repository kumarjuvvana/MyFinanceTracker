# Vercel and Supabase Configuration

This note records the MyFinanceTracker deployment settings and how to recreate them. Secret values are intentionally omitted; do not put passwords, API keys, or full database connection strings in this file.

## Project references

- **GitHub repository:** `kumarjuvvana/MyFinanceTracker`
- **Vercel project:** `myfinance-tracker`
- **Supabase project reference:** `ijgxodotgscoldjevpwp`
- **Supabase project URL:** `https://ijgxodotgscoldjevpwp.supabase.co`
- **Vercel production URL:** `https://myfinance-tracker-lac.vercel.app`

The browser does not connect directly to PostgreSQL. Vercel API routes use server-side environment variables to connect to Supabase.

## Vercel build settings

In the Vercel project, use:

- **Framework preset:** Vite
- **Build command:** `npm run build`
- **Output directory:** `dist`
- **Production branch:** `main`

Pushing a commit to `main` triggers a Vercel deployment. Environment-variable changes apply to new deployments, so redeploy after changing variables. Select **Production** for the live site; also select **Preview** if preview deployments need the same feature.

## Environment variables

Configure these under **Vercel → Project → Settings → Environment Variables**. Use the exact names shown.

| Variable | Required | Value / purpose | Handling |
|---|---:|---|---|
| `SUPABASE_URL` | Yes | `https://ijgxodotgscoldjevpwp.supabase.co` | Server-side. Leave the existing value unchanged when configuring PostgreSQL access. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | The service-role secret key for this same Supabase project. | Secret; server-only. Never prefix with `VITE_`, expose to the browser, or commit it. |
| `DATA_ACCESS_PASSWORD` | Yes | The shared Daybook sign-in passphrase. Use a strong, private value at least 16 characters long. | Secret. It is the app login password, not the PostgreSQL password. |
| `CRON_SECRET` | Yes for scheduled jobs | A random secret used to authorize `/api/asset-prices` and `/api/gmail-schedules`. | Secret; server-only. Store the same value in Supabase Vault for the Gmail cron job. |
| `SUPABASE_DB_URL` | Optional | Supabase **Transaction pooler** PostgreSQL URI for the same project. | Secret; server-only. Used by Database manager and Hosting & storage. |
| `SUPABASE_DB_CA_CERT_BASE64` | Optional | Base64-encoded contents of the Supabase database CA certificate file. | Server-only. Used to verify the PostgreSQL server certificate while TLS verification remains enabled. |
| `FINANCE_SOURCE_DB_URL` | Optional | Transaction-pooler PostgreSQL URI for the separate MyFinanceTracker Supabase project, using the `finance_reports_reader` role. | Secret; server-only. The role should have only the selected-column `SELECT` grants and RLS policies scoped to the intended reporting access. |
| `FINANCE_SOURCE_DB_CA_CERT_BASE64` | Optional | Base64-encoded PEM CA certificate for the external finance source database. | Server-only. Used to verify the PostgreSQL server certificate; TLS verification remains enabled. |
| `VITE_GOOGLE_CLIENT_ID` | Required for Gmail connectors | Google OAuth web client ID for the Gmail connector. Transaction sync and Statement Injection Tool request read-only access; scheduled email requests send access separately. | Browser-visible client ID; not a client secret. |
| `GOOGLE_CLIENT_SECRET` | Required for scheduled Gmail email and Statement Injection Tool Gmail | Client secret for the same Google OAuth Web application as `VITE_GOOGLE_CLIENT_ID`. | Secret; server-only. Never prefix with `VITE_`, expose to the browser, or commit it. |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | Required for scheduled Gmail email | Base64-encoded random 32-byte key used to encrypt the Gmail refresh token before storing it in Supabase. | Secret; server-only. Back it up securely; changing it makes the saved Gmail connection unreadable. |
| `GMAIL_OAUTH_REDIRECT_URI` | Required for scheduled Gmail email | `https://myfinance-tracker-lac.vercel.app/api/gmail-oauth-callback` | Server-side callback URL. Register this exact URL as an Authorized redirect URI in Google Cloud. |
| `STATEMENT_TOOL_ENCRYPTION_KEY` | Required for Statement Injection Tool secrets | A cryptographically random, Base64-encoded 32-byte key. | Secret; server-only. Encrypts statement PDF passwords and Gmail refresh credentials before database storage. Back it up securely; rotating it without re-encrypting stored rows makes them unreadable. |
| `STATEMENT_GMAIL_OAUTH_REDIRECT_URI` | Required to connect Gmail for Statement Injection Tool | `https://myfinance-tracker-lac.vercel.app/api/statement-tool-oauth-callback` | Server-side callback URL. Register this exact URL as an Authorized redirect URI in Google Cloud. |
| `TWELVE_DATA_API_KEY` | Optional | Twelve Data API key for stock-price requests. | Secret; server-only. |
| `GOLDAPI_IO_API_KEY` | Required for gold refresh | GoldAPI.io API key used to fetch the 24K INR gold price. | Secret; server-only. Never prefix with `VITE_` or expose it to the browser. |
| `SAFEGOLD_SELL_RATE_MULTIPLIER` | Optional | Estimated SafeGold sell-rate adjustment over GoldAPI.io's 24K spot quote; defaults to `1.045` and must be between `1` and `1.15`. | Server-side estimate configuration, not an official SafeGold rate. Adjust only using a verified SafeGold quote. |

Do not configure the following local-development variables in Vercel:

| Variable | Purpose |
|---|---|
| `SUPABASE_DEV_DB_URL` | Direct PostgreSQL URI for a separate Supabase development project. |
| `SUPABASE_DEV_PROJECT_REF` | Reference used by local database scripts to ensure they target that development project. |
| `LOCAL_AUTH_BYPASS` | Local-only troubleshooting switch. Keep it `false` or unset in Vercel; never enable it in production. |

Generate `STATEMENT_TOOL_ENCRYPTION_KEY` locally with Node.js, then enter the output directly in the server environment settings. Do not commit the generated value:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64') + '\n')"
```

Use the same value for Production and Preview if both deployments must read the same saved statement credentials. Changing it requires re-encrypting the stored secrets first.

Reports can optionally read selected columns from the separate MyFinanceTracker Supabase project: payments, incomes, recurring transactions, budget targets, debt loans, monthly balance snapshots, shopping lists, and shopping items. The authenticated `/api/finance-source` endpoint allows only these fixed datasets, applies optional date filters, uses a read-only transaction, and never writes or copies rows. It does not filter by `user_id`; PostgreSQL RLS remains active, so the `finance_reports_reader` policies determine which rows the role can see. For single-user use, the policies can allow all rows for this dedicated read-only role while keeping the selected-table/column grants restricted. Do not disable RLS or grant `BYPASSRLS`. Notes, addresses, references, and other unneeded fields are not granted. Configure the source database URI only in server-side variables; never put it in a `VITE_` variable or share it in chat. If the source is missing or unavailable, local reports continue and the external-data screen shows the configuration error.

If the external database uses a CA certificate that is not already trusted by the Node runtime, set `FINANCE_SOURCE_DB_CA_CERT_BASE64` to the Base64-encoded PEM certificate. The client always verifies the server certificate; do not disable TLS verification.

For local development, copy `.env.example` to `.env.local` and use the local values there. `.env.local` is ignored by Git. Never reuse production database credentials as development credentials unless you intentionally choose to target production.

## PostgreSQL connection and CA certificate

1. In Supabase, open project `ijgxodotgscoldjevpwp`, choose **Connect**, then choose **Transaction pooler**. This mode is intended for short-lived serverless connections.
2. Copy the full URI provided by Supabase. Its host, port, and username must be copied exactly; the pooler username includes the project reference. The current project’s pooler details shown during setup were:
   - Host: `aws-0-eu-west-1.pooler.supabase.com`
   - Port: `6543`
   - Username: `postgres.ijgxodotgscoldjevpwp`
3. Replace only the URI’s password placeholder with the existing Supabase **database password**. Do not select **Reset database password** just to configure this URI. URL-encode reserved characters in the password.
4. In Supabase, open **Database → Settings → SSL Configuration** and download the project CA certificate.
5. In PowerShell, convert the downloaded certificate to Base64 (adjust the path and filename if needed):

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\Downloads\prod-ca-2021.crt")) | Set-Clipboard
   ```

6. In Vercel Environment Variables, set:
   - `SUPABASE_DB_URL` to the complete Transaction pooler URI.
   - `SUPABASE_DB_CA_CERT_BASE64` to the Base64 text copied to the clipboard.
7. Leave `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` unchanged. Save the variables for Production (and Preview if needed), then redeploy.
8. When the deployment reports **Ready**, test Database manager and Hosting & storage.

The CA certificate is supplied to the Node PostgreSQL client as a trusted CA. Certificate verification is not disabled. Do not use `rejectUnauthorized: false` as a workaround.

Changing the database password in Supabase is different from putting that password into a URI. If you reset the password, update every direct PostgreSQL connection string that uses it, including `SUPABASE_DB_URL` and any development or external tools. The normal Supabase API key is separate from the PostgreSQL password.

## Database schema and Storage

- Vercel deployments do **not** run Supabase migrations automatically.
- Apply only the repository migration(s) needed for the features being deployed. Back up data and review a migration before running it in the Supabase SQL Editor.
- The core normalized-storage setup is in `supabase/migrations/20261105010000_normalize_daybook_storage.sql`.
- Apply `supabase/migrations/20261120100000_add_devotional_songs.sql` in the Supabase SQL Editor before deploying code that saves devotional songs. This stores songs in their own protected collection and prevents older Daybook clients that omit the collection from deleting them.
- Apply `supabase/migrations/20261218143000_fix_ai_tools_registry_replace.sql` in the Supabase SQL Editor to enable AI Tools & Development registry saves. It replaces the save RPC with explicit predicates on its table-clearing deletes.
- Apply `supabase/migrations/20261229120000_add_statement_tool_settings.sql` before opening Statement Injection Tool. Its normalized tables store account/date/database selections, encrypted per-account and per-document PDF passwords, and the encrypted Gmail refresh credential. The server API requires the Daybook session and uses the Supabase service role; direct browser access is denied by RLS and table grants.
- Apply `supabase/migrations/20261229130000_add_statement_tool_review_queue.sql` after the statement settings migration to enable the configured server-side review destination. Gmail PDF search uses the saved account/date criteria; PDF attachment bytes and decryption remain in the authenticated server API. Extracted rows are compared with the current bank-account ledger before a confirmed import.
- Apply `supabase/migrations/20261229170000_add_user_profile_identity_fields.sql` after the base user profile migration to save PAN, Aadhaar, Voter ID, and driving licence numbers. These four profile columns are not application-encrypted; only add sensitive identity details if that storage model is acceptable.
- Private document object storage is configured by `supabase/migrations/20261106130000_add_private_document_storage.sql`; the bucket is private and named `daybook-documents`.
- Other feature migrations are listed under `supabase/migrations/`. A migration existing in Git does not prove it has been applied to the live Supabase project.
- The app stores records in the Supabase database and document files in Supabase Storage. Vercel's deployment filesystem is not the persistent data store.
- Automated asset price updates use one Vercel Cron entry in `vercel.json` (weekly Friday at 17:30 UTC, or about 23:00 in India), which is compatible with the Hobby plan. Hobby timing may vary by up to 59 minutes. Choose which supported asset classes are enabled in Asset manager → Price automation; there are no separate per-class timers.
- Vercel Hobby allows Cron jobs on every plan, with a minimum interval of once per day; weekly execution is supported. Cron calls use Serverless Function invocations and count toward the plan’s normal function usage. The price automation API uses one endpoint; market-data and scheduled-Gmail URLs are rewrite aliases to shared handlers. With the optional external finance data endpoint, the deployment uses 12 functions, matching Hobby’s 12-function limit.
- Apply `supabase/migrations/20261113130000_add_scheduled_asset_price_updates.sql` in the Supabase SQL Editor before using Price automation. It creates the asset price history, schedule, and run tables and the server-only function that updates the normalized asset records.
- Provider-supported scheduled prices are Stocks (Yahoo Finance, with the configured Twelve Data fallback), Mutual fund (AMFI), and NPS (NPS Trust). Other asset types, including bank accounts, are not automatically priced.
- Scheduled Gmail delivery supports one-time, daily, and weekly schedules explicitly saved in Daybook. Supabase `pg_cron` and `pg_net` call the protected Vercel `/api/gmail-schedules` endpoint every minute; the job only sends saved schedules whose chosen time is due, and sends nothing when there are no due schedules. Enable the `pg_cron`, `pg_net`, and `supabase_vault` extensions, apply `supabase/migrations/20261113190000_add_scheduled_gmail_reminders.sql`, then create two Supabase Vault secrets named `daybook_gmail_cron_url` and `daybook_gmail_cron_secret`. Set their values to `https://myfinance-tracker-lac.vercel.app/api/gmail-schedules` and the same value configured as Vercel `CRON_SECRET`, respectively. Schedule the job in SQL Editor:

  ```sql
  select cron.schedule(
    'daybook-gmail-reminders',
    '* * * * *',
    $job$
    select net.http_get(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'daybook_gmail_cron_url'),
      headers := jsonb_build_object(
        'Authorization',
        'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'daybook_gmail_cron_secret')
      ),
      timeout_milliseconds := 60000
    );
    $job$
  );
  ```

  The email is eligible at its saved IST time and is checked at the next minute tick. Keep the cron request under the 60-second function limit by setting `timeout_milliseconds := 60000`; the app also caps each Gmail run to a small due-job batch so a slow provider or refresh-token fetch cannot leave rows stuck in `sending`. Use `cron.unschedule` to remove the job. Do not put secret values in Git or the SQL command.

## Database manager write safeguards

The guarded SQL console is part of the current source changes and is available only after a Vercel deployment containing those changes reports **Ready**. It does not provide table-edit controls or execute SQL automatically when opening the screen.

- It accepts one `SELECT`, `INSERT`, `UPDATE`, or `DELETE` statement at a time.
- Table names must be qualified as `public.<table>`.
- `SELECT` requires a literal `LIMIT` from 1 to 100 and runs inside a read-only transaction.
- `INSERT` is limited to 100 `VALUES` rows.
- `UPDATE` and `DELETE` require a `WHERE` clause.
- Before a statement runs, the server parses and validates it; the screen shows the exact statement for review.
- Every write requires checking an acknowledgement and typing its command-specific phrase (`EXECUTE INSERT`, `EXECUTE UPDATE`, or `EXECUTE DELETE`).
- DDL (including `CREATE TABLE`), transaction commands, multiple statements, CTEs/subqueries, function calls, `RETURNING`, `ON CONFLICT`, and the protected Daybook core tables are blocked.
- Writes are permanent and bypass the Daybook archive. Database triggers or foreign-key cascades may change linked data. Download a JSON backup before using write statements.
- The confirmation step helps prevent accidental execution; it is not separate user authorization. Anyone with the shared Daybook password can use the screen.

## Security checklist

- Keep `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, and `DATA_ACCESS_PASSWORD` out of Git, screenshots, chat messages, and browser-prefixed variables.
- Keep `STATEMENT_TOOL_ENCRYPTION_KEY` server-only and backed up. It protects Statement Injection Tool PDF and Gmail credentials with AES-256-GCM; the browser receives only the linked Gmail address and PDF-key mapping metadata, never stored secrets.
- Statement Injection Tool keeps prompted PDF passwords only in page memory for the active review session. The server tries encrypted account/document mappings first, and does not return their plaintext to the browser. Confirmed imports update the selected bank-account records; the Review queue destination stores normalized pending rows in `statement_tool_review_transactions`.
- Do not add `VITE_` to server secrets. Vite-prefixed variables are exposed to browser code.
- If a secret was exposed, rotate it in its issuing service and update Vercel; redeploy afterward.
- Limit Vercel access and protect the shared Daybook password. The app uses one shared password, not separate user accounts.
- After configuration changes, check the newest deployment and newest function log entry; older log events do not show whether a new setting works.
