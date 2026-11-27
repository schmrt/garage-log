# Garage Log — Requirements & Build Instructions

Nov 15, 2026 · @Ryan

## How to use this doc

This is the full specification for a self-hosted maintenance tracker, written to be handed to the building model (Claude Opus 5.5) at the start of the project. "Garage Log" is a placeholder name.

**Instructions to the building model:**

1. Read the whole doc before writing code. Save it in the repo as `docs/REQUIREMENTS.md` and create a short `CLAUDE.md` that points to it and lists the conventions below.
2. Build in the order given in **Build phases**. Finish one phase, give the owner a short how-to-test checklist, and wait for approval before starting the next. We are following agile best practices by uses shorter feedback loops to avoid rework and to keep the project on track.
3. Treat **Decisions already made** as fixed. Do not reopen them unless something makes one unworkable; if so, stop and explain and allow the user to dictate the proper direction.
4. Where this doc is silent, choose the simplest option that fits it and record the choice in `docs/DECISIONS.md` with one line of reasoning.
5. Check current documentation for every framework and library before using it. Do not rely on memory for APIs or versions; SvelteKit in particular had a major release in October 2026.
6. The owner knows plain JavaScript in web pages and SQL, and is new to frameworks, TypeScript, Docker builds, etc. Write code he can read and debug:
   - Prefer explicit, boring code over clever abstractions.
   - Comment why, not what. Add a two-line header to each file saying what it is for.
   - When a framework concept first appears (load functions, form actions, migrations), explain it in two or three sentences in your reply.
   - Keep dependencies few. Justify each new one in `docs/DECISIONS.md`.
7. Items in **Open questions** are unresolved. Use the stated assumption until the owner answers, and build so the answer is cheap to change.

**Terms used here:** an _asset_ is anything tracked (car, motorcycle, mountain bike, mower). A _meter_ is a running counter on an asset (odometer miles, engine hours). The UI can say "vehicle" and "mileage" where that reads better.

## Overview and goals

Garage Log is a self-hosted web app where a single person, a household, or a few friends track maintenance, mileage and costs for cars, motorcycles, bikes and other equipment, and get reminded before service is due.

**Who uses it:** the owner plus a handful of other people on one server, reached over a Tailscale network. Expect under 20 users and under 100 assets per instance.

**What it must do:**

- Give each asset a landing page with a hero image that a user can upload, current mileage, upcoming maintenance and recent service.
- Schedule maintenance by mileage, by time, or both (whichever comes first).
- Keep a service history and track expenses.
- Handle cars, trucks, motorcycles, mountain bikes and similar equipment with the same model.
- Send Discord notifications for upcoming and due items.
- Support several user accounts, with per-asset sharing if desired.
- Export and import all data between instances.
- Work well in a phone browser.
- Project kanban dashboard with customization available for each column.

**Out of scope:** a native mobile app, multi-tenant or public-internet hosting, fleet or business features, live OBD data, parts inventory, and email delivery. Strava and Garmin mileage sync is planned for a late phase, not the first release.

## Decisions already made

These were settled with the owner on 15 November 2026 and are fixed for the build.

