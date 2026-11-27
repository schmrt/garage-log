# Changelog

All notable changes are listed here. Versions match the Git tags and the version
recorded in export files.

## 0.1.0 — Phase 0: Foundation (unreleased)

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
