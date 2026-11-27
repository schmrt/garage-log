// Full backups: a consistent copy of the database plus every uploaded file, zipped. Used for
// the admin's download and the optional nightly backup in DATA_DIR/backups.

import fs from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { Zip, ZipPassThrough } from 'fflate';
import type { Db } from './db/index.ts';
import { pruneOldBackups } from './db/migrate.ts';
import { newId } from './ids.ts';

export const DB_NAME_IN_BACKUP = 'garage-log.db';

/** Adds one file from disk to a zip, read in 1 MB pieces. */
function addFile(zip: Zip, name: string, abs: string): void {
	const entry = new ZipPassThrough(name);
	zip.add(entry);
	const fd = fs.openSync(abs, 'r');
	const buffer = Buffer.alloc(1024 * 1024);
	let read: number;
	while ((read = fs.readSync(fd, buffer)) > 0)
		entry.push(new Uint8Array(buffer.subarray(0, read)), false);
	entry.push(new Uint8Array(0), true);
	fs.closeSync(fd);
}

/**
 * Writes a backup zip to `target`: garage-log.db (a VACUUM INTO snapshot, consistent even
 * while the app is in use) and uploads/ exactly as they are under DATA_DIR. Restoring is:
 * stop the app, unzip into an empty DATA_DIR, start the app.
 */
export async function writeBackupZip(db: Db, dataDir: string, target: string): Promise<void> {
	fs.mkdirSync(path.dirname(target), { recursive: true });
	const snapshot = path.join(dataDir, 'tmp', `snapshot-${newId()}.db`);
	fs.mkdirSync(path.dirname(snapshot), { recursive: true });
	db.run(sql`VACUUM INTO ${snapshot}`);

	const partial = `${target}.partial`;
	const out = fs.openSync(partial, 'w');
	try {
		await new Promise<void>((resolve, reject) => {
			const zip = new Zip((err, chunk, final) => {
				if (err) return reject(err);
				fs.writeSync(out, chunk);
				if (final) resolve();
			});
			addFile(zip, DB_NAME_IN_BACKUP, snapshot);
			const uploads = path.join(dataDir, 'uploads');
			if (fs.existsSync(uploads)) {
				for (const rel of (fs.readdirSync(uploads, { recursive: true }) as string[]).sort()) {
					const abs = path.join(uploads, rel);
					if (fs.statSync(abs).isFile())
						addFile(zip, `uploads/${rel.split(path.sep).join('/')}`, abs);
				}
			}
			zip.end();
		});
	} finally {
		fs.closeSync(out);
		fs.rmSync(snapshot, { force: true });
	}
	// Only a finished file gets the real name, so a crash never leaves a half backup that looks whole.
	fs.renameSync(partial, target);
}

/** Backups currently in DATA_DIR/backups, newest first. */
export function listBackups(backupDir: string): { name: string; bytes: number }[] {
	if (!fs.existsSync(backupDir)) return [];
	return fs
		.readdirSync(backupDir)
		.filter((name) => name.endsWith('.zip') || name.endsWith('.db'))
		.map((name) => ({ name, bytes: fs.statSync(path.join(backupDir, name)).size }))
		.sort((a, b) => (a.name < b.name ? 1 : -1));
}

/** The nightly backup: one zip per day, keeping the newest `keep`. */
export async function writeNightlyBackup(
	db: Db,
	dataDir: string,
	backupDir: string,
	day: string,
	keep: number
) {
	const target = path.join(backupDir, `nightly-${day}.zip`);
	await writeBackupZip(db, dataDir, target);
	pruneOldBackups(backupDir, 'nightly-', keep);
	return target;
}

/** Deletes temporary export/import/snapshot files older than a day (left by closed tabs or crashes). */
export function cleanTmp(dataDir: string, now = Date.now()): void {
	const tmp = path.join(dataDir, 'tmp');
	if (!fs.existsSync(tmp)) return;
	for (const name of fs.readdirSync(tmp)) {
		const file = path.join(tmp, name);
		if (now - fs.statSync(file).mtimeMs > 24 * 60 * 60 * 1000)
			fs.rmSync(file, { force: true, recursive: true });
	}
}
