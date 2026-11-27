// Tests for reminders: exactly one message per due-soon item, overdue repeats every 7 days,
// no duplicates after a restart, retries after failures, routing, and the Discord format.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsset, setAssetStatus } from '../assets.ts';
import { assetShares } from '../db/schema.ts';
import { addReading, listMeters } from '../meters.ts';
import { createScheduleItem, scheduleItemSchema, snoozeScheduleItem } from '../schedule.ts';
import { createServiceRecord } from '../service.ts';
import { insertUser, makeTestDb, type TestDb } from '../test-helpers.ts';
import {
	DiscordChannel,
	discordPayload,
	isDiscordWebhookUrl,
	maskSecret,
	type Message,
	type SendResult
} from './channels.ts';
import { runNotificationCheck, weekStart } from './check.ts';
import { addChannel, recentDeliveries, saveRoute } from './settings.ts';

let t: TestDb;
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

const HOOK = 'https://discord.com/api/webhooks/123456789/abcDEF-token_xyz';

/** A pretend Discord: records every message, and can be told to fail. */
function fakeDiscord() {
	const sent: Message[] = [];
	let next: SendResult = { ok: true };
	return {
		sent,
		failNext(result: SendResult) {
			next = result;
		},
		makeChannel: () => ({
			send: (m: Message) => {
				const r = next;
				next = { ok: true };
				if (r.ok) sent.push(m);
				return Promise.resolve(r);
			}
		})
	};
}

/** A car at 10,000 mi on 1 Jan 2026 with oil every 5,000 mi / 6 months (due 1 Jul), and a channel. */
function setup() {
	const owner = insertUser(t, 'owner');
	const car = createAsset(
		t.db,
		owner.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 10_000 },
		'2026-01-01'
	);
	const meter = listMeters(t.db, car.id)[0];
	const oil = createScheduleItem(
		t.db,
		car.id,
		scheduleItemSchema.parse({
			name: 'Oil change',
			category: 'engine',
			meterId: meter.id,
			meterInterval: '5000',
			timeInterval: '6',
			notes: '',
			partsSpec: ''
		}),
		'2026-01-01'
	);
	const channel = addChannel(t.db, owner.id, { name: 'Garage', url: HOOK });
	return { owner, car, meter, oil, channel };
}

