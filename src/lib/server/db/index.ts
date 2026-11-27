// Opens the SQLite database file and hands out the shared connection.
// Everything that reads or writes data gets the connection from `getDb()`.

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import * as schema from './schema.ts';

/**
 * What business functions accept: either the database itself or a transaction
 * inside it. Accepting both lets one function be used alone or as part of a
 * larger all-or-nothing write.
 */
export type Db = BaseSQLiteDatabase<'sync', Database.RunResult, typeof schema>;

export type Connection = {
	/** Drizzle's typed query builder; use this for normal queries. */
	db: BetterSQLite3Database<typeof schema>;
	/** The raw better-sqlite3 handle, for backups, pragmas and closing. */
	sqlite: Database.Database;
};

/**
 * Opens (or creates) a database file with the settings the app relies on.
 * Tests call this directly with a temporary file.
 */
export function openDatabase(file: string): Connection {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const sqlite = new Database(file);

	// WAL lets pages read while a write is in progress, and survives crashes well.
	sqlite.pragma('journal_mode = WAL');
	// SQLite ignores foreign keys unless this is switched on for each connection.
	sqlite.pragma('foreign_keys = ON');
	// Wait up to 5 s instead of failing at once if a backup briefly holds a lock.
	sqlite.pragma('busy_timeout = 5000');

	return { db: drizzle(sqlite, { schema }), sqlite };
}

let shared: Connection | undefined;

/** Remembers the connection opened at startup (see startup.ts). */
export function setSharedConnection(connection: Connection): void {
	shared = connection;
}

/** The app's database. Throws if called before startup has opened it. */
export function getDb(): Db {
	if (!shared) throw new Error('Database is not open yet; startup() must run first.');
	return shared.db;
}

/** Closes the shared database cleanly, e.g. when the container is stopped. */
export function closeSharedConnection(): void {
	shared?.sqlite.close();
	shared = undefined;
}
