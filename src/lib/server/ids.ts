// Helpers for record IDs and timestamps, used by every table.
// Kept in one place so the format is consistent across the whole database.

/**
 * A random UUID for a new record. Random IDs (not 1, 2, 3...) let data move
 * between instances without two records colliding on the same ID.
 */
export function newId(): string {
	return crypto.randomUUID();
}

/** The current moment as a UTC ISO string, e.g. "2026-11-26T19:30:00.000Z". */
export function nowUtc(): string {
	return new Date().toISOString();
}
