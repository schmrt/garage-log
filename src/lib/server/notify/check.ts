// The reminder check: finds what is newly due soon, overdue, still overdue, or missing a
// mileage update, and sends one message per asset per channel. The log makes repeats impossible.

import { and, desc, eq, like } from 'drizzle-orm';
import { addDays, daysBetween } from '../../dates.ts';
import { describeRemaining } from '../../due-format.ts';
import { listGarage } from '../assets.ts';
import type { Db } from '../db/index.ts';
import { boardColumns, notificationChannels, notificationLog, projectCards } from '../db/schema.ts';
import { nowUtc } from '../ids.ts';
import { listMeters } from '../meters.ts';
import { listScheduleWithDue, type ScheduleItemWithDue } from '../schedule.ts';
import { channelFor, type Channel, type Message } from './channels.ts';
import { channelForAsset, getRoute, type ChannelRow } from './settings.ts';

/** A project card with a reminder is announced this many days before its target date. */
export const CARD_LEAD_DAYS = 7;

/** Days between "still overdue" repeats, and between mileage nudges. */
export const REPEAT_DAYS = 7;
export const STALE_DAYS = 30;
/** Give up on a failed reminder after this many tries (it stays listed as failed). */
const MAX_ATTEMPTS = 5;
/** A "pending" claim older than this is treated as abandoned (e.g. the server stopped mid-send). */
const PENDING_TIMEOUT_MS = 10 * 60 * 1000;

type Kind = 'due_soon' | 'overdue' | 'overdue_repeat' | 'stale_meter' | 'digest' | 'test';

type Event = {
	key: string;
	kind: Kind;
	scheduleItemId: string | null;
	label: string;
	text: string;
	severity: Message['severity'];
};

export type CheckOptions = {
	today: string;
	baseUrl?: string;
	/** Check only this asset (after a reading or service is saved). */
	assetId?: string;
	/** Also send weekly digests (the daily run does this on Mondays). */
	digest?: boolean;
	/** For tests: build channels with a fake sender. */
	makeChannel?: (row: ChannelRow) => Channel;
	/** For tests: the clock used for stale-claim detection. */
	now?: Date;
};

/**
 * One occurrence of an item is identified by its due point. Logging a service, skipping or
 * snoozing moves the due point, so reminders start fresh; nothing else does.
 */
function occurrence(x: ScheduleItemWithDue): string {
	return `${x.due.meter?.dueAt ?? ''}|${x.due.time?.dueDate ?? ''}`;
}

function itemText(x: ScheduleItemWithDue): string {
	return describeRemaining(x.due, x.meter?.unit ?? null, 'en-US');
}

/** Has this event already been delivered (or is it being delivered right now)? */
function alreadyHandled(db: Db, channelId: string, key: string, now: Date): boolean {
	const row = db
		.select()
		.from(notificationLog)
		.where(and(eq(notificationLog.channelId, channelId), eq(notificationLog.dedupeKey, key)))
		.get();
	if (!row) return false;
	if (row.status === 'sent') return true;
	if (row.status === 'failed') return row.attempts >= MAX_ATTEMPTS;
	return now.getTime() - Date.parse(row.updatedAt) < PENDING_TIMEOUT_MS;
}

/** Overdue reminders for one occurrence: the first, then one every REPEAT_DAYS while it stays overdue. */
function overdueEvent(
	db: Db,
	channelId: string,
	x: ScheduleItemWithDue,
	today: string,
	repeat: boolean
): Event | null {
	const prefix = `item:${x.item.id}:${occurrence(x)}:overdue:`;
	const sent = db
		.select({ day: notificationLog.day, key: notificationLog.dedupeKey })
		.from(notificationLog)
		.where(
			and(
				eq(notificationLog.channelId, channelId),
				like(notificationLog.dedupeKey, `${prefix}%`),
				eq(notificationLog.status, 'sent')
			)
		)
		.orderBy(desc(notificationLog.day))
		.all();
	const base = {
		scheduleItemId: x.item.id,
		label: x.item.name,
		text: itemText(x),
		severity: 'overdue' as const
	};
	if (sent.length === 0) return { ...base, key: `${prefix}0`, kind: 'overdue' };
	if (!repeat || daysBetween(sent[0].day, today) < REPEAT_DAYS) return null;
	return {
		...base,
		key: `${prefix}${sent.length}`,
		kind: 'overdue_repeat',
		text: `Still overdue: ${base.text}`
	};
}

