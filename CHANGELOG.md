# Changelog

All notable changes are listed here. Versions match the Git tags and the version
recorded in export files. 0.8.0 is the first published release; earlier versions were
development milestones and were not tagged.

## 0.8.0 — Phase 6b: Extras, second half (2026-11-28)

- Projects board per vehicle: customizable columns (add, rename, reorder, delete, choose the
  done column, save as your default), cards with Markdown notes, type, priority, target date,
  budget, checklist, parts (status and total against budget), links and files, linked schedule
  items. Drag and drop on desktop, a Move to menu on touch. Finishing a card optionally creates a
  service record (with its expense and the card's files). Done cards fold away after 30 days and
  stay searchable. Optional target-date reminders. A garage-wide projects view.
- Specs sheet per vehicle: groups of label/value/note entries with starter groups per vehicle
  type (blank values), reordering, pinning to the Overview, and links from schedule items
  (shown on the item and when logging its service).
- Component tracking: install, remove, move between vehicles and retire, with lifetime use per
  unit and cost per mile or hour. Schedule items can be measured on a component's own use,
  through the same due logic as other items. Moves can be logged as service lines.
- Inspection checklists: built-in per vehicle type and your own, run on a phone with pass / fail
  / N/A, notes and photos. Failed items become project cards or service records.
- Export format version 3 (adds all of the above).
- Releases: pushing a version tag runs CI and publishes the image for amd64 and arm64 to the
  GitHub container registry (tags `x.y.z`, `x.y` and `stable`) with signed provenance. A
  server compose file and a nightly systemd update timer (`deploy/`). CI actions pinned to
  exact commits, read-only by default; Dependabot for actions, npm and the base image.

## 0.7.0 — Phase 6a: Extras, first half

- Fuel log, switched on per vehicle: fill-ups with odometer, amount, price and full/partial
  tank; each adds a mileage reading and a fuel expense. Economy between full tanks in mpg, UK mpg
  or L/100 km. Fill-ups can be imported from a spreadsheet.
- Recurring costs (weekly, monthly, quarterly, yearly) that enter an expense on each date,
  backfilling from a past start date. Deleted entries are not recreated.
- Save a vehicle's schedule as your own starter template; offered when adding a vehicle and on
  the starter schedule, converted between miles and km. Account → My templates.
- Web app manifest and icons, so the app can be added to a phone's home screen.
- REST API under /api/v1 with personal access tokens (Account → API tokens): list assets, get
  one asset, due and overdue items with counts, add a meter reading, log a service. OpenAPI
  description at /api/v1/openapi.json.
- Generic webhook notification channel posting reminders as JSON.
- Export format version 2 (adds fill-ups, recurring rules and saved templates).
- Fixes: long URLs in error messages no longer widen the page on phones.

## 0.6.0 — Phase 5: Sharing and portability

- Share a vehicle with other users as viewer or editor, change or remove access, and transfer
  ownership (the previous owner keeps edit access).
- Export as a .zip (manifest, data and files): one vehicle, everything you own, or the whole
  instance (admin), with webhook URLs only when asked. Format documented in docs/EXPORT_FORMAT.md.
- Import with full validation and a preview (new / updated / unchanged per table), then merge
  (newer copy wins), import as a copy (new IDs), or full restore (admin). One transaction; a
  failure changes nothing and names the bad record. Large files stream to disk.
- Spreadsheet import (.xlsx, .csv) for service history, expenses and readings: guessed and
  remembered column mapping, tolerant dates (asks when day/month is ambiguous), money and
  mileage parsing, preview with ready / already here / invalid rows, invalid rows as CSV,
  duplicate detection on re-import, matching work to schedule items, templates, and undo.
- Backups: download a full backup (database snapshot plus uploads), optional nightly backups
  in /data/backups keeping BACKUP_RETENTION copies, and README restore steps.
- Tests: an automatic check that a viewer (and a stranger) can change nothing through any
  vehicle or file route; the export → import → export round trip; backup restore; sharing.
- Requests are limited to 130 MB each (except the streaming import upload).

## 0.5.0 — Phase 4: Notifications

- Discord notification channels: add a webhook, send a test, choose a default, delete. Webhook
  URLs are shown only by their last four characters and never logged.
- Reminders when an item becomes due soon and when it becomes overdue, repeated every 7 days
  while it stays overdue (until done, snoozed or skipped), and a nudge when mileage hasn't been
  updated for 30 days. An optional weekly digest on Mondays.
- One message per vehicle per check, coloured by severity, with a link when BASE_URL is set.
- A daily check at NOTIFY_TIME (new setting, default 08:00, in the server's time zone), plus a
  check whenever mileage or a service is saved. Catches up if the server was off at that time.
- A delivery log prevents duplicates (including after a restart), retries failures up to 5
  times, honours Discord's rate limits, and shows failed deliveries on the Notifications page.
- Per-vehicle Reminders tab: which channel (or none) and which kinds of reminder. Vehicles shared
  with you stay quiet until you switch them on. Individual schedule items can be muted.

## 0.4.0 — Phase 3: Expenses and files

- Expenses with date, amount, category (built-in or your own), vendor, kind of work, tags and
  note; an Expenses tab with filters (dates, category, kind, tag), totals and CSV download.
- A service record's cost is saved once, as its linked expense, and kept in step when the record
  is edited or deleted.
- Files on vehicles, service records and expenses: photos (JPEG, PNG, WebP, iPhone HEIC) and PDFs
  up to 125 MB, several at a time. Photos are turned upright and stripped of location data; HEIC
  is stored as JPEG. Thumbnails open in a full-screen viewer; PDFs open in a new tab. A Files tab
  lists everything on a vehicle.
- Cost snapshot on the vehicle page: this year, lifetime and cost per mile.
- Reports for one vehicle or the whole garage over any period: by month, by year, by category,
  by kind of work, and cost per mile, each downloadable as CSV.
- Tags on service records, expenses and files, with suggestions from tags already used.
- Search from the top bar across vehicles, service work, part numbers, notes, vendors, tags and
  file names, grouped by vehicle, using SQLite's built-in full-text search.
- Service history filters (dates, kind, tag) and CSV download.

## 0.3.0 — Phase 2: Maintenance

- Maintenance schedule items due by distance/hours, by time, or both (whichever comes first),
  plus one-off items with a single due date or reading.
- Status for every item: OK, due soon (inside the reminder lead) or overdue, with what remains
  ("312 mi or 18 days left"), a progress bar, and an estimated date from recent use.
- Starter schedules for cars, trucks, motorcycles and bikes, offered after adding a vehicle,
  reviewed and edited before saving, converted to km where needed.
- Service records with date, readings, who did the work, notes, and line items that complete
  scheduled items or describe other work, each typed as service, repair or upgrade. Records can
  be back-dated, edited and deleted; the schedule recalculates from what remains.
- "Mark done" opens a service record pre-filled with the item and its parts. Skip restarts the
  interval without a service; snooze delays one occurrence by days or distance.
- Asset Overview now shows upcoming maintenance by urgency and recent service. New Schedule and
  History tabs. Garage cards show each vehicle's most urgent item.
- Tests: table-driven due-logic tests (mileage only, time only, both, never done, snooze, skip,
  back-dated service, edited history, leads, one-offs, estimates), database tests for schedules
  and service records, and browser tests for the main flows.

## 0.2.0 — Phase 1: Accounts and garage

- First-run setup screen that creates the admin account, then closes for good.
- Login and logout with server-side sessions (30 days, extended while in use), Argon2id
  password hashing, and a limit on repeated failed logins.
- Invite links (single use, 7 days), optional open sign-up (`REGISTRATION=open`), and admin
  user management: create, reset password, change role, disable, delete (with a choice to move
  their vehicles to someone else or delete them).
- Account page: display name, units, currency, date format, password change, log out. The
  theme choice is saved per user.
- Garage screen: a card per vehicle in your own order (Arrange buttons, or drag and drop on
  desktop), with archived and sold vehicles behind a filter.
- Add vehicle in three fields: type, name, current mileage (or hours for boats and equipment).
- Asset pages: Overview with hero photo, mechanical odometer and one-tap "Update mileage";
  Readings with back-dating and delete; Settings for details, photo, meters, archive/sold and
  delete (type the name to confirm).
- Hero photos: JPEG, PNG, WebP and iPhone HEIC up to 15 MB, turned upright, resized, location
  data removed, with a focal point. Full-colour built-in art for each type until a photo is added.
- Meters: several per asset (e.g. odometer plus ride hours), each in its own unit; warns but
  still saves readings that go backwards.
- Shared access checks on every asset page, action and photo (owner / editor / viewer;
  strangers get 404), ready for sharing in Phase 5.
- Tests for passwords, sessions, invites, rate limiting, admin rules, access rules for owner,
  editor, viewer, stranger and admin, meters, garage order and photo processing.

## 0.1.0 — Phase 0: Foundation

- SvelteKit 3 + TypeScript (strict) project with the Node adapter and a custom `server.js` so
  the app works over plain HTTP on any tailnet or LAN address and behind `tailscale serve`.
- SQLite database (WAL mode, foreign keys on) through Drizzle ORM. Migrations run automatically
  at startup, after a backup of the existing database.
- Environment-variable configuration with validation and clear startup errors (`.env.example`).
- `GET /healthz` for Docker health checks.
- Base layout: top bar, grouped-panel styling, light and dark themes, and a three-way theme
  toggle (Auto / Light / Dark).
- Placeholder home page showing instance facts (first start, start count) to prove data
  survives restarts.
- Multi-stage Dockerfile (non-root, amd64 + arm64), `docker-compose.yml`, GitHub Actions CI.
- Unit tests for configuration, the origin allow-list, migrations, backups and persistence.
