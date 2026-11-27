// Tests for opening the database, running migrations with a backup, and
// data surviving a close and reopen (the same thing a container restart does).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordStartup } from '../instance.ts';
import { openDatabase } from './index.ts';
import { countPendingMigrations, pruneOldBackups, runMigrations } from './migrate.ts';

const migrationsFolder = path.resolve('drizzle');
let dir: string;

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'garage-log-test-'));
});
afterEach(() => {
	fs.rmSync(dir, { recursive: true, force: true });
});

function options() {
	return { migrationsFolder, backupDir: path.join(dir, 'backups'), keepBackups: 7 };
}

describe('database', () => {
	it('turns on WAL mode and foreign keys', () => {
		const { sqlite } = openDatabase(path.join(dir, 'test.db'));
		expect(sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
		expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
		sqlite.close();
	});

	it('migrates a new database without making a backup', () => {
		const connection = openDatabase(path.join(dir, 'test.db'));
		const result = runMigrations(connection, options());
		expect(result.applied).toBeGreaterThan(0);
		expect(result.backupFile).toBeUndefined();
		expect(countPendingMigrations(connection, migrationsFolder)).toBe(0);
		connection.sqlite.close();
	});

	it('does nothing the second time', () => {
		const connection = openDatabase(path.join(dir, 'test.db'));
		runMigrations(connection, options());
		expect(runMigrations(connection, options())).toEqual({ applied: 0, backupFile: undefined });
		connection.sqlite.close();
	});

	it('backs up an existing database before applying a new migration', () => {
		// Simulate an upgrade: migrate with only the first migration, then with all of them.
		const oldFolder = path.join(dir, 'old-migrations');
		fs.mkdirSync(path.join(oldFolder, 'meta'), { recursive: true });
		const journal = JSON.parse(
			fs.readFileSync(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf8')
		) as { entries: { tag: string }[] };
		const first = journal.entries[0];
		journal.entries = [first];
		fs.writeFileSync(path.join(oldFolder, 'meta', '_journal.json'), JSON.stringify(journal));
		fs.copyFileSync(
			path.join(migrationsFolder, `${first.tag}.sql`),
			path.join(oldFolder, `${first.tag}.sql`)
		);

		const connection = openDatabase(path.join(dir, 'test.db'));
		runMigrations(connection, { ...options(), migrationsFolder: oldFolder });
		const result = runMigrations(connection, options());
		expect(result.applied).toBeGreaterThan(0);
		expect(result.backupFile).toBeDefined();
		expect(fs.existsSync(result.backupFile!)).toBe(true);
		connection.sqlite.close();
	});

	it('keeps data after the database is closed and reopened', () => {
		const file = path.join(dir, 'test.db');
		const first = openDatabase(file);
		runMigrations(first, options());
		const before = recordStartup(first.db);
		first.sqlite.close();

		const second = openDatabase(file);
		runMigrations(second, options());
		const after = recordStartup(second.db);
		expect(after.startCount).toBe(2);
		expect(after.instanceId).toBe(before.instanceId);
		expect(after.firstStartedAt).toBe(before.firstStartedAt);
		second.sqlite.close();
	});
});

describe('pruneOldBackups', () => {
	it('keeps only the newest files with the prefix', () => {
		const names = ['pre-migration-2026-01', 'pre-migration-2026-02', 'pre-migration-2026-03'];
		for (const name of [...names, 'other.db']) fs.writeFileSync(path.join(dir, name), '');
		pruneOldBackups(dir, 'pre-migration-', 2);
		expect(fs.readdirSync(dir).sort()).toEqual([
			'other.db',
			'pre-migration-2026-02',
			'pre-migration-2026-03'
		]);
	});
});