describe('reminders', () => {
	it('sends exactly one message when an item becomes due soon, even when checked again', async () => {
		const { car, meter } = setup();
		// A recent reading, so the "update your mileage" nudge stays out of this test.
		addReading(t.db, meter.id, { date: '2026-05-25', value: 10_400 });
		const discord = fakeDiscord();
		const check = (today: string) =>
			runNotificationCheck(t.db, {
				today,
				makeChannel: discord.makeChannel,
				baseUrl: 'https://garage.example.ts.net'
			});

		await check('2026-06-01'); // 30 days left, lead is 18 days: nothing yet
		expect(discord.sent).toHaveLength(0);

		await check('2026-06-14'); // 17 days left: due soon
		await check('2026-06-14'); // the same day again
		await check('2026-06-20'); // still due soon a week later
		expect(discord.sent).toHaveLength(1);
		expect(discord.sent[0]).toMatchObject({
			title: 'Civic',
			url: `https://garage.example.ts.net/assets/${car.id}`,
			severity: 'due_soon',
			lines: [{ label: 'Oil change', text: '4,600 mi or 17 days left' }]
		});
	});

	it('sends overdue once, then repeats every 7 days until done', async () => {
		const { car, meter, oil } = setup();
		const discord = fakeDiscord();
		const check = (today: string) =>
			runNotificationCheck(t.db, { today, makeChannel: discord.makeChannel });

		await check('2026-07-02'); // overdue (skipped "due soon" because nobody checked then)
		await check('2026-07-05');
		await check('2026-07-08'); // 6 days later: no repeat yet
		expect(discord.sent.map((m) => m.severity)).toEqual(['overdue']);

		await check('2026-07-09'); // 7 days: first repeat
		await check('2026-07-12');
		await check('2026-07-16'); // 7 more days: second repeat
		expect(discord.sent).toHaveLength(3);
		expect(discord.sent[1].lines[0].text).toMatch(/^Still overdue/);

		// Logging the service ends the repeats.
		createServiceRecord(t.db, car.id, {
			date: '2026-07-16',
			performedBy: 'self',
			shopName: '',
			notes: '',
			tags: '',
			costCents: null,
			readings: [{ meterId: meter.id, value: 11_000 }],
			lines: [{ scheduleItemId: oil.id, description: 'Oil change', type: 'service', parts: '' }]
		});
		await check('2026-07-23');
		await check('2026-07-30');
		expect(discord.sent).toHaveLength(3);
	});

	it('sends nothing twice after a restart (the log is in the database)', async () => {
		setup();
		const first = fakeDiscord();
		await runNotificationCheck(t.db, { today: '2026-06-14', makeChannel: first.makeChannel });
		expect(first.sent).toHaveLength(1);
		// A "restart": new sender, same database.
		const second = fakeDiscord();
		await runNotificationCheck(t.db, { today: '2026-06-14', makeChannel: second.makeChannel });
		expect(second.sent).toHaveLength(0);
	});

	it('a snooze starts the reminders afresh for the new due point', async () => {
		const { car, oil } = setup();
		const discord = fakeDiscord();
		const check = (today: string) =>
			runNotificationCheck(t.db, { today, makeChannel: discord.makeChannel });
		await check('2026-07-02');
		snoozeScheduleItem(t.db, car.id, oil.id, { days: 30, meter: null }, '2026-07-02');
		await check('2026-07-03'); // now OK: due 31 Jul
		await check('2026-07-20'); // due soon again for the snoozed due point
		expect(discord.sent.map((m) => m.severity)).toEqual(['overdue', 'due_soon']);
	});

	it('retries a failed delivery on the next check and lists the failure', async () => {
		const { owner } = setup();
		const discord = fakeDiscord();
		discord.failNext({ ok: false, error: 'Discord could not connect.', permanent: false });
		const result = await runNotificationCheck(t.db, {
			today: '2026-06-14',
			makeChannel: discord.makeChannel
		});
		expect(result).toEqual({ sent: 0, failed: 1 });
		expect(recentDeliveries(t.db, owner.id)[0]).toMatchObject({
			status: 'failed',
			error: 'Discord could not connect.'
		});

		await runNotificationCheck(t.db, { today: '2026-06-15', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(1);
		expect(recentDeliveries(t.db, owner.id)[0]).toMatchObject({ status: 'sent', attempts: 2 });
	});

	it('does not retry a deleted webhook', async () => {
		setup();
		const discord = fakeDiscord();
		discord.failNext({ ok: false, error: 'gone', permanent: true });
		await runNotificationCheck(t.db, { today: '2026-06-14', makeChannel: discord.makeChannel });
		await runNotificationCheck(t.db, { today: '2026-06-15', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(0);
	});

	it('nudges once when mileage has not been updated for 30 days', async () => {
		const { meter } = setup();
		addReading(t.db, meter.id, { date: '2026-02-01', value: 10_500 });
		const discord = fakeDiscord();
		await runNotificationCheck(t.db, { today: '2026-03-02', makeChannel: discord.makeChannel }); // 29 days
		expect(discord.sent).toHaveLength(0);
		await runNotificationCheck(t.db, { today: '2026-03-03', makeChannel: discord.makeChannel });
		await runNotificationCheck(t.db, { today: '2026-03-10', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(1);
		expect(discord.sent[0].lines[0].label).toBe('Odometer');
		expect(discord.sent[0].lines[0].text).toMatch(/30 days/);
	});

	it('respects per-asset switches, muted items and archived assets', async () => {
		const { owner, car, oil } = setup();
		const discord = fakeDiscord();
		saveRoute(t.db, owner.id, car.id, {
			enabled: true,
			channelId: null,
			dueSoon: false,
			overdue: true,
			overdueRepeat: false,
			staleMeter: false,
			weeklyDigest: false
		});
		await runNotificationCheck(t.db, { today: '2026-06-14', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(0); // due soon switched off

		t.sqlite.prepare('UPDATE schedule_items SET muted = 1 WHERE id = ?').run(oil.id);
		await runNotificationCheck(t.db, { today: '2026-07-02', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(0); // muted

		t.sqlite.prepare('UPDATE schedule_items SET muted = 0 WHERE id = ?').run(oil.id);
		setAssetStatus(t.db, car.id, 'archived');
		await runNotificationCheck(t.db, { today: '2026-07-03', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(0); // archived
	});

	it('sends shared assets only to people who switched them on', async () => {
		const { car } = setup();
		const friend = insertUser(t, 'friend');
		t.db.insert(assetShares).values({ assetId: car.id, userId: friend.id, role: 'viewer' }).run();
		addChannel(t.db, friend.id, { name: 'Friend', url: HOOK });
		const discord = fakeDiscord();
		await runNotificationCheck(t.db, { today: '2026-06-14', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(1); // the owner's only

		saveRoute(t.db, friend.id, car.id, {
			enabled: true,
			channelId: null,
			dueSoon: true,
			overdue: true,
			overdueRepeat: true,
			staleMeter: true,
			weeklyDigest: false
		});
		await runNotificationCheck(t.db, { today: '2026-06-15', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(2); // now the friend's too
	});

	it('groups one asset’s items into one message and sends a weekly digest when asked', async () => {
		const { owner, car, meter } = setup();
		addReading(t.db, meter.id, { date: '2026-06-10', value: 10_500 });
		createScheduleItem(
			t.db,
			car.id,
			scheduleItemSchema.parse({
				name: 'Wipers',
				category: 'body',
				timeInterval: '6',
				notes: '',
				partsSpec: '',
				meterId: meter.id
			}),
			'2026-01-01'
		);
		const discord = fakeDiscord();
		await runNotificationCheck(t.db, { today: '2026-06-14', makeChannel: discord.makeChannel });
		expect(discord.sent).toHaveLength(1);
		expect(discord.sent[0].lines.map((l) => l.label).sort()).toEqual(['Oil change', 'Wipers']);

		saveRoute(t.db, owner.id, car.id, {
			enabled: true,
			channelId: null,
			dueSoon: true,
			overdue: true,
			overdueRepeat: true,
			staleMeter: true,
			weeklyDigest: true
		});
		expect(weekStart('2026-06-17')).toBe('2026-06-15'); // a Wednesday → its Monday
		await runNotificationCheck(t.db, {
			today: '2026-06-15',
			digest: true,
			makeChannel: discord.makeChannel
		});
		await runNotificationCheck(t.db, {
			today: '2026-06-16',
			digest: true,
			makeChannel: discord.makeChannel
		});
		const digests = discord.sent.filter((m) => m.title === 'Weekly maintenance digest');
		expect(digests).toHaveLength(1);
		expect(digests[0].lines).toHaveLength(2);
	});
});

describe('Discord channel', () => {
	it('accepts only Discord webhook URLs and masks them', () => {
		expect(isDiscordWebhookUrl(HOOK)).toBe(true);
		expect(isDiscordWebhookUrl('https://discordapp.com/api/webhooks/1/abc')).toBe(true);
		expect(isDiscordWebhookUrl('http://discord.com/api/webhooks/1/abc')).toBe(false); // not https
		expect(isDiscordWebhookUrl('https://evil.example/api/webhooks/1/abc')).toBe(false);
		expect(isDiscordWebhookUrl('https://discord.com.evil.example/api/webhooks/1/abc')).toBe(false);
		expect(isDiscordWebhookUrl('https://192.168.1.1/api/webhooks/1/abc')).toBe(false);
		expect(maskSecret(HOOK)).toBe('…_xyz');
	});

	it('builds an embed coloured by severity with mentions switched off', () => {
		const body = discordPayload({
			title: 'Civic',
			url: 'https://x/assets/1',
			severity: 'overdue',
			lines: [{ label: '**Oil** @everyone', text: '120 mi over' }]
		});
		expect(body.allowed_mentions).toEqual({ parse: [] });
		expect(body.embeds[0]).toMatchObject({
			title: 'Civic',
			url: 'https://x/assets/1',
			color: 0xc4271c
		});
		expect(body.embeds[0].description).toBe('**Oil @everyone**: 120 mi over');
	});

	it('waits and retries when Discord rate-limits', async () => {
		const responses = [
			new Response(JSON.stringify({ retry_after: 1.5, global: false }), { status: 429 }),
			new Response(null, { status: 204 })
		];
		const http = vi.fn(() => Promise.resolve(responses.shift()!));
		const sleep = vi.fn(() => Promise.resolve());
		const result = await new DiscordChannel(HOOK, http, sleep).send({
			title: 'x',
			severity: 'info',
			lines: []
		});
		expect(result).toEqual({ ok: true });
		expect(http).toHaveBeenCalledTimes(2);
		expect(sleep).toHaveBeenCalledWith(1600);
	});

	it('reports a deleted webhook as permanent, without the URL in the error', async () => {
		const http = vi.fn(() => Promise.resolve(new Response('Unknown Webhook', { status: 404 })));
		const result = await new DiscordChannel(HOOK, http).send({
			title: 'x',
			severity: 'info',
			lines: []
		});
		expect(result).toMatchObject({ ok: false, permanent: true });
		expect(JSON.stringify(result)).not.toContain('abcDEF');
	});
});

describe('daily schedule', () => {
	it('runs once a day, at or after NOTIFY_TIME, catching up after downtime', async () => {
		const { dailyRunDue } = await import('./scheduler.ts');
		expect(dailyRunDue(undefined, '2026-06-01', '07:59', '08:00')).toBe(false);
		expect(dailyRunDue(undefined, '2026-06-01', '08:00', '08:00')).toBe(true);
		expect(dailyRunDue('2026-06-01', '2026-06-01', '09:30', '08:00')).toBe(false); // already ran
		expect(dailyRunDue('2026-05-30', '2026-06-01', '14:00', '08:00')).toBe(true); // server was off
	});
});
