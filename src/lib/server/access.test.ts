// Tests for who can see and change an asset: owner, editor, viewer, stranger and admin.
// These rules protect every asset page, so they are tested directly.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAssetRole, hasRole, requireAsset } from './access.ts';
import { createAsset, listGarage } from './assets.ts';
import { assetShares } from './db/schema.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';

let t: TestDb;
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

function setup() {
	const owner = insertUser(t, 'owner');
	const editor = insertUser(t, 'editor');
	const viewer = insertUser(t, 'viewer');
	const stranger = insertUser(t, 'stranger');
	const admin = insertUser(t, 'admin', 'admin');
	const asset = createAsset(
		t.db,
		owner.id,
		{ type: 'car', name: 'Civic', meterUnit: 'mi', meterValue: 1000 },
		'2026-11-01'
	);
	t.db.insert(assetShares).values({ assetId: asset.id, userId: editor.id, role: 'editor' }).run();
	t.db.insert(assetShares).values({ assetId: asset.id, userId: viewer.id, role: 'viewer' }).run();
	return { owner, editor, viewer, stranger, admin, asset };
}

/** requireAsset throws SvelteKit's error object; this returns its status, or 200 if allowed. */
function statusFor(userId: string, assetId: string, needed: 'owner' | 'editor' | 'viewer') {
	try {
		requireAsset(t.db, userId, assetId, needed);
		return 200;
	} catch (e) {
		return (e as { status: number }).status;
	}
}

describe('asset access', () => {
	it('gives each person the right role', () => {
		const { owner, editor, viewer, stranger, admin, asset } = setup();
		expect(getAssetRole(t.db, owner.id, asset.id)?.role).toBe('owner');
		expect(getAssetRole(t.db, editor.id, asset.id)?.role).toBe('editor');
		expect(getAssetRole(t.db, viewer.id, asset.id)?.role).toBe('viewer');
		expect(getAssetRole(t.db, stranger.id, asset.id)).toBeNull();
		// Being an instance admin grants nothing on other people's assets.
		expect(getAssetRole(t.db, admin.id, asset.id)).toBeNull();
	});

	it.each([
		// who,        needs viewer, needs editor, needs owner
		['owner', 200, 200, 200],
		['editor', 200, 200, 403],
		['viewer', 200, 403, 403],
		['stranger', 404, 404, 404],
		['admin', 404, 404, 404]
	] as const)('%s gets %i / %i / %i', (who, asViewer, asEditor, asOwner) => {
		const people = setup();
		const userId = people[who].id;
		expect(statusFor(userId, people.asset.id, 'viewer')).toBe(asViewer);
		expect(statusFor(userId, people.asset.id, 'editor')).toBe(asEditor);
		expect(statusFor(userId, people.asset.id, 'owner')).toBe(asOwner);
	});

	it('returns 404 for an asset that does not exist', () => {
		const { owner } = setup();
		expect(statusFor(owner.id, 'no-such-id', 'viewer')).toBe(404);
	});

	it('ranks roles owner > editor > viewer', () => {
		expect(hasRole('owner', 'editor')).toBe(true);
		expect(hasRole('editor', 'owner')).toBe(false);
		expect(hasRole('viewer', 'viewer')).toBe(true);
	});

	it('shows each user only the assets they own or that are shared with them', () => {
		const { owner, viewer, stranger, asset } = setup();
		createAsset(
			t.db,
			stranger.id,
			{ type: 'bicycle', name: 'Stumpy', meterUnit: 'mi', meterValue: 0 },
			'2026-11-01'
		);
		const names = (userId: string) =>
			listGarage(t.db, userId, { show: 'active' }).map((card) => card.asset.name);
		expect(names(owner.id)).toEqual(['Civic']);
		expect(names(viewer.id)).toEqual(['Civic']);
		expect(names(stranger.id)).toEqual(['Stumpy']);
		expect(listGarage(t.db, viewer.id, { show: 'active' })[0].role).toBe('viewer');
		expect(asset.ownerId).toBe(owner.id);
	});
});
