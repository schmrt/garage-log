// Calendar-date helpers for the server. "Today" is worked out in the server's time zone
// (TZ), so a reading entered at 11 pm is not dated tomorrow in UTC.

import { getConfig } from './config.ts';

/** Today as "YYYY-MM-DD" in the given time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
	// The en-CA locale formats dates as YYYY-MM-DD.
	return new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);
}

export function today(): string {
	return todayIn(getConfig().timeZone);
}
