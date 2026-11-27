// Facts about this installation: its ID, when it first started, how often it has started.
// Phase 0 shows these on the home page to prove data survives a restart.

import type { Db } from './db/index.ts';
import { newId, nowUtc } from './ids.ts';
import { getSetting, setSetting } from './settings.ts';

export type InstanceInfo = {
	/** Random ID for this installation; later recorded in export files. */
	instanceId: string;
	firstStartedAt: string;
	lastStartedAt: string;
	startCount: number;
};

/** Called once each time the server starts. Creates the instance ID on first run. */
export function recordStartup(db: Db): InstanceInfo {
	// A transaction makes the read-then-write a single step.
	return db.transaction((tx) => {
		const now = nowUtc();
		if (!getSetting(tx, 'instance_id')) setSetting(tx, 'instance_id', newId());
		if (!getSetting(tx, 'first_started_at')) setSetting(tx, 'first_started_at', now);
		const count = Number(getSetting(tx, 'start_count') ?? '0') + 1;
		setSetting(tx, 'start_count', String(count));
		setSetting(tx, 'last_started_at', now);
		return readInstanceInfo(tx);
	});
}

export function getInstanceInfo(db: Db): InstanceInfo {
	return readInstanceInfo(db);
}

function readInstanceInfo(db: Db): InstanceInfo {
	return {
		instanceId: getSetting(db, 'instance_id') ?? '',
		firstStartedAt: getSetting(db, 'first_started_at') ?? '',
		lastStartedAt: getSetting(db, 'last_started_at') ?? '',
		startCount: Number(getSetting(db, 'start_count') ?? '0')
	};
}
