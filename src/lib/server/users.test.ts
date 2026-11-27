// Tests for accounts: passwords, first-run setup, login, sessions, invites, rate limiting,
// and the admin's disable/delete rules.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsset, listGarage } from './assets.ts';
import { hashPassword, verifyPassword } from './auth/password.ts';
import { LoginRateLimiter } from './auth/rate-limit.ts';
import { createSession, validateSession } from './auth/sessions.ts';
import { acceptInvite, createInvite, findOpenInvite } from './invites.ts';
import { insertUser, makeTestDb, type TestDb } from './test-helpers.ts';
import {
	authenticate,
	changeOwnPassword,
	createFirstAdmin,
	deleteUser,
	setUserDisabled
} from './users.ts';

let t: TestDb;
beforeEach(() => (t = makeTestDb()));
afterEach(() => t.cleanup());

describe('passwords', () => {
	it('verifies the right password and rejects others', async () => {
		const hash = await hashPassword('correct horse');
		expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
		expect(await verifyPassword('correct horse', hash)).toBe(true);
		expect(await verifyPassword('wrong horse', hash)).toBe(false);
		expect(await verifyPassword('correct horse', 'not a hash')).toBe(false);
	});

	it('makes a different hash each time (random salt)', async () => {
		expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
	});
});

describe('setup and login', () => {
	const admin = { username: 'ryan', displayName: 'Ryan', password: 'password123' };

	it('creates the first admin once only', async () => {
		const user = await createFirstAdmin(t.db, admin);
		expect(user.role).toBe('admin');
		await expect(createFirstAdmin(t.db, { ...admin, username: 'other' })).rejects.toThrow(
			/already/
		);
	});

	it('logs in with the right password only, and not when disabled', async () => {
		const user = await createFirstAdmin(t.db, admin);
		expect((await authenticate(t.db, 'RYAN', 'password123'))?.id).toBe(user.id);
		expect(await authenticate(t.db, 'ryan', 'nope')).toBeNull();
		expect(await authenticate(t.db, 'nobody', 'password123')).toBeNull();

		const other = insertUser(t, 'other', 'admin');
		setUserDisabled(t.db, other.id, user.id, true);
		expect(await authenticate(t.db, 'ryan', 'password123')).toBeNull();
	});

	it('changing a password logs out other sessions but keeps the current one', async () => {
		const user = await createFirstAdmin(t.db, admin);
		const here = createSession(t.db, user.id);
		const elsewhere = createSession(t.db, user.id);
		await changeOwnPassword(t.db, user.id, 'password123', 'newpassword1', here.token);
		expect(validateSession(t.db, here.token)).not.toBeNull();
		expect(validateSession(t.db, elsewhere.token)).toBeNull();
		await expect(
			changeOwnPassword(t.db, user.id, 'wrong', 'whatever123', here.token)
		).rejects.toThrow(/not correct/);
	});
});

describe('sessions', () => {
	it('expires after 30 days and renews when used in the second half', () => {
		const user = insertUser(t, 'a');
		const start = new Date('2026-01-01T00:00:00Z');
		const { token } = createSession(t.db, user.id, start);

		const day = 24 * 60 * 60 * 1000;
		expect(validateSession(t.db, token, new Date(start.getTime() + 5 * day))?.renewed).toBe(false);
		const later = validateSession(t.db, token, new Date(start.getTime() + 20 * day));
		expect(later?.renewed).toBe(true);
		// Renewed at day 20, so still valid at day 45, gone at day 51.
		expect(validateSession(t.db, token, new Date(start.getTime() + 45 * day))).not.toBeNull();
		expect(validateSession(t.db, token, new Date(start.getTime() + 80 * day))).toBeNull();
	});

	it('rejects unknown tokens', () => {
		expect(validateSession(t.db, 'made-up')).toBeNull();
	});
});

describe('invites', () => {
	it('can be used once to create an account', async () => {
		const admin = insertUser(t, 'admin', 'admin');
		const { token } = createInvite(t.db, admin.id, 'for Sam');
		const sam = await acceptInvite(t.db, token, {
			username: 'sam',
			displayName: 'Sam',
			password: 'password123'
		});
		expect(sam.role).toBe('user');
		expect(findOpenInvite(t.db, token)).toBeUndefined();
		await expect(
			acceptInvite(t.db, token, { username: 'sam2', displayName: 'S', password: 'password123' })
		).rejects.toThrow(/expired|used/);
	});

	it('stops working after it expires', () => {
		const admin = insertUser(t, 'admin', 'admin');
		const { token } = createInvite(t.db, admin.id, '', new Date('2020-01-01'));
		expect(findOpenInvite(t.db, token)).toBeUndefined();
	});
});

describe('rate limiting', () => {
	it('blocks after 5 failures for one account and lets up after 15 minutes', () => {
		let now = 0;
		const limiter = new LoginRateLimiter(() => now);
		for (let i = 0; i < 5; i++) limiter.recordFailure('1.2.3.4', 'ryan');
		expect(limiter.minutesUntilAllowed('1.2.3.4', 'ryan')).toBe(15);
		expect(limiter.minutesUntilAllowed('1.2.3.4', 'sam')).toBe(0);
		now = 15 * 60 * 1000 + 1;
		expect(limiter.minutesUntilAllowed('1.2.3.4', 'ryan')).toBe(0);
	});

	it('blocks an address that tries many usernames', () => {
		const limiter = new LoginRateLimiter(() => 0);
		for (let i = 0; i < 20; i++) limiter.recordFailure('1.2.3.4', `user${i}`);
		expect(limiter.minutesUntilAllowed('1.2.3.4', 'brand-new')).toBeGreaterThan(0);
		expect(limiter.minutesUntilAllowed('5.6.7.8', 'brand-new')).toBe(0);
	});
});

describe('admin rules', () => {
	it('never removes the last active admin', () => {
		const admin = insertUser(t, 'admin', 'admin');
		const other = insertUser(t, 'other');
		expect(() => setUserDisabled(t.db, other.id, admin.id, true)).toThrow(/at least one/);
		expect(() => deleteUser(t.db, t.dir, other.id, admin.id, { deleteAssets: true })).toThrow(
			/at least one/
		);
	});

	it('cannot act on your own account', () => {
		const admin = insertUser(t, 'admin', 'admin');
		expect(() => setUserDisabled(t.db, admin.id, admin.id, true)).toThrow(/own/);
	});

	it('moves a deleted user’s assets to someone else, or deletes them', () => {
		const admin = insertUser(t, 'admin', 'admin');
		const leaving = insertUser(t, 'leaving');
		const another = insertUser(t, 'another');
		const make = (ownerId: string, name: string) =>
			createAsset(
				t.db,
				ownerId,
				{ type: 'car', name, meterUnit: 'mi', meterValue: 1 },
				'2026-11-01'
			);
		make(leaving.id, 'Truck');
		deleteUser(t.db, t.dir, admin.id, leaving.id, { transferTo: admin.id });
		expect(listGarage(t.db, admin.id, { show: 'active' }).map((c) => c.asset.name)).toEqual([
			'Truck'
		]);

		make(another.id, 'Bike');
		deleteUser(t.db, t.dir, admin.id, another.id, { deleteAssets: true });
		expect(listGarage(t.db, admin.id, { show: 'active' })).toHaveLength(1);
	});
});
