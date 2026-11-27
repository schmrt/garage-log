// Brings the database schema up to date at startup, after backing up the file.
// Migrations are the SQL files in /drizzle, applied in order and recorded in __drizzle_migrations.

import fs from 'node:fs';
import path from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { Connection } from './index.ts';

export type MigrationResult = {
	applied: number;
	backupFile: string | undefined;
};

/**
 * Counts migrations in the folder that this database has not run yet.
 * Uses the same rule as Drizzle: a migration is new if its timestamp is later
 * than the newest one recorded in the database.
 */
export function countPendingMigrations(connection: Connection, migrationsFolder: string): number {
	const migrations = readMigrationFiles({ migrationsFolder });
	const tableExists = connection.sqlite
		.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`)
		.get();
	if (!tableExists) return migrations.length;

	const row = connection.sqlite
		.prepare(`SELECT MAX(created_at) AS last FROM __drizzle_migrations`)
		.get() as { last: number | null };
	const last = Number(row.last ?? 0);
	return migrations.filter((m) => m.folderMillis > last).length;
}

/**
 * Runs pending migrations. If the database already has data and something is
 * pending, first writes a full copy to `backupDir` so a bad upgrade can be undone
 * by putting that file back.
 */
export function runMigrations(
	connection: Connection,
	options: { migrationsFolder: string; backupDir: string; keepBackups: number }
): MigrationResult {
	const pending = countPendingMigrations(connection, options.migrationsFolder);
	if (pending === 0) return { applied: 0, backupFile: undefined };

	let backupFile: string | undefined;
	if (databaseHasTables(connection)) {
		backupFile = backupBeforeMigration(connection, options.backupDir);
		pruneOldBackups(options.backupDir, 'pre-migration-', options.keepBackups);
	}

	// Drizzle runs all pending migrations inside one transaction.
	migrate(connection.db, { migrationsFolder: options.migrationsFolder });
	return { applied: pending, backupFile };
}

function databaseHasTables(connection: Connection): boolean {
	const row = connection.sqlite
		.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'`)
		.get() as { n: number };
	return row.n > 0;
}

function backupBeforeMigration(connection: Connection, backupDir: string): string {
	fs.mkdirSync(backupDir, { recursive: true });
	// Colons are not allowed in Windows file names, so the timestamp uses dashes.
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const file = path.join(backupDir, `pre-migration-${stamp}.db`);
	// VACUUM INTO writes a consistent, compact copy even while the app is running.
	connection.sqlite.prepare('VACUUM INTO ?').run(file);
	return file;
}

/** Deletes the oldest files with the given prefix, keeping the newest `keep`. */
export function pruneOldBackups(backupDir: string, prefix: string, keep: number): void {
	const files = fs
		.readdirSync(backupDir)
		.filter((name) => name.startsWith(prefix))
		.sort(); // ISO timestamps in the names sort oldest-first.
	for (const name of files.slice(0, Math.max(0, files.length - keep))) {
		fs.rmSync(path.join(backupDir, name));
	}
}
