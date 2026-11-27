// Runs the reminder check inside the server: once a day at NOTIFY_TIME (server time zone),
// and for one asset right after its mileage or a service is saved. No separate worker needed.

import { getConfig } from '../config.ts';
import { todayIn } from '../dates.ts';
import { getDb } from '../db/index.ts';
import { getSetting, setSetting } from '../settings.ts';
import { writeNightlyBackup } from '../backup.ts';
import { runNotificationCheck } from './check.ts';

const LAST_RUN_KEY = 'notify_last_daily_run';
export const NIGHTLY_BACKUP_KEY = 'nightly_backup';
const BACKUP_LAST_RUN_KEY = 'nightly_backup_last_run';
/** Local time of the optional nightly backup: a quiet hour, separate from reminders. */
const BACKUP_TIME = '03:00';
let timer: ReturnType<typeof setInterval> | undefined;
let running = false;

/** "HH:MM" now in the given time zone, 24-hour. */
function localTime(timeZone: string, now = new Date()): string {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(now);
}

/**
 * Whether the daily run is due: past today's NOTIFY_TIME and not yet run today. Checking
 * "past" rather than "exactly at" means a server that was off at 08:00 catches up when it starts.
 */
export function dailyRunDue(
	lastRun: string | undefined,
	today: string,
	nowLocal: string,
	notifyTime: string
): boolean {
	return lastRun !== today && nowLocal >= notifyTime;
}

async function tick(): Promise<void> {
	if (running) return;
	await backupTick();
	const config = getConfig();
	const db = getDb();
	const now = new Date();
	const today = todayIn(config.timeZone, now);
	if (
		!dailyRunDue(
			getSetting(db, LAST_RUN_KEY),
			today,
			localTime(config.timeZone, now),
			config.notifyTime
		)
	)
		return;

	running = true;
	try {
		// Record the day first, so a crash part-way through does not retry in a loop.
		setSetting(db, LAST_RUN_KEY, today);
		const isMonday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
		const result = await runNotificationCheck(db, {
			today,
			baseUrl: config.baseUrl,
			digest: isMonday
		});
		if (result.sent + result.failed > 0)
			console.log(`Reminders: ${result.sent} sent, ${result.failed} failed.`);
	} catch (e) {
		console.error('Reminder check failed:', e instanceof Error ? e.message : e);
	} finally {
		running = false;
	}
}

let backingUp = false;

/** The optional nightly backup, using the same "after the time, once a day" rule as reminders. */
async function backupTick(): Promise<void> {
	const config = getConfig();
	const db = getDb();
	if (backingUp || getSetting(db, NIGHTLY_BACKUP_KEY) !== 'on') return;
	const now = new Date();
	const today = todayIn(config.timeZone, now);
	if (
		!dailyRunDue(
			getSetting(db, BACKUP_LAST_RUN_KEY),
			today,
			localTime(config.timeZone, now),
			BACKUP_TIME
		)
	)
		return;
	backingUp = true;
	try {
		setSetting(db, BACKUP_LAST_RUN_KEY, today);
		const file = await writeNightlyBackup(
			db,
			config.dataDir,
			config.backupDir,
			today,
			config.backupRetention
		);
		console.log(`Nightly backup written: ${file}`);
	} catch (e) {
		console.error('Nightly backup failed:', e instanceof Error ? e.message : e);
	} finally {
		backingUp = false;
	}
}

/** Starts the once-a-minute clock. Called from startup(). */
export function startScheduler(): void {
	if (timer) return;
	void tick();
	timer = setInterval(() => void tick(), 60_000);
	// Do not keep Node running just for this timer (the HTTP server does that).
	timer.unref();
}

/**
 * Checks one asset soon, without making the request that saved something wait for Discord.
 * Anything already sent is skipped, so calling this often is harmless.
 */
export function queueAssetCheck(assetId: string): void {
	setTimeout(() => {
		const config = getConfig();
		runNotificationCheck(getDb(), {
			today: todayIn(config.timeZone),
			baseUrl: config.baseUrl,
			assetId
		})
			.then((r) => {
				if (r.sent + r.failed > 0)
					console.log(`Reminders for one vehicle: ${r.sent} sent, ${r.failed} failed.`);
			})
			.catch((e: unknown) =>
				console.error('Reminder check failed:', e instanceof Error ? e.message : e)
			);
	}, 0);
}
