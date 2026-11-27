// REST API tests: tokens (stored hashed, revocable, disabled users locked out), the due
// counts a Home Assistant sensor reads, and writes that respect the same roles as the web pages.

import { isHttpError } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsset } from '../assets.ts';
import { apiTokens, assetShares, meterReadings, users } from '../db/schema.ts';
import { addReading, listMeters } from '../meters.ts';
import { createScheduleItem, listScheduleWithDue, scheduleItemSchema } from '../schedule.ts';
import { insertUser, makeTestDb, type TestDb } from '../test-helpers.ts';
import { toPublicUser, type PublicUser } from '../users.ts';
import { openApiDocument } from './openapi.ts';
import {
	authenticateApiToken,
	bearerToken,
	createApiToken,
	listApiTokens,
	revokeApiToken
} from './tokens.ts';
import {
	addReadingJson,
	addServiceJson,
	getAssetJson,
	listAssetsJson,
	listDueJson,
	readingBody,
	serviceBody
} from './v1.ts';

let t: TestDb;
beforeEach(() => {
	t = makeTestDb();
});
afterEach(() => t.cleanup());

const TODAY = '2026-06-01';

/** An owner with a car whose oil change is overdue, shared read-only with a viewer. */
function setup() {
	const owner = insertUser(t, 'owner');
	const viewer = insertUser(t, 'viewer');
	const asset = createAsset(
		t.db,
		owner.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 10_000 },
		'2026-01-01'
	);
	const meter = listMeters(t.db, asset.id)[0];
	const oil = createScheduleItem(
		t.db,
		asset.id,
		scheduleItemSchema.parse({
			name: 'Oil',
			category: 'engine',
			meterId: meter.id,
			meterInterval: '5000',
			notes: '',
			partsSpec: ''
		}),
		'2026-01-01'
	);
	// 5,500 mi since the oil was last done at 10,000: 500 mi overdue.
	addReading(t.db, meter.id, { date: '2026-05-30', value: 15_500 });
	t.db.insert(assetShares).values({ assetId: asset.id, userId: viewer.id, role: 'viewer' }).run();
	return { owner: toPublicUser(owner), viewer: toPublicUser(viewer), asset, meter, oil };
}

/** The HTTP status a call stops with, or "ok". */
function statusOf(work: () => unknown): number | 'ok' {
	try {
		work();
		return 'ok';
	} catch (e) {
		if (isHttpError(e)) return e.status;
		throw e;
	}
}

describe('tokens', () => {
	it('works until revoked, and only a hash is stored', () => {
		const { owner } = setup();
		const { token, id } = createApiToken(t.db, owner.id, 'HA');
		expect(token).toMatch(/^glt_[\w-]{43}$/);
		const row = t.db.select().from(apiTokens).where(eq(apiTokens.id, id)).get()!;
		expect(row.tokenHash).not.toContain(token.slice(4));
		expect(authenticateApiToken(t.db, token)?.id).toBe(owner.id);
		expect(listApiTokens(t.db, owner.id)[0].lastUsedAt).not.toBeNull();
		revokeApiToken(t.db, owner.id, id);
		expect(authenticateApiToken(t.db, token)).toBeNull();
	});

	it('refuses unknown tokens and disabled accounts', () => {
		const { owner } = setup();
		const { token } = createApiToken(t.db, owner.id, 'HA');
		expect(authenticateApiToken(t.db, 'glt_nope')).toBeNull();
		expect(authenticateApiToken(t.db, token.replace('glt_', 'xyz_'))).toBeNull();
		t.db
			.update(users)
			.set({ disabledAt: '2026-01-01T00:00:00Z' })
			.where(eq(users.id, owner.id))
			.run();
		expect(authenticateApiToken(t.db, token)).toBeNull();
	});

	it('another user cannot revoke your token', () => {
		const { owner, viewer } = setup();
		const { token, id } = createApiToken(t.db, owner.id, 'HA');
		revokeApiToken(t.db, viewer.id, id);
		expect(authenticateApiToken(t.db, token)).not.toBeNull();
	});

	it('reads the Bearer header', () => {
		expect(bearerToken('Bearer glt_abc')).toBe('glt_abc');
		expect(bearerToken('bearer  glt_abc ')).toBe('glt_abc');
		expect(bearerToken('Basic xyz')).toBeNull();
		expect(bearerToken(null)).toBeNull();
	});
});

