# Garage Log

A self-hosted maintenance tracker for cars, motorcycles, bikes and other equipment. Built for
one person, a household or a few friends on a home server, reached over Tailscale.

**Status:** Phase 5 (sharing and portability). Accounts, vehicles with photos, mileage,
maintenance schedules, service history, expenses, files, reports, search, Discord reminders,
sharing, export/import, spreadsheet import and backups. Phase 6 (extras) is next. See [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
for the full plan and [CHANGELOG.md](CHANGELOG.md) for what is done.

## Install with Docker

You need Docker with the Compose plugin.

```bash
git clone <this repo> garage-log
cd garage-log
docker compose up -d --build
```

Open `http://<server-address>:3000`. That works with no settings file. The first visit shows a
setup screen that creates the admin account. To change settings,
copy `.env.example` to `.env`, edit it, and run `docker compose up -d` again.

All data (the database, uploaded files and backups) lives in the Docker volume
`garage-log-data`, mounted at `/data` in the container.

### Settings

Every setting is an environment variable. All are optional; see `.env.example` for details.

| Variable           | Default  | What it does                                                               |
| ------------------ | -------- | -------------------------------------------------------------------------- |
| `GARAGE_LOG_PORT`  | `3000`   | Port on the host that Compose publishes                                    |
| `ALLOWED_ORIGINS`  | (any)    | Comma-separated addresses the app may be opened from                       |
| `BASE_URL`         | (none)   | Public address used in links inside notifications                          |
| `TZ`               | `UTC`    | Time zone for the daily reminder check                                     |
| `NOTIFY_TIME`      | `08:00`  | Local time of the daily reminder check                                     |
| `REGISTRATION`     | `invite` | `invite` or `open` sign-up                                                 |
| `COOKIE_SECURE`    | `auto`   | Secure flag on the login cookie: `auto`, `true` or `false`                 |
| `BACKUP_RETENTION` | `7`      | How many backup copies to keep                                             |
| `DATA_DIR`         | `/data`  | Where data is stored (set by Compose; change only when running without it) |
| `PORT`             | `3000`   | Port the server listens on inside the container                            |

## Accounts

- The first account is the admin. The admin adds people from **Account → Manage users**, either
  by making a single-use invite link (valid 7 days) or by creating the account directly.
- Set `REGISTRATION=open` to let anyone who can reach the app sign up.
- Every vehicle is private to its owner. The admin cannot see other people's vehicles.
  Sharing with other users arrives in Phase 5.
- Forgotten password: the admin sets a new one on that user's page.

## Reminders (Discord)

1. In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.
2. In Garage Log: Account → Notifications → add the URL, then press **Send test**.
3. Each vehicle's **Reminders** tab chooses the channel and which reminders to send.

The check runs every day at `NOTIFY_TIME` in the server's `TZ`, and again whenever mileage or a
service is saved. You get one message when an item becomes due soon, one when it becomes
overdue, then one every 7 days while it stays overdue. If mileage hasn't been updated for
30 days, you get a nudge. Nothing is ever sent twice, even after a restart. Set `BASE_URL` to
include a link to the vehicle. Failed deliveries are listed on the Notifications page and retried.

## Upgrade

```bash
git pull
docker compose up -d --build
```

Database changes run automatically at startup. Before applying them, the app copies the
database to `/data/backups/pre-migration-<time>.db`.

## Back up and restore

**From the app (admin):** Account → Backups → **Download full backup** gives one `.zip` with the
database (a consistent snapshot, safe to take while the app runs) and every uploaded file. The
same page can switch on a **nightly backup** at 03:00 into `/data/backups`, keeping the newest
`BACKUP_RETENTION` copies. Before each upgrade the app also saves `pre-migration-….db` there.

**Restore a backup** onto this or a fresh server:

```bash
docker compose stop
docker run --rm -v garage-log_garage-log-data:/data -v "$PWD":/backup busybox \
  sh -c "rm -rf /data/* && unzip -o /backup/garage-log-backup.zip -d /data && chown -R 1000:1000 /data"
docker compose start
```

(Replace `garage-log-backup.zip` with your file. The volume name is `<folder name>_garage-log-data`;
`docker volume ls` shows it.)

**Without the app:** stop the container and copy the whole volume, for example:

```bash
docker compose stop
docker run --rm -v garage-log_garage-log-data:/data -v "$PWD":/backup busybox tar czf /backup/garage-log-volume.tgz -C /data .
docker compose start
```

## Moving data between instances

Account → **Export and import**:

- **Export** everything you own, one vehicle (its Settings tab), or, as admin, the whole
  instance, as a `.zip`. Discord webhook URLs are only included if you choose "with secrets".
- **Import** a `.zip` from another Garage Log: upload it, check the preview (new, updated,
  unchanged), then choose **Merge** (default), **Import as a copy**, or, as admin, **Full restore**.
  Nothing changes until you confirm. The format is described in
  [docs/EXPORT_FORMAT.md](docs/EXPORT_FORMAT.md).
- **Import from a spreadsheet** (.xlsx or .csv): service history, expenses or mileage readings.
  The app guesses which column is which (and remembers your choices). It previews every row as
  ready, already here, or invalid with a reason. Invalid rows download as a CSV to fix, and each
  import can be undone. Templates are on the same page.

## Sharing

A vehicle's owner shares it from its **Settings** tab with another user, who **can view**
(read-only) or **can edit** (log service, expenses, readings, files and change the schedule).
Ownership can be handed to someone else from the same tab. The admin role does not grant access
to other people's vehicles.

## Accounts

- The first account is the admin. The admin adds people from **Account → Manage users**, either
  by making a single-use invite link (valid 7 days) or by creating the account directly.
- Set `REGISTRATION=open` to let anyone who can reach the app sign up.
- Every vehicle is private to its owner. The admin cannot see other people's vehicles.
  Sharing with other users arrives in Phase 5.
- Forgotten password: the admin sets a new one on that user's page.

## Reminders (Discord)

1. In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.
2. In Garage Log: Account → Notifications → add the URL, then press **Send test**.
3. Each vehicle's **Reminders** tab chooses the channel and which reminders to send.

The check runs every day at `NOTIFY_TIME` in the server's `TZ`, and again whenever mileage or a
service is saved. You get one message when an item becomes due soon, one when it becomes
overdue, then one every 7 days while it stays overdue. If mileage hasn't been updated for
30 days, you get a nudge. Nothing is ever sent twice, even after a restart. Set `BASE_URL` to
include a link to the vehicle. Failed deliveries are listed on the Notifications page and retried.

## Upgrade

```bash
git pull
docker compose up -d --build
```

Database changes run automatically at startup. Before applying them, the app copies the
database to `/data/backups/pre-migration-<time>.db`.

## Back up and restore

The whole app state is the `/data` volume. Full backups from inside the app arrive in Phase 5.
Until then, back up by copying the volume while the app is stopped:

```bash
docker compose stop
docker run --rm -v garage-log_garage-log-data:/data -v "$PWD":/backup busybox tar czf /backup/garage-log-backup.tgz -C /data .
docker compose start
```

To restore, stop the container, replace the contents of `/data` with the backup, and start it:

```bash
docker compose stop
docker run --rm -v garage-log_garage-log-data:/data -v "$PWD":/backup busybox sh -c "rm -rf /data/* && tar xzf /backup/garage-log-backup.tgz -C /data"
docker compose start
```

(The volume name is `<folder name>_garage-log-data`; `docker volume ls` shows it.)

## Tailscale access

Garage Log has no Tailscale integration of its own. It listens on one plain-HTTP port, and
Tailscale on the host makes that port reachable from your other devices.

1. Install Tailscale on the server and on your phone or laptop, signed in to the same tailnet.
2. Start the app with `docker compose up -d`.
3. From another device, open `http://<server-name>:3000` (MagicDNS name) or
   `http://100.x.y.z:3000` (the server's tailnet IP).

**HTTPS with `tailscale serve` (optional).** For an `https://<server>.<tailnet>.ts.net` address
with a real certificate, run this on the server:

```bash
tailscale serve --bg 3000
```

Then open `https://<server-name>.<tailnet-name>.ts.net`. Tailscale handles the certificate and
forwards requests to the app. No app settings are needed; it detects HTTPS from the
`X-Forwarded-Proto` header that Tailscale adds. `tailscale serve status` shows the address.
`tailscale serve --https=443 off` turns it off.

**Locking down addresses (optional).** By default the app answers on any address. To accept only
your own, list them in `.env`:

```
ALLOWED_ORIGINS=http://garage:3000,http://100.101.102.103:3000,https://garage.tail1234.ts.net
```

Each entry is the exact address shown in the browser's address bar, including `http://` or
`https://` and the port (leave the port off when it is 443 for https or 80 for http).

## Development

Requires Node 22.17 or newer (26 recommended).

```bash
npm install
npm run dev
```

| Command               | What it does                                                   |
| --------------------- | -------------------------------------------------------------- |
| `npm run dev`         | Dev server with live reload on http://localhost:5173           |
| `npm test`            | Unit tests                                                     |
| `npm run test:e2e`    | Browser tests (builds the app and runs it on port 4173)        |
| `npm run check`       | Type-check                                                     |
| `npm run lint`        | Formatting and lint checks (`npm run format` fixes formatting) |
| `npm run build`       | Production build into `build/`                                 |
| `npm start`           | Run the production build (`node server.js`)                    |
| `npm run db:generate` | Write a migration after editing `src/lib/server/db/schema.ts`  |
| `npm run db:studio`   | Browse the local database in a web UI                          |

Local data goes in `./data` (ignored by Git); delete that folder to start again from the
setup screen. The HEIC photo test runs only when you point it at an iPhone photo:

```bash
HEIC_SAMPLE=~/Pictures/some-photo.heic npm test
```

The browser tests need Chromium. Either run `npx playwright install chromium` once, or point
them at an installed one:

```bash
CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e
```

Project layout:

```
src/
  routes/            Pages and endpoints (one folder per URL)
  lib/server/        Business logic, database, config — server only
  lib/components/    Reusable UI pieces
  hooks.server.ts    Runs at startup and around every request
drizzle/             SQL migrations, generated from the schema
server.js            Production entry point
docs/                Requirements, decisions, formats
```
