# Garage Log

A self-hosted maintenance tracker for cars, motorcycles, bikes and other equipment. Built for
one person, a household or a few friends on a home server, reached over Tailscale.

**Status:** Phase 6 (extras) complete. Accounts, vehicles with photos, mileage, maintenance
schedules, service history, expenses, files, reports, search, Discord and webhook reminders,
sharing, export/import, spreadsheet import, backups, fuel log, recurring costs, saved
templates, projects board, specs sheet, components, inspection checklists, home-screen install
and a REST API. Phase 7 (Strava and Garmin sync) is next. See [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
for the full plan and [CHANGELOG.md](CHANGELOG.md) for what is done.

## Install with Docker

You need Docker with the Compose plugin. There are two ways: run the published image (best for
a server, and it can update itself), or build from the source.

### From the published image (servers)

Each release is published to GitHub's container registry for amd64 and arm64. On the server:

```bash
sudo mkdir -p /opt/garage-log && cd /opt/garage-log
# Copy deploy/compose.yaml and .env.example from this repository into this folder, then:
sudo cp .env.example .env
```

Edit `.env` and set `GARAGE_LOG_IMAGE` to the image (`ghcr.io/<github-name>/garage-log`).
If the image is private, log in once so Docker can pull it. Use a GitHub _classic_ personal
access token with only the `read:packages` scope (it can read images and nothing else):

```bash
sudo docker login ghcr.io -u <github-name>
```

Then start it with `sudo docker compose up -d`.

**Automatic updates.** A systemd timer pulls the image tagged `stable` every night and restarts
the app only when there is a new release:

```bash
sudo cp deploy/garage-log-update.service deploy/garage-log-update.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now garage-log-update.timer
```

`systemctl list-timers garage-log-update` shows the next run. `sudo systemctl start
garage-log-update` updates now, and `journalctl -u garage-log-update` shows what happened. If
you installed somewhere other than `/opt/garage-log`, change `WorkingDirectory` in the service
file. To stop following new releases, set `GARAGE_LOG_TAG` to an exact version (such as `0.8.0`).

Nothing outside the server ever connects in: the server only reaches out to the registry.

### From the source

```bash
git clone <this repo> garage-log
cd garage-log
docker compose up -d --build
```

### First run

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
- Every vehicle is private to its owner unless shared (see Sharing). The admin cannot see other
  people's vehicles.
- Forgotten password: the admin sets a new one on that user's page.

## Reminders (Discord or webhook)

1. In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.
2. In Garage Log: Account → Notifications → add the URL, then press **Send test**.
3. Each vehicle's **Reminders** tab chooses the channel and which reminders to send.

The check runs every day at `NOTIFY_TIME` in the server's `TZ`, and again whenever mileage or a
service is saved. You get one message when an item becomes due soon, one when it becomes
overdue, then one every 7 days while it stays overdue. If mileage hasn't been updated for
30 days, you get a nudge. Nothing is ever sent twice, even after a restart. Set `BASE_URL` to
include a link to the vehicle. Failed deliveries are listed on the Notifications page and retried.

**Generic webhook:** choose "Generic webhook (JSON)" as the channel type to have reminders POSTed
to any `http(s)` address, such as a Home Assistant webhook automation or your own script:

```json
{
	"app": "Garage Log",
	"version": "0.7.0",
	"sentAt": "2026-11-27T15:00:00.000Z",
	"title": "Tacoma",
	"url": "https://garage.example.ts.net/assets/…",
	"severity": "overdue",
	"items": [{ "label": "Engine oil and filter", "text": "312 mi overdue" }],
	"footer": "Garage Log"
}
```

`severity` is `overdue`, `due_soon` or `info`; `url` is null without `BASE_URL`. The address is
treated as a secret, and redirects are not followed.

## Fuel, recurring costs and templates

- **Fuel log:** switch it on in a vehicle's **Settings → Sections**. Each fill-up records the
  odometer, amount and price, and adds a mileage reading and a fuel expense. Economy (mpg, UK mpg
  or L/100 km, from your volume preference) is measured between full tanks; tick "I missed
  logging the fill-up before this one" when there is a gap. Fill-ups can also be imported from a
  spreadsheet.
- **Recurring costs:** Expenses tab → **Add a recurring cost** (weekly, monthly, every 3 months or
  yearly). An expense is entered on each date; a first date in the past fills in the entries since
  then. Sold or archived vehicles stop collecting entries.
- **Your own starter schedule:** Schedule tab → **Save this schedule as my template**. It is offered
  when you add a vehicle and on any vehicle's starter schedule, with intervals converted between
  miles and kilometres. Manage them under Account → My templates.

## Projects, specs, components and inspections

- **Projects** (a vehicle's Projects tab): a board for planned work such as upgrades, repairs to
  get to and restorations. Start it with one tap (To-Do, In progress, Done), then add, rename,
  reorder or delete columns and choose which is the done column. "Use these columns for my new
  boards" saves your set. Drag cards between columns on a computer, or use each card's **Move
  to** menu on a phone. A card holds Markdown notes, a checklist, parts (with a running total
  against its budget), links and files, and can be linked to a schedule item. Moving a card to
  the done column offers to log it as a service record with its parts and cost, which is
  optional. Done cards fold away after 30 days but stay searchable. Tick "Remind me" to get a
  reminder a week before the target date and when it passes. **Projects** on the garage page
  shows cards from every vehicle.
- **Specs** (Specs tab): your reference sheet of capacities, torque values, part numbers,
  pressures and bike setup. "Add starter groups" fills in groups and labels for the vehicle
  type with blank values; the app never supplies values itself. Pin entries (★) to show them on
  the Overview. On a schedule item, "Choose specs to show with this item" links entries, which
  then appear when you log that service.
- **Components** (Components tab): parts with their own life, such as tire sets, chains,
  batteries and forks. Install one with the date (the latest reading is used unless you type
  one), remove it to the shelf, move it to another vehicle, or retire it. Each keeps its own
  lifetime miles, kilometres or hours, and shows cost per mile or hour. Each move can also be
  logged in the service history. A schedule item can **count use on** a component ("replace
  the chain every 1,500 mi on this chain"). It then reminds you like any other item.
- **Inspections** (Inspections tab): run a checklist such as a pre-ride or pre-trip check on
  your phone, answering each item pass, fail or N/A, with a note and photo for failures. It is
  saved as a dated inspection. Each failed item offers a project card to plan the fix, or a
  service record. Built-in checklists depend on the vehicle type; make your own under Account →
  My templates.

## Phone home screen

Open the app in the phone's browser and choose **Add to Home Screen** (Safari: Share menu;
Chrome: ⋮ menu). It opens full-screen like an app. An internet or tailnet connection is still
needed; there is no offline mode.

## REST API (Home Assistant and scripts)

Create a token under **Account → API tokens**. It is shown once; send it as
`Authorization: Bearer glt_…`. A token can do what its user can, no more. The description is at
`/api/v1/openapi.json`.

| Method and path                     | What it does                                          |
| ----------------------------------- | ----------------------------------------------------- |
| `GET /api/v1/assets`                | Your vehicles with their due status                   |
| `GET /api/v1/assets/{id}`           | One vehicle with meters and every schedule item       |
| `GET /api/v1/due`                   | Items due soon or overdue, with `overdueCount`        |
| `POST /api/v1/assets/{id}/readings` | Add a mileage reading: `{"value": 48250}`             |
| `POST /api/v1/assets/{id}/service`  | Log a service: `{"items": [{"scheduleItemId": "…"}]}` |

Home Assistant sensor for the overdue count (in `configuration.yaml`):

```yaml
sensor:
  - platform: rest
    name: Garage overdue
    resource: http://garage.local:3000/api/v1/due
    headers:
      Authorization: Bearer glt_your_token
    value_template: '{{ value_json.overdueCount }}'
```

Post a mileage reading from a script:

```bash
curl -X POST http://garage.local:3000/api/v1/assets/ASSET_ID/readings \
  -H "Authorization: Bearer glt_your_token" -H "Content-Type: application/json" \
  -d '{"value": 48250}'
```

The asset ID is in the vehicle page's address. If you set `ALLOWED_ORIGINS`, the address scripts
use must be on that list too. The API ignores the login cookie, so it only works with a token.

## Upgrade

**Published image:** the nightly timer does it. To update by hand:

```bash
cd /opt/garage-log
sudo docker compose pull && sudo docker compose up -d
```

**From the source:**

```bash
git pull
docker compose up -d --build
```

Database changes run automatically at startup. Before applying them, the app copies the
database to `/data/backups/pre-migration-<time>.db`.

**Rolling back** a published image: set `GARAGE_LOG_TAG` in `.env` to the previous version
(such as `0.7.0`) and run `sudo docker compose up -d`. If the newer version had changed the
database, an older app cannot read it. Restore the `pre-migration` copy as described below.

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

(Replace `garage-log-backup.zip` with your file. The volume name is `<folder name>_garage-log-data`, or always `garage-log_garage-log-data` with `deploy/compose.yaml`;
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
  instance, as a `.zip`. Webhook URLs are only included if you choose "with secrets"; API tokens
  never are.
- **Import** a `.zip` from another Garage Log: upload it, check the preview (new, updated,
  unchanged), then choose **Merge** (default), **Import as a copy**, or, as admin, **Full restore**.
  Nothing changes until you confirm. The format is described in
  [docs/EXPORT_FORMAT.md](docs/EXPORT_FORMAT.md).
- **Import from a spreadsheet** (.xlsx or .csv): service history, expenses, mileage readings or
  fill-ups.
  The app guesses which column is which (and remembers your choices). It previews every row as
  ready, already here, or invalid with a reason. Invalid rows download as a CSV to fix, and each
  import can be undone. Templates are on the same page.

## Sharing

A vehicle's owner shares it from its **Settings** tab with another user, who **can view**
(read-only) or **can edit** (log service, expenses, readings, files and change the schedule).
Ownership can be handed to someone else from the same tab. The admin role does not grant access
to other people's vehicles.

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

### Continuous integration and releases

GitHub Actions runs lint, type-check, unit tests, browser tests and a Docker build on every
push and pull request ([.github/workflows/ci.yml](.github/workflows/ci.yml)). Dependabot opens
weekly pull requests to update actions, npm packages and the base image.

To release:

1. Set the version in `package.json` (`npm version 0.9.0 --no-git-tag-version`) and move the
   CHANGELOG heading from "unreleased" to the date. Commit.
2. Tag and push: `git tag v0.9.0 && git push origin main v0.9.0`.

The release workflow ([.github/workflows/release.yml](.github/workflows/release.yml)) runs the
full CI again, checks the tag matches `package.json`, builds for amd64 and arm64, and publishes
`ghcr.io/<github-name>/garage-log` with tags `0.9.0`, `0.9` and `stable`. On a public
repository it also attaches a signed provenance record, which can be checked with
`gh attestation verify oci://ghcr.io/<github-name>/garage-log:0.9.0 --owner <github-name>`.
A pre-release tag such as `v0.9.0-rc.1` is published under its own tag only, never as `stable`.

The first release creates the package as private. To pull without logging in, make it public
under the package's settings on GitHub.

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
deploy/              Server compose file and the nightly update timer
```
