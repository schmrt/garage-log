// Shared setup for server tests: a fresh, migrated database in a temporary folder.
// Only imported by *.test.ts files.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, type Connection } from './db/index.ts';
import { runMigrations } from './db/migrate.ts';
import { users } from './db/schema.ts';

export type TestDb = Connection & { dir: string; cleanup: () => void };

export function makeTestDb(): TestDb {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'garage-log-test-'));
	const connection = openDatabase(path.join(dir, 'test.db'));
	runMigrations(connection, {
		migrationsFolder: path.resolve('drizzle'),
		backupDir: path.join(dir, 'backups'),
		keepBackups: 1
	});
	return {
		...connection,
		dir,
		cleanup: () => {
			connection.sqlite.close();
			fs.rmSync(dir, { recursive: true, force: true });
		}
	};
}

/**
 * Inserts a user directly, skipping password hashing, for tests that only need
 * someone to own things. The hash is not a valid Argon2 hash, so they cannot log in.
 */
export function insertUser(t: TestDb, username: string, role: 'admin' | 'user' = 'user') {
	return t.db
		.insert(users)
		.values({ username, displayName: username, passwordHash: 'x', role })
		.returning()
		.get();
}