/** Everything one user should hear about one asset today, before removing what was already sent. */
function eventsForAsset(
	db: Db,
	channelId: string,
	assetId: string,
	route: ReturnType<typeof getRoute>,
	today: string
): Event[] {
	const events: Event[] = [];
	const schedule = listScheduleWithDue(db, assetId, today).filter(
		(x) => !x.item.muted && x.due.state !== 'done'
	);

	for (const x of schedule) {
		if (x.due.state === 'due_soon' && route.dueSoon) {
			events.push({
				key: `item:${x.item.id}:${occurrence(x)}:due_soon`,
				kind: 'due_soon',
				scheduleItemId: x.item.id,
				label: x.item.name,
				text: itemText(x),
				severity: 'due_soon'
			});
		}
		if (x.due.state === 'overdue' && route.overdue) {
			const e = overdueEvent(db, channelId, x, today, route.overdueRepeat);
			if (e) events.push(e);
		}
	}

	// Project cards with "remind me" on: once as the target date nears, once when it passes.
	// The key includes the date, so moving the target date starts afresh.
	const cards = db
		.select({ card: projectCards })
		.from(projectCards)
		.innerJoin(boardColumns, eq(boardColumns.id, projectCards.columnId))
		.where(
			and(
				eq(projectCards.assetId, assetId),
				eq(projectCards.remind, true),
				eq(boardColumns.isDone, false)
			)
		)
		.all()
		.map((r) => r.card);
	for (const card of cards) {
		if (!card.targetDate) continue;
		const left = daysBetween(today, card.targetDate);
		const base = { scheduleItemId: null, label: `Project: ${card.title}` };
		if (left < 0 && route.overdue)
			events.push({
				...base,
				key: `card:${card.id}:${card.targetDate}:overdue`,
				kind: 'overdue',
				text: `${-left} day${left === -1 ? '' : 's'} past its target date`,
				severity: 'overdue'
			});
		else if (left >= 0 && left <= CARD_LEAD_DAYS && route.dueSoon)
			events.push({
				...base,
				key: `card:${card.id}:${card.targetDate}:due_soon`,
				kind: 'due_soon',
				text:
					left === 0
						? 'Target date is today'
						: `Target date in ${left} day${left === 1 ? '' : 's'}`,
				severity: 'due_soon'
			});
	}

	// Nudge to update a meter that reminders depend on but has had no reading for a while.
	if (route.staleMeter) {
		const meterIds = new Set(
			schedule
				.filter((x) => x.meter && (x.item.meterInterval || x.item.dueMeter != null))
				.map((x) => x.meter!.id)
		);
		for (const meter of listMeters(db, assetId)) {
			if (!meterIds.has(meter.id) || !meter.lastReadingDate) continue;
			const age = daysBetween(meter.lastReadingDate, today);
			if (age < STALE_DAYS) continue;
			events.push({
				key: `meter:${meter.id}:stale:${meter.lastReadingDate}`,
				kind: 'stale_meter',
				scheduleItemId: null,
				label: meter.name,
				text: `No reading for ${age} days. Update it so reminders stay accurate.`,
				severity: 'info'
			});
		}
	}
	return events;
}

/** Records the attempt before sending, so a second check running at the same time skips it. */
function claim(db: Db, channelId: string, assetId: string | null, e: Event, today: string): void {
	const summary = `${e.label}: ${e.text}`.slice(0, 300);
	db.insert(notificationLog)
		.values({
			channelId,
			assetId,
			scheduleItemId: e.scheduleItemId,
			dedupeKey: e.key,
			kind: e.kind,
			summary,
			status: 'pending',
			day: today
		})
		.onConflictDoUpdate({
			target: [notificationLog.channelId, notificationLog.dedupeKey],
			set: { status: 'pending', summary, day: today, updatedAt: nowUtc() }
		})
		.run();
}

function finish(
	db: Db,
	channelId: string,
	keys: string[],
	result: Awaited<ReturnType<Channel['send']>>
): void {
	for (const key of keys) {
		const row = db
			.select()
			.from(notificationLog)
			.where(and(eq(notificationLog.channelId, channelId), eq(notificationLog.dedupeKey, key)))
			.get();
		if (!row) continue;
		db.update(notificationLog)
			.set(
				result.ok
					? { status: 'sent', error: null, attempts: row.attempts + 1 }
					: {
							status: 'failed',
							error: result.error,
							// A permanent failure (deleted webhook) is not retried.
							attempts: result.permanent ? MAX_ATTEMPTS : row.attempts + 1
						}
			)
			.where(eq(notificationLog.id, row.id))
			.run();
	}
}