describe('reading', () => {
	it('the due endpoint counts overdue items for a Home Assistant sensor', () => {
		const { owner, viewer } = setup();
		const due = listDueJson(t.db, owner, TODAY);
		expect(due.overdueCount).toBe(1);
		expect(due.items[0]).toMatchObject({ name: 'Oil', state: 'overdue', asset: { name: 'Civic' } });
		expect(due.items[0].meter?.remaining).toBe(-500);
		// A viewer sees the same shared asset.
		expect(listDueJson(t.db, viewer, TODAY).overdueCount).toBe(1);
	});

	it('lists and gets only what the user can see', () => {
		const { owner, asset } = setup();
		const stranger = toPublicUser(insertUser(t, 'stranger'));
		expect(listAssetsJson(t.db, owner, TODAY, false).assets).toHaveLength(1);
		expect(listAssetsJson(t.db, stranger, TODAY, false).assets).toHaveLength(0);
		expect(getAssetJson(t.db, owner, asset.id, TODAY)).toMatchObject({
			name: 'Civic',
			due: { state: 'overdue', item: 'Oil' }
		});
		expect(statusOf(() => getAssetJson(t.db, stranger, asset.id, TODAY))).toBe(404);
	});
});

describe('writing', () => {
	it('a script posts a mileage reading with a token', () => {
		const { owner, asset, meter } = setup();
		const { token } = createApiToken(t.db, owner.id, 'script');
		const user = authenticateApiToken(t.db, token)!;
		const result = addReadingJson(
			t.db,
			user,
			asset.id,
			readingBody.parse({ value: 15_800 }),
			TODAY
		);
		expect(result.reading).toMatchObject({
			meterId: meter.id,
			value: 15_800,
			date: TODAY,
			unit: 'mi'
		});
		const saved = t.db
			.select()
			.from(meterReadings)
			.where(eq(meterReadings.id, result.reading.id))
			.get();
		expect(saved?.source).toBe('api');
	});

	it('a viewer gets 403 and a stranger 404, and nothing is written', () => {
		const { viewer, asset } = setup();
		const stranger = toPublicUser(insertUser(t, 'stranger'));
		const before = t.db.select().from(meterReadings).all().length;
		const post = (u: PublicUser) => () =>
			addReadingJson(t.db, u, asset.id, readingBody.parse({ value: 1 }), TODAY);
		expect(statusOf(post(viewer))).toBe(403);
		expect(statusOf(post(stranger))).toBe(404);
		const service = (u: PublicUser) => () =>
			addServiceJson(
				t.db,
				u,
				asset.id,
				serviceBody.parse({ items: [{ description: 'Wash' }] }),
				TODAY
			);
		expect(statusOf(service(viewer))).toBe(403);
		expect(t.db.select().from(meterReadings).all()).toHaveLength(before);
	});

	it('refuses a meter from another asset and a future date', () => {
		const { owner, asset } = setup();
		const other = createAsset(
			t.db,
			owner.id,
			{ type: 'car', name: 'Other', meterUnit: 'mi', meterValue: 1 },
			'2026-01-01'
		);
		const otherMeter = listMeters(t.db, other.id)[0];
		expect(() =>
			addReadingJson(
				t.db,
				owner,
				asset.id,
				readingBody.parse({ value: 5, meterId: otherMeter.id }),
				TODAY
			)
		).toThrow('Unknown meterId');
		expect(() =>
			addReadingJson(
				t.db,
				owner,
				asset.id,
				readingBody.parse({ value: 5, date: '2026-06-02' }),
				TODAY
			)
		).toThrow('future');
	});

	it('logging a service that completes an item resets it', () => {
		const { owner, asset, meter, oil } = setup();
		const body = serviceBody.parse({
			readings: { [meter.id]: 15_600 },
			cost: 59.99,
			items: [{ scheduleItemId: oil.id }]
		});
		addServiceJson(t.db, owner, asset.id, body, TODAY);
		const item = listScheduleWithDue(t.db, asset.id, TODAY).find((x) => x.item.id === oil.id)!;
		expect(item.due.state).toBe('ok');
		expect(item.due.lastDone).toMatchObject({ kind: 'service', meterValue: 15_600 });
		expect(() =>
			addServiceJson(
				t.db,
				owner,
				asset.id,
				serviceBody.parse({ items: [{ scheduleItemId: 'nope' }] }),
				TODAY
			)
		).toThrow('Unknown');
	});
});

it('the OpenAPI document lists the endpoints and the request bodies', () => {
	const doc = openApiDocument('http://garage.local:3000');
	expect(doc.servers[0].url).toBe('http://garage.local:3000/api/v1');
	expect(Object.keys(doc.paths)).toEqual([
		'/assets',
		'/assets/{id}',
		'/due',
		'/assets/{id}/readings',
		'/assets/{id}/service'
	]);
	const schema = doc.paths['/assets/{id}/readings'].post.requestBody.content['application/json']
		.schema as { properties: Record<string, unknown>; required: string[] };
	expect(Object.keys(schema.properties)).toContain('value');
	expect(schema.required).toEqual(['value']);
});
