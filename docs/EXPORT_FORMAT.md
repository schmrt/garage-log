# Export format

A Garage Log export is one `.zip` file that moves data between instances without losing anything.
This describes **format version 3**. Older files still import; they simply lack the tables
added later (version 2: fuel, recurring costs, saved templates; version 3: specs, projects,
components, inspections). The code that defines it is in
`src/lib/server/portability/` (`format.ts` lists the tables).

## Contents

```
manifest.json      what this file is
data.json          every record, by table
files/             photos and attachments, laid out as on disk
  assets/<asset id>/hero-<image id>-full.jpg
  assets/<asset id>/hero-<image id>-card.jpg
  assets/<asset id>/files/<attachment id>.<pdf|jpg|png|webp>
  assets/<asset id>/files/<attachment id>-thumb.jpg
```

## manifest.json

```json
{
	"format": "garage-log-export",
	"formatVersion": 3,
	"appVersion": "0.8.0",
	"exportedAt": "2026-11-27T18:00:00.000Z",
	"scope": { "type": "user", "includesSecrets": false },
	"counts": { "assets": 2, "serviceRecords": 14 }
}
```

- `format` is always `garage-log-export`.
- `formatVersion` goes up whenever the format changes. The importer accepts every older version
  and upgrades it (`upgradeData` in `format.ts`).
- `scope.type` is `asset` (one vehicle), `user` (everything one person owns) or `instance`
  (everything, admin only).
- `scope.includesSecrets` is true only for an instance export made with "include secrets".

## data.json

An object with one key per table. Each holds a list of records, sorted by `id`. Records use the
same field names as the app's database schema (`src/lib/server/db/schema.ts`, in camelCase).

| Key                      | In every export    | Notes                                                                              |
| ------------------------ | ------------------ | ---------------------------------------------------------------------------------- |
| `assets`                 | yes                | `ownerId` becomes the importing user, except in a full restore                     |
| `meters`                 | yes                |                                                                                    |
| `serviceRecords`         | yes                |                                                                                    |
| `fuelEntries`            | yes                | Fill-ups (v2). The price is on the linked expense                                  |
| `meterReadings`          | yes                | `serviceRecordId` / `fuelEntryId` link where they came from                        |
| `scheduleItems`          | yes                |                                                                                    |
| `scheduleEvents`         | yes                | Skips and snoozes                                                                  |
| `serviceLineItems`       | yes                |                                                                                    |
| `expenseRules`           | yes                | Recurring costs (v2)                                                               |
| `expenses`               | yes                | Whole cents with `currency`; may link a fill-up or a rule                          |
| `components`             | yes                | Parts with their own life (v3)                                                     |
| `componentInstallations` | yes                | Install/remove dates and readings (v3); see note below                             |
| `specGroups`             | yes                | Specs sheet groups (v3)                                                            |
| `specEntries`            | yes                | Label, value, note, pinned (v3)                                                    |
| `scheduleItemSpecs`      | yes                | Which specs a schedule item shows (v3)                                             |
| `boardColumns`           | yes                | Project board columns, one marked done (v3)                                        |
| `projectCards`           | yes                | Cards; `doneAt`, optional linked service record (v3)                               |
| `cardChecklistItems`     | yes                | (v3)                                                                               |
| `cardParts`              | yes                | Cost each in cents (v3)                                                            |
| `cardLinks`              | yes                | (v3)                                                                               |
| `inspections`            | yes                | Completed checklists (v3)                                                          |
| `inspectionResults`      | yes                | One answer per item: pass, fail or na (v3)                                         |
| `attachments`            | yes                | Metadata; the file is under `files/`. May belong to a card or an inspection answer |
| `expenseCategories`      | yes                | Categories the user added                                                          |
| `scheduleTemplates`      | user and instance  | Saved starter schedules (v2), items as JSON                                        |
| `inspectionTemplates`    | user and instance  | The user's own checklists (v3), items as JSON                                      |
| `users`                  | instance only      | Includes password hashes (Argon2id), never passwords                               |
| `assetShares`            | instance only      |                                                                                    |
| `garagePositions`        | instance only      |                                                                                    |
| `notificationChannels`   | instance + secrets | Contains Discord webhook URLs                                                      |
| `notificationRoutes`     | instance only      |                                                                                    |

Never exported: sessions, invite links, API tokens, the notification delivery log, spreadsheet-import
history, and instance settings.

General rules:

- IDs are random UUIDs, so records from different instances never collide.
- Timestamps (`createdAt`, `updatedAt`) are UTC ISO-8601 text. Service, expense and reading dates
  are plain `YYYY-MM-DD`.
- Meter values are in the meter's own unit and never converted.
- A one-vehicle export includes only the component installations on that vehicle; stretches on
  other vehicles (not in the file) are left out.

## How import works

1. The whole file is checked first. Every record is validated against the database schema, and
   every reference (for example a reading's `meterId`) must point at a record in the file or
   already on the instance. The first problem is reported with its table, number and ID, and
   nothing is written.
2. A preview shows, per table, how many records are new, would be updated, or are unchanged.
3. Three ways to import:
   - **Merge** (default): records are matched by ID. Missing ones are added. An existing record
     is updated only if the file's `updatedAt` is newer. Assets owned by someone else on this
     instance are never touched; use a copy instead.
   - **Import as a copy**: every record gets a new ID, so the data sits alongside what is
     already there. Attachment files are renamed to match.
   - **Full restore** (admin, whole-instance files only): also restores accounts, sharing,
     garage order and, if present, notification channels, keeping the original owners.
4. Files are written first, then all records in one database transaction. If anything fails,
   the transaction rolls back and the new files are deleted.

Imports of the same file are idempotent: a second merge reports everything as unchanged.

## Spreadsheets

CSV downloads (service history, expenses, report tables) are for spreadsheets, not for moving
data between instances. Importing _from_ a spreadsheet is a separate feature: Account → Export
and import → Import from a spreadsheet.
