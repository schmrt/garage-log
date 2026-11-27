// Everything that must happen once before the server answers its first request:
// read config, open the database, back it up if needed, and run migrations.

import path from 'node:path';
import { getConfig } from './config.ts';
import { openDatabase, setSharedConnection } from './db/index.ts';
import { runMigrations } from './db/migrate.ts';
import { deleteExpiredSessions } from './auth/sessions.ts';
import { recordStartup } from './instance.ts';
import { sweepOrphanFiles } from './attachments.ts';
import { rebuildSearchIndex } from './search.ts';
import { startScheduler } from './notify/scheduler.ts';
import { cleanTmp } from './backup.ts';

/** Migration SQL files live in /drizzle at the project root (copied into the Docker image). */
const MIGRATIONS_FOLDER = path.resolve('drizzle');

export function startup(): void {
	const config = getConfig();
	const connection = openDatabase(config.databaseFile);

	const result = runMigrations(connection, {
		migrationsFolder: MIGRATIONS_FOLDER,
		backupDir: config.backupDir,
		keepBackups: config.backupRetention
	});
	if (result.backupFile) console.log(`Backed up database before migrating: ${result.backupFile}`);
	if (result.applied > 0) console.log(`Applied ${result.applied} database migration(s).`);

	setSharedConnection(connection);
	deleteExpiredSessions(connection.db);
	// The search index is derived data, so rebuilding it keeps it exactly in step with the tables.
	rebuildSearchIndex(connection.db);
	const orphans = sweepOrphanFiles(connection.db, config.dataDir);
	if (orphans > 0) console.log(`Removed ${orphans} stored file(s) no record points to.`);
	const info = recordStartup(connection.db);
	cleanTmp(config.dataDir);
	startScheduler();
	console.log(
		`Started (start #${info.startCount}). Data: ${config.dataDir}. Time zone: ${config.timeZone}. ` +
			`Daily reminders at ${config.notifyTime}.`
	);
}
