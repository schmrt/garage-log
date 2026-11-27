# Changelog

All notable changes are listed here. Versions match the Git tags and the version
recorded in export files.

## 0.2.0 — Phase 1: Accounts and garage (unreleased)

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