/** The Monday of the week a date falls in; weekly digests are keyed by it. */
export function weekStart(ymd: string): string {
	const day = new Date(`${ymd}T00:00:00Z`).getUTCDay(); // 0 = Sunday
	return addDays(ymd, -((day + 6) % 7));
}

/**
 * Runs the check for every user with a channel (or one asset). Safe to run as often as you
 * like: anything already sent is skipped. Returns how many messages went out or failed.
 */
export async function runNotificationCheck(
	db: Db,
	options: CheckOptions
): Promise<{ sent: number; failed: number }> {
	const { today } = options;
	const now = options.now ?? new Date();
	const make = options.makeChannel ?? ((row: ChannelRow) => channelFor(row));
	let sent = 0;
	let failed = 0;

	const userIds = [
		...new Set(
			db
				.select({ userId: notificationChannels.userId })
				.from(notificationChannels)
				.all()
				.map((r) => r.userId)
		)
	];
	for (const userId of userIds) {
		// Archived and sold assets are left out by listGarage('active'), so they send nothing.
		const cards = listGarage(db, userId, { show: 'active' }).filter(
			(c) => !options.assetId || c.asset.id === options.assetId
		);
		const digestLines = new Map<string, { channel: ChannelRow; lines: Message['lines'] }>();

		for (const card of cards) {
			const route = getRoute(db, userId, card.asset.id, card.role === 'owner');
			const channel = channelForAsset(db, userId, route);
			if (!channel) continue;

			const events = eventsForAsset(db, channel.id, card.asset.id, route, today).filter(
				(e) => !alreadyHandled(db, channel.id, e.key, now)
			);
			if (events.length > 0) {
				for (const e of events) claim(db, channel.id, card.asset.id, e, today);
				const message: Message = {
					title: card.asset.name,
					url: options.baseUrl ? `${options.baseUrl}/assets/${card.asset.id}` : undefined,
					severity: events.some((e) => e.severity === 'overdue')
						? 'overdue'
						: events.some((e) => e.severity === 'due_soon')
							? 'due_soon'
							: 'info',
					lines: events.map((e) => ({ label: e.label, text: e.text }))
				};
				const result = await make(channel).send(message);
				finish(
					db,
					channel.id,
					events.map((e) => e.key),
					result
				);
				if (result.ok) sent++;
				else failed++;
			}

			if (options.digest && route.weeklyDigest) {
				const due = listScheduleWithDue(db, card.asset.id, today).filter(
					(x) => !x.item.muted && (x.due.state === 'due_soon' || x.due.state === 'overdue')
				);
				const entry = digestLines.get(channel.id) ?? { channel, lines: [] };
				for (const x of due)
					entry.lines.push({ label: `${card.asset.name}: ${x.item.name}`, text: itemText(x) });
				digestLines.set(channel.id, entry);
			}
		}

		for (const { channel, lines } of digestLines.values()) {
			if (lines.length === 0) continue;
			const event: Event = {
				key: `digest:${weekStart(today)}`,
				kind: 'digest',
				scheduleItemId: null,
				label: 'Weekly digest',
				text: `${lines.length} item${lines.length === 1 ? '' : 's'} due soon or overdue`,
				severity: 'info'
			};
			if (alreadyHandled(db, channel.id, event.key, now)) continue;
			claim(db, channel.id, null, event, today);
			const result = await make(channel).send({
				title: 'Weekly maintenance digest',
				url: options.baseUrl,
				severity: 'info',
				lines: lines.slice(0, 40)
			});
			finish(db, channel.id, [event.key], result);
			if (result.ok) sent++;
			else failed++;
		}
	}
	return { sent, failed };
}

/** "Send test" on the channels page. Logged like any other message so failures show up. */
export async function sendTestMessage(
	db: Db,
	channel: ChannelRow,
	today: string,
	makeChannel?: (row: ChannelRow) => Channel
) {
	const event: Event = {
		key: `test:${nowUtc()}`,
		kind: 'test',
		scheduleItemId: null,
		label: 'Test',
		text: 'This channel works. Maintenance reminders will appear here.',
		severity: 'info'
	};
	claim(db, channel.id, null, event, today);
	const result = await (makeChannel ?? channelFor)(channel).send({
		title: 'Test message',
		severity: 'info',
		lines: [{ label: 'Garage Log', text: event.text }]
	});
	finish(db, channel.id, [event.key], result);
	return result;
}