| Area            | Decision                                                                                                             | Why                                                                                                                                                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language        | TypeScript, strict mode                                                                                              | The owner knows JavaScript; types catch mistakes in generated code before it runs.                                                                                                                                                                                |
| Framework       | SvelteKit, current stable release, with the Node adapter                                                             | One codebase for pages and server logic, and the least code for a framework newcomer to read. Version 3.0 shipped in October 2026 ([release notes feed](https://releasebot.io/updates/sveltejs/svelte)); confirm the current version and docs before scaffolding. |
| Database        | SQLite, one file, accessed through a typed query layer with migrations                                               | Fits one container and makes backup a file copy. Drizzle with better-sqlite3 is the suggested pairing; verify it is still a sound choice.                                                                                                                         |
| Deployment      | One Docker image plus a `docker-compose.yml`, with a single `/data` volume holding the database and uploaded files   | Simple to run, upgrade and back up on a home server.                                                                                                                                                                                                              |
| Background work | An in-process scheduler inside the Node server                                                                       | No second container or queue is needed at this scale.                                                                                                                                                                                                             |
| Accounts        | Local username and password accounts with server-side sessions                                                       | No dependency on email or an outside identity provider.                                                                                                                                                                                                           |
| Sharing         | Each asset has one owner, who can share it with other users as viewer or editor                                      | Private by default, with household sharing where wanted.                                                                                                                                                                                                          |
| Hero image      | User-uploaded photo, with built-in silhouette art per asset type until one is uploaded. Simple but not cartoon-like. | No outside image service needed.                                                                                                                                                                                                                                  |
| Network         | Plain HTTP on one port, reached over Tailscale; must also work behind `tailscale serve` or another reverse proxy     | The app does not manage TLS or Tailscale itself.                                                                                                                                                                                                                  |
| Units           | Each meter stores values in the unit the user chose (miles, kilometres or hours), never converted in storage         | Avoids rounding drift such as a 5,000 mi interval showing as 4,999.9.                                                                                                                                                                                             |
| Record IDs      | Random UUIDs (or ULIDs) on every table, never auto-increment numbers                                                 | Lets data move between instances without collisions.                                                                                                                                                                                                              |
| Automation      | No public API in early phases, but all business logic lives in server modules that pages call                        | An API for Home Assistant and scripts can be added later without rewriting.                                                                                                                                                                                       |

## Data model

One generic model covers every asset type: an asset has meters, schedule items measured against those meters or the calendar, and a history of service records and expenses. Field lists are the minimum; add what the features below need.

| Entity               | What it is                                 | Key fields                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User                 | A person with a login                      | username, display name, password hash, role (admin or user), preferences: default distance unit, volume unit, currency, date format                                                                                     |
| Asset                | A tracked vehicle or piece of equipment    | owner, type (car, truck, motorcycle, bicycle, e-bike, ATV, boat, trailer, equipment, other), name, make, model, year, VIN or serial, plate, purchase date and price, hero image, notes, status (active, archived, sold) |
| Meter                | A running counter on an asset              | asset, name, unit (mi, km, hours), primary flag. Most assets have one; a mountain bike may have distance and ride hours                                                                                                 |
| Meter reading        | A dated value of a meter                   | meter, date, value, source (manual, service record, fuel entry, integration, API), note                                                                                                                                 |
| Schedule item        | One recurring or one-off maintenance task  | asset, name, category, meter interval and which meter, time interval, last-done baseline, reminder lead (distance and days), parts and fluid notes, active flag, one-off flag                                           |
| Service record       | One maintenance visit or session           | asset, date, meter readings at service, performed by (self or shop), notes, line items                                                                                                                                  |
| Service line item    | One task done during a service             | service record, linked schedule item (optional), description, parts used                                                                                                                                                |
| Expense              | Money spent on an asset                    | asset, date, category, amount, currency, vendor, linked service record (optional), note                                                                                                                                 |
| Fuel entry           | One fill-up or charge (optional per asset) | asset, date, odometer, volume, price, full-tank flag                                                                                                                                                                    |
| Attachment           | A stored file                              | linked asset, service record or expense; file name, type, size                                                                                                                                                          |
| Asset share          | Access for a non-owner                     | asset, user, role (viewer or editor)                                                                                                                                                                                    |
| Notification channel | Where reminders go                         | owner user, type (Discord), webhook URL, name, linked assets                                                                                                                                                            |
| Notification log     | What was already sent                      | schedule item, state, occurrence, time sent, result                                                                                                                                                                     |
| API token            | Scripted access (late phase)               | user, name, token hash, last used                                                                                                                                                                                       |

**Rules:**

- Every table has `id`, `created_at` and `updated_at`. Timestamps are stored in UTC; service and expense dates are plain calendar dates with no time zone.
- The current value of a meter is its latest reading by date. Warn, but do not block, when a new reading is lower than an earlier one.
- A service cost is stored once, as an expense linked to the service record. Never keep the same amount in two places.
- One service record can complete several schedule items (an oil change and tire rotation in one visit).
- Archiving hides an asset and stops its reminders but keeps all history. Deleting needs a typed confirmation.

## Garage and asset landing page

The landing page answers three questions at a glance: what is this, what does it need next, and what was done recently.

**Garage (home screen)**

- A card per asset the user owns or has been shared: hero image, name, current primary meter value, and a status badge (OK, due soon, overdue) with the most urgent item named.
- Cards appear in an order the user arranges and that is saved per user: drag and drop on desktop, move buttons on touch. Do not sort by urgency. Archived assets sit behind a filter.
- A clear "Add vehicle" action that asks for type, name and current mileage, then offers a starter schedule (see Maintenance).

**Asset landing page**

- **Header:** the hero image, name, year/make/model, and the current meter value with a one-tap "Update mileage" button.
- **Upcoming maintenance:** schedule items sorted by urgency. Each shows what remains ("312 mi or 18 days"), a progress bar, and for mileage-based items an estimated date. A "Mark done" button opens a pre-filled service record.
- **Recent service:** the last five service records, with a link to the full history.
- **Cost snapshot:** spend this year, lifetime spend, and cost per mile or kilometre.
- **Sections or tabs:** Overview, Schedule, History, Expenses, Projects, Specs, Components, Fuel (when enabled), Files, Settings (details, sharing, notifications, export).

**Hero image**

- Accept JPEG, PNG, WebP and HEIC uploads up to 15 MB; HEIC is converted to JPEG (see Files). Re-encode and resize on the server (about 1,600 px wide plus a card thumbnail), and strip location metadata.
- Let the user set the focal point or crop so the image frames well on both phone and desktop.
- Until a photo is uploaded, show a built-in monochromatic SVG illustration for the asset type.
- Serve images through a route that checks access; uploaded files are never publicly addressable.

## Maintenance schedules and service log

A schedule item is due when its meter interval or its time interval is reached since it was last done, whichever comes first.

**Schedule items**

- An item has a meter interval, a time interval, or both. Examples: every 5,000 mi or 6 months; every 36 months; every 50 ride hours.
- One-off items have a single due point and do not repeat (a registration renewal, "replace battery by 2028").
- When an item is created, the user enters when it was last done (date and meter value) or marks it "never / unknown", in which case counting starts from today's values.
- Each item can hold notes and a parts spec that pre-fills the service record ("5.7 qt 0W-20, filter 04152-YZZA1").
- An occurrence can be snoozed (by days or distance) or skipped, which restarts the interval without logging a service.

**Due logic**

- Next due = last completion + interval, on each dimension the item uses.
- States: **OK**, **due soon** (inside the reminder lead), **overdue** (at or past the due point).
- The default reminder lead is 10% of the interval, capped at 500 mi / 800 km and 30 days. Each item can override it.
- For meter-based items, estimate a due date from the asset's average use per day over the last 90 days of readings. Show it as an estimate ("about March 2027").
- Put all of this in one pure, well-tested module. Notifications, the garage badges and the landing page must all call the same function.

**Service log**

- A service record has a date, meter readings, who did the work, notes, cost, attachments and one or more line items.
- Each line item either completes a schedule item or is free text (an unplanned repair).
- Saving a record resets the linked schedule items, adds a meter reading, and creates the linked expense when a cost is entered.
- Records can be back-dated to enter history, and edited or deleted later; schedule state recalculates from what remains.

**Starter templates**

When an asset is created, offer a starter set for its type that the user reviews and edits before saving. The values below are common rules of thumb, not manufacturer figures; the UI must tell the user to check the owner's manual.

| Asset type    | Item                          | Default interval            |
| ------------- | ----------------------------- | --------------------------- |
| Car / truck   | Engine oil and filter         | 5,000 mi or 6 months        |
| Car / truck   | Tire rotation                 | 5,000 mi or 6 months        |
| Car / truck   | Cabin air filter              | 15,000 mi or 12 months      |
| Car / truck   | Engine air filter             | 30,000 mi or 36 months      |
| Car / truck   | Brake inspection              | 15,000 mi or 12 months      |
| Car / truck   | Brake fluid                   | 36 months                   |
| Car / truck   | Transmission fluid            | 60,000 mi                   |
| Car / truck   | Coolant                       | 100,000 mi or 60 months     |
| Car / truck   | Spark plugs                   | 100,000 mi                  |
| Car / truck   | Wiper blades                  | 12 months                   |
| Car / truck   | Registration / inspection     | 12 months                   |
| Motorcycle    | Engine oil and filter         | 4,000 mi or 12 months       |
| Motorcycle    | Chain clean and lube          | 500 mi                      |
| Motorcycle    | Chain and sprocket inspection | 4,000 mi                    |
| Motorcycle    | Air filter                    | 12,000 mi                   |
| Motorcycle    | Brake fluid                   | 24 months                   |
| Motorcycle    | Coolant                       | 24 months                   |
| Motorcycle    | Valve clearance check         | 16,000 mi                   |
| Mountain bike | Chain lube                    | 100 mi                      |
| Mountain bike | Chain wear check              | 500 mi                      |
| Mountain bike | Brake pad inspection          | 300 mi                      |
| Mountain bike | Tubeless sealant refresh      | 3 months                    |
| Mountain bike | Fork lower-leg service        | 50 ride hours               |
| Mountain bike | Shock air-can service         | 50 ride hours               |
| Mountain bike | Full suspension service       | 200 ride hours or 12 months |
| Mountain bike | Brake bleed                   | 12 months                   |
| Mountain bike | Pivot and bearing check       | 12 months                   |

Store templates as data (a JSON or TypeScript file), not as code paths, so new asset types and items are easy to add. Users can also save an asset's schedule as their own template.

## Expenses, fuel and reports

Every expense belongs to one asset and one category, so the app can answer "what does this vehicle cost me?"

**Expenses**

- Categories: maintenance, repair, fuel, insurance, registration and tax, parts and upgrades, other. Users can add their own.
- Fields: date, amount, vendor, note, optional receipt attachment, optional link to a service record.
- Entering a cost on a service record creates the linked expense automatically.
- Recurring expenses (monthly insurance) can be entered as a repeating rule that generates entries.
- One currency per user, set in preferences and stored on each record. No currency conversion.

**Fuel log (optional, switched on per asset)**

- A fill-up records date, odometer, volume, total price and whether the tank was filled.
- Saving one adds a meter reading and a fuel expense.
- Show fuel economy between full fill-ups in the user's units (mpg or L/100 km).

**Reports**

- Per asset and across the garage: spend by month, by year and by category, plus cost per mile or kilometre over a chosen period.
- Simple bar charts are enough. Pick one small charting library or draw them as SVG.
- Any report or list can be downloaded as CSV.

**Files**

- Receipts, photos and manuals can be attached to a service record, an expense or the asset itself, several per record, up to 125 MB each.
- Accepted types: JPEG, PNG, WebP, HEIC/HEIF and PDF. On a phone, the picker offers both the camera and the photo library.
- HEIC and HEIF photos from iPhones are converted to JPEG on the server at upload, and only the JPEG is stored. Apply the photo's rotation before converting, and strip location metadata from every stored image.
- Prove HEIC conversion early, inside the Docker image. Common Node image libraries may ship without an HEIC decoder for licensing reasons; if so, add a libheif-based converter or an image-library build that includes one. Test with a real iPhone photo on both amd64 and arm64.
- Show image attachments as thumbnails on the record, opening full size in a viewer. PDFs open in a new tab.
- A file attached to a service record also shows on its linked expense. It is stored once.
- Attachments travel in the export's `files/` folder and are deleted with their record.

## Projects board

Each asset has a Projects tab: a Kanban board for planned work that is not routine scheduled maintenance, such as upgrades, repairs to get to, and restorations.

**Board**

- Columns are customizable per asset: add, rename, reorder and delete. New assets start with To-Do, In progress and Done. A user can save a column set as their default.
- One column is marked as the "done" column. The owner chooses which.
- Cards move between columns and reorder within a column by drag and drop on desktop, and by a "Move to" menu on touch.
- A garage-wide view shows cards from every asset the user can see, filterable by asset.

**Cards**

- A card has a title, notes (Markdown), a type (service, repair, upgrade or other), a priority, an optional target date and an optional budget.
- A card can hold a checklist, a parts list, links and attachments (same rules as Files).
- Each part on a card has a name, part number, vendor, link, quantity, cost and a status: to buy, ordered, on hand or installed. The card shows the total against its budget.
- A card can link to a schedule item, so a due maintenance task can be planned as a card.

**Finishing a card**

- Moving a card to the done column offers to create a service record pre-filled from the card: date, current mileage, description, parts and total cost. Accepting creates the record and the linked expense; attachments carry over.
- Unlike LubeLogger's planner, a finished card can be reopened, and creating the record is optional.
- Done cards collapse after 30 days and stay searchable.

**Rules**

- Editors can create and move cards; viewers can only read. Cards and columns are included in exports.
- New entities: board column (asset, name, position, done flag), project card, checklist item, card part.
- A target date on a card can send a Discord reminder through the existing notification channel. Off by default.

## Specs, components and finding things

Five additions drawn from a review of LubeLogger and Assembly on 16 November 2026. The first two are small and ship with the core phases; the rest come in Phase 6.

**Record type (Phase 2)**

- Every service line item has a type: service (routine upkeep), repair (fixing something broken) or upgrade (a modification). Default is service.
- The type flows to the linked expense, so cost reports can separate upkeep from repairs and upgrades.

**Tags and search (Phase 3)**

- Service records, expenses, project cards and attachments can carry free-form tags, with autocomplete from tags already used.
- One search box in the top bar searches across everything the user can see: descriptions, notes, vendors, part numbers, tags and file names. Results group by asset and link to the record.
- Lists can be filtered by tag, type, category and date range.
- Use SQLite's built-in full-text search; do not add a search service.

**Specs sheet (Phase 6)**

- Each asset has a Specs tab: a reference sheet of facts needed while working on it.
- Entries are grouped (fluids and capacities, torque values, tires and pressures, filters and part numbers, bulbs and wipers, bike setup such as suspension pressures and sag). Each entry has a label, a value and an optional note.
- Starter groups and labels come from the asset type, with blank values. Users can add, rename, reorder and delete any entry or group.
- Entries can be pinned to the Overview tab. A schedule item can link to spec entries, so "Engine oil" shows its capacity and filter number where the work is logged.
- The app never supplies spec values itself. Everything is entered by the user.

**Component tracking (Phase 6)**

- A component is a part with its own life, separate from the asset's: a tire set, a chain, a battery, brake pads, a fork or shock.
- A component has a name, type, brand, part number, purchase date and cost, and a status: installed, on the shelf or retired.
- While installed, a component accumulates use from the asset's meters. Install and removal each record a date and meter values, so seasonal tire sets and rotated chains keep correct totals.
- A component can move between assets (a wheelset shared by two bikes) and keeps its lifetime total.
- Schedule items can be based on a component's use, not the asset's: "replace chain at 1,500 mi on this chain". Due logic, reminders and the landing page treat these like any other item, through the same due-logic module.
- A service line item can install, remove or retire a component. Retiring one shows its total use and cost per mile or hour.
- New entities: component, component installation (component, asset, installed and removed dates and meter values).

**Inspection checklists (Phase 6, after the rest)**

- A reusable checklist template, such as a pre-trip or pre-ride check, holds ordered items answered pass, fail or not applicable, with an optional note or photo.
- Running a checklist saves a dated inspection record on the asset.
- A failed item offers to create a project card or a service record for the fix.
- Starter templates per asset type are stored as data, like maintenance templates.

## Users, sharing and Tailscale access

Accounts are local to the instance, and every asset is private to its owner unless shared.

**Accounts**

- First run shows a setup screen that creates the admin account. After that, setup is closed.
- New users join by an invite link the admin generates, or the admin creates the account. Open self-registration is off by default and can be enabled by an environment variable.
- Passwords are hashed with Argon2id. Sessions are stored server-side with an httpOnly cookie. Login attempts are rate-limited.
- Users can change their own password. The admin can reset a password and disable or delete a user, choosing whether that user's assets transfer to someone else or are deleted.
- Nothing depends on email.

**Roles on an asset**

| Role   | Can do                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------- |
| Owner  | Everything, including editing details, sharing, export, transfer of ownership, archive and delete |
| Editor | Log service, expenses, fuel and meter readings; edit schedule items; add files                    |
| Viewer | Read everything on the asset; change nothing                                                      |

- The owner shares an asset by picking another user on the instance and a role.
- Check access on the server for every page load, form action and file download, through one shared helper. Never rely on hiding buttons.
- The admin role manages users and instance settings. It does not grant access to other users' assets, except through a full-instance backup.

**Tailscale**

- The app has no Tailscale integration. It listens on one port and must work when opened by tailnet IP, MagicDNS name, or an HTTPS name provided by `tailscale serve`.
- SvelteKit rejects form posts whose origin does not match the configured one. Document how to set the origin, and support more than one allowed origin so both the tailnet name and a LAN address work.
- Make the session cookie's Secure flag configurable, since some users will run plain HTTP inside the tailnet.
- The README must include a short Tailscale section: the compose file, how to reach the app from another device, and the `tailscale serve` option for HTTPS.

## Notifications

Reminders go to Discord through webhooks, once per state change, with a repeat while an item stays overdue.

**Channels**

- A user saves one or more Discord webhook URLs, each with a name. Each asset is routed to a channel, with a per-user default.
- A "Send test" button posts a sample message and reports success or the error.
- A webhook URL is a secret. After saving, show only its last few characters, never log it, and leave it out of exports unless the user ticks "include secrets".
- Put Discord behind a small channel interface so ntfy, a generic webhook or email can be added later without touching the reminder logic.

**When a message is sent**

| Trigger                                                         | Default                                            |
| --------------------------------------------------------------- | -------------------------------------------------- |
| An item becomes due soon                                        | On                                                 |
| An item becomes overdue                                         | On                                                 |
| An item is still overdue                                        | Repeat every 7 days until done, snoozed or skipped |
| A meter with mileage-based items has had no reading for 30 days | On: a nudge to update mileage                      |
| Weekly digest of everything due soon or overdue                 | Off                                                |

- A daily job checks every active item at a configurable local time (default 08:00 in the server's time zone). Saving a meter reading or service record also triggers a check for that asset.
- Record each sent message in the notification log, keyed by item, state and occurrence, so a restart or a second check never sends a duplicate.
- Each trigger can be switched off per asset. Per-item mute is also available.

**Message content**

- Use a Discord embed: asset name, item name, what remains or how far overdue ("Oil change: 312 mi or 18 days left"), and a link to the asset page.
- Group items for the same asset found in one check into a single message.
- Colour the embed by severity. Use the asset thumbnail only if the instance has a public URL; over Tailscale Discord cannot fetch it, so default to no image.
- Links need a `BASE_URL` setting. Without one, send the message with no link.
- Honour Discord rate-limit responses by waiting and retrying. Show failed deliveries in the UI.

## Export, import and backups

A user can take everything about an asset, or their whole garage, to another instance as one file and lose nothing.

**Export**

- Scopes: one asset, all of a user's own assets, or the whole instance (admin only).
- Format: a `.zip` holding `manifest.json` (format version, app version, export time, scope), `data.json` (all records) and a `files/` folder (hero images and attachments).
- The format is documented in `docs/EXPORT_FORMAT.md` and carries a version number from day one.
- Separately, service history and expenses download as CSV for spreadsheets.

**Import**

- Upload a `.zip`, validate it fully against a schema, then show a preview (counts of assets, records and files; what is new, changed or identical) before anything is written.
- Records match by ID. Default behaviour: add what is missing and update a record only when the incoming copy is newer. Offer "import as a copy" (new IDs) as the alternative.
- Run the import in one transaction. A failure leaves the database untouched and reports which record was invalid.
- Imported assets belong to the importing user. Shares and notification channels are restored only in a full-instance restore.
- The importer accepts every older format version.

**Import from a spreadsheet**

People who already track maintenance in Excel or Google Sheets should be able to bring that history in without retyping it. This is separate from the `.zip` import above, which only moves data between instances.

- Accept `.xlsx` and `.csv` files. Read cell values only; ignore formulas and reject macro-enabled files.
- Importable records: service history, expenses, meter readings and fuel entries. A file can target one existing asset, or several when it has a vehicle column.
- Flow: upload, choose the sheet and header row, map columns to fields, preview, then import. Guess the mapping from header names and let the user correct it.
- Be tolerant when parsing: several date formats (ask when a date such as 03/04/2025 is ambiguous), currency symbols, thousands separators, units typed into mileage cells, and blank rows.
- The preview marks each row as ready, already present, or invalid with a reason. Invalid rows can be downloaded as a CSV to fix and re-upload.
- A service row with a cost creates one linked expense; a row with a mileage adds a meter reading.
- Offer to match imported service descriptions to schedule items by name, so each item's last-done point comes from the imported history.
- Re-importing the same file must not create duplicates. Detect them by asset, date, description and amount.
- Tag everything created by one import with a batch ID, so the whole import can be undone.
- Provide a downloadable template with the expected columns, and remember a user's column mapping for next time.

How far to take this is still open: a guided column mapper is the most flexible, while a fixed template is much less work. Decide once the owner shares a sample of the spreadsheet he uses today.

**Backups**

- The admin can download a full backup (a consistent SQLite snapshot plus uploads).
- An optional nightly backup writes to `/data/backups` and keeps the last N copies (default 7).
- The README explains restore: stop the container, replace `/data`, start it.

**Test that proves it:** export a populated instance, import into an empty one, export again, and compare. The two exports must match apart from timestamps in the manifest.

## API and automation

No external API ships in the early phases, but the code is structured so one can be added in Phase 6 without rework.

**From the first phase**

- Keep business logic (due calculation, saving a service record, import) in plain server modules under `src/lib/server/`. Pages and form actions call those modules and contain no logic of their own.
- Serve `GET /healthz` for Docker health checks.

**Phase 6: REST API**

- JSON endpoints under `/api/v1`, authenticated by personal access tokens sent as a Bearer header. Tokens are created and revoked in user settings, stored hashed, and carry the user's own permissions.
- Minimum endpoints: list assets with status, get one asset, list due and overdue items, add a meter reading, add a service record.
- That set covers the expected uses: a Home Assistant REST sensor showing "next due" or an overdue count, and a script that posts mileage.
- Publish an OpenAPI description at `/api/v1/openapi.json`.
- Add a generic outgoing webhook as a second notification channel type, posting the reminder as JSON.

## Strava and Garmin mileage sync (later phase)

Automatic bike mileage is feasible through Strava, and is the better first integration; Garmin now has a personal-use API that may work but has unknowns. Build this last.

**Strava: what was checked**

- The API exposes the athlete's bikes, and each activity carries a `gear_id` and `moving_time` ([API reference](https://developers.strava.com/docs/reference/)). Gear has a running distance, documented in metres in Strava's [older gear docs](https://strava.github.io/api/v3/gear).
- Creating an API application requires a Strava subscription, and a new application starts in single-player mode where only the creator's own account can connect ([getting started](https://developers.strava.com/docs/getting-started/)).
- Default limits are 200 requests per 15 minutes and 2,000 per day, far more than this needs.
- Strava's terms ask apps to use webhooks to learn when an athlete deauthorizes. Webhooks need a public URL, which a Tailscale-only server does not have.

**Strava: design**

- Each instance uses its own Strava application; the admin, or each user, enters a client ID and secret in settings. Nothing is shared between instances.
- A user connects their Strava account by OAuth, then maps a Strava bike to an asset.
- Sync by polling (every 6 hours and on a "Sync now" button), not webhooks. Treat an authorization failure as a disconnect and tell the user.
- Distance meter: write a reading from the bike's total distance, converted to the meter's unit, with an optional offset for mileage ridden before Strava.
- Hours meter: add the `moving_time` of new activities on that bike.
- Before building, re-read the current API agreement and confirm that polling without webhooks and one application per user are acceptable for personal use.

**Garmin: what was checked**

- Garmin launched a Personal API in October 2026. A user generates a key in their Garmin Connect account and exchanges it for a 24-hour access token; there are no refresh tokens ([Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)).
- Keys expire after 30 days to one year, chosen at creation, so users must paste a new key periodically.
- It is meant for an individual's own data, not for apps serving many end users. One key per user, entered by that user, fits that intent.
- Not confirmed: which activity fields are available and whether activities identify the bike used. Check Garmin's Swagger docs before committing.

**Garmin: design**

- Treat as optional and second. Many Garmin users already forward rides to Strava, which has a clear per-bike model.
- If activities do not identify the bike, let the user assign a default asset per activity type, with a review list before distances are applied.

**For both:** integrations write ordinary meter readings with a source label, so due logic and notifications need no changes.

## Look and feel

The owner reviewed a clickable prototype on 15 November 2026 and chose a plain, system-style direction. The prototype's HTML will be added to the repo as `docs/prototype.html`; treat it as the visual reference, not as code to reuse.

**Chosen direction**

- Grouped white panels on a light grey page, hairline dividers between rows, one blue reserved for actions and links.
- Status (OK, due soon, overdue) is shown as coloured text and a thin progress bar. No pills, badges, outlined chips or glowing dots.
- The mileage display is a mechanical odometer: dark digit wheels in a monospaced face, with the last digit on a white wheel. It looks the same in light and dark themes.
- Titles and headers use a display face distinct from the body text. The choice is still open (see the prototype's font options); body text uses the system font.
- Fallback vehicle art is drawn in full color (paint, tires, glass) on a neutral backdrop.

**Rejected, do not reintroduce**

- Accent-coloured borders or stripes on cards and rows.
- Outlined cards on a single-hue tinted background, and single-colour silhouette art.
- Tinted, outlined status tags.
- Sorting the garage by urgency.

## Non-functional requirements

**Phone-friendly**

- Design phone-first. Nothing scrolls sideways at 360 px wide, and tap targets are at least 44 px.
- The three most common actions (update mileage, mark an item done, add an expense) take a few taps from the asset page and use numeric keyboards for numbers.
- Include a web app manifest so the site can be added to a phone's home screen. Offline use is not required.
- Support light and dark themes with a three-way toggle in the top bar: Auto (follows the device), Light, Dark. Save the choice per user.

**Deployment and configuration**

- A multi-stage Dockerfile producing a small image that runs as a non-root user, built for both amd64 and arm64.
- A `docker-compose.yml` and `.env.example` that work unmodified for a first run.
- Configuration by environment variables only: port, data directory, allowed origins, base URL, time zone, registration mode, cookie security, backup retention.
- Database migrations run automatically at startup, after a pre-migration backup of the database file.
- A README covering install, upgrade, backup and restore, and Tailscale access.

**Security and privacy**

- Server-side authorization on every route, covered by tests.
- Keep SvelteKit's cross-site request protection on. Validate all input on the server with a schema library.
- Validate uploads by content, enforce size limits, and store them outside any publicly served folder.
- No telemetry and no outbound network calls except to notification channels and integrations the user configured.
- Never log passwords, tokens or webhook URLs.

**Data integrity**

- Run SQLite in WAL mode with foreign keys enforced. Wrap multi-step writes in transactions.
- Format numbers, dates and currency with the browser's `Intl` functions according to user preferences.

**Testing and quality**

- Unit tests for the due-logic module are the priority: table-driven cases covering mileage only, time only, both, never-done items, snooze, skip, back-dated service and edited history.
- Tests for export/import round-trip and for access rules (owner, editor, viewer, stranger).
- A few browser tests for the main flows: first-run setup, add vehicle, log service, receive a due badge.
- Lint, type-check, tests and an image build run in CI on every push.
- Keep a `CHANGELOG.md`, and tag releases with version numbers that the export manifest also records.

## Build phases

Eight phases, each ending in something the owner can run and test. Phases 0 to 4 make a usable first release; 5 completes the original feature list.

| Phase                      | Delivers                                                                                                                                                                                        | Done when                                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 0. Foundation              | Repo, SvelteKit and TypeScript scaffold, database layer with migrations, Dockerfile, compose file, CI, `/healthz`, base layout with light and dark themes and the theme toggle                  | `docker compose up` on a clean machine serves the app; data survives a restart; CI is green                                         |
| 1. Accounts and garage     | First-run setup, login and logout, invite links, admin user management, asset create/edit/archive, hero upload with fallback art, meters and readings, garage screen                            | Two users can log in and each sees only their own assets; mileage can be updated from a phone in a few taps                         |
| 2. Maintenance             | Schedule items, starter templates, due logic, service records with a type (service, repair, upgrade), snooze and skip, the full asset landing page, status badges                               | A car set up from the template shows correct due dates and mileages; logging a service resets the right items; due-logic tests pass |
| 3. Expenses and files      | Expenses, categories, attachments, cost snapshot, reports, CSV download, tags and search                                                                                                        | A service with a cost appears once in expenses; totals by month and category match hand-checked sample data                         |
| 4. Notifications           | Discord channels, test message, daily check, notification log, stale-mileage nudge, per-asset settings                                                                                          | A due-soon item produces exactly one Discord message; an overdue item repeats on schedule; a restart sends no duplicates            |
| 5. Sharing and portability | Viewer and editor sharing, ownership transfer, export and import, spreadsheet import, backups, access-rule tests                                                                                | The round-trip test passes; a viewer cannot change anything by any route; a backup restores on a fresh instance                     |
| 6. Extras                  | Projects board, specs sheet, component tracking, inspection checklists, fuel log, recurring expenses, user-saved templates, home-screen manifest, REST API with tokens, generic webhook channel | A Home Assistant REST sensor reads the overdue count; a script posts a mileage reading with a token                                 |
| 7. Integrations            | Strava sync for bikes; Garmin if its API proves suitable                                                                                                                                        | A ride recorded on a mapped Strava bike raises the asset's mileage and ride hours after the next sync, with no manual entry         |

**Rules for every phase**

- Access checks exist from Phase 1, even though the sharing screens arrive in Phase 5. Every query is already filtered through the shared access helper.
- At the end of a phase: update the README and changelog, list what was built and what was deferred, give the owner a test checklist, and stop for approval.
- Do not start work from a later phase early, even if it looks convenient.

## Open questions

None of these block Phase 0. Each has a working assumption the build uses until the owner decides.

- [ ] **App name.** Assumed: "Garage Log" as a placeholder, defined in one place so it is easy to rename.
- [ ] **Default units and currency.** Assumed: miles, US gallons and USD for new users, changeable per user and per meter.
- [ ] **Fuel log.** Not on the original list. Assumed: wanted, optional per asset, built in Phase 6.
- [ ] **Public release.** Will the code be published for others to self-host? Assumed: yes eventually, so no personal details or secrets in the repo, and a licence is chosen before publishing.
- [ ] **Server hardware.** Assumed: unknown, so images are built for both amd64 and arm64.
- [ ] **Passwordless login over Tailscale.** `tailscale serve` can pass the visitor's Tailscale identity to the app, which could replace passwords. Assumed: not in scope; revisit after Phase 5.
- [ ] **Strava or Garmin.** Which service do the bikes' rides actually land in? Assumed: Strava first.
- [ ] **VIN lookup.** Filling make, model and year from a VIN needs an outbound call to a public service. Assumed: not included.
- [ ] **Importing from another tracker or a spreadsheet.** Wanted; see Import from a spreadsheet. Still open: what the existing spreadsheet looks like, and whether a fixed template is enough or a column mapper is needed. Assumed: column mapper, built in Phase 5.
- [ ] **Other notification channels.** Assumed: Discord only until Phase 6 adds the generic webhook.
