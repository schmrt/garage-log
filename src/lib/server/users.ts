// User accounts: first-run setup, sign-up, login checks, passwords, preferences,
// and the admin's tools (create, reset password, disable, delete).

import { and, count, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { deleteAssetCompletely } from './assets.ts';
import { deleteUserSessions } from './auth/sessions.ts';
import {
	PASSWORD_MAX_LENGTH,
	PASSWORD_MIN_LENGTH,
	getDummyHash,
	hashPassword,
	verifyPassword
} from './auth/password.ts';
import type { Db } from './db/index.ts';
import { assets, users } from './db/schema.ts';
import { UserError } from './errors.ts';
import { nowUtc } from './ids.ts';

export type User = typeof users.$inferSelect;
/** A user without the password hash, safe to send to a page. */
export type PublicUser = Omit<User, 'passwordHash'>;

export function toPublicUser(user: User): PublicUser {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars -- removed on purpose
	const { passwordHash, ...rest } = user;
	return rest;
}

// Shared input rules, used by the setup, sign-up and admin forms.
export const usernameField = z
	.string()
	.trim()
	.toLowerCase()
	.regex(/^[a-z0-9._-]{3,32}$/, 'Use 3–32 letters, numbers, dots, dashes or underscores.');
export const displayNameField = z
	.string()
	.trim()
	.min(1, 'Display name is required.')
	.max(60, 'Keep it under 60 characters.');
export const passwordField = z
	.string()
	.min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
	.max(PASSWORD_MAX_LENGTH, 'That password is too long.');

export function countUsers(db: Db): number {
	return db.select({ n: count() }).from(users).get()?.n ?? 0;
}

export function getUser(db: Db, id: string): User | undefined {
	return db.select().from(users).where(eq(users.id, id)).get();
}

export function listUsers(db: Db): PublicUser[] {
	return db.select().from(users).orderBy(users.username).all().map(toPublicUser);
}

export async function createUser(
	db: Db,
	input: { username: string; displayName: string; password: string; role: 'admin' | 'user' }
): Promise<User> {
	const existing = db.select().from(users).where(eq(users.username, input.username)).get();
	if (existing) throw new UserError('That username is taken.', 'username');

	const passwordHash = await hashPassword(input.password);
	return db
		.insert(users)
		.values({
			username: input.username,
			displayName: input.displayName,
			passwordHash,
			role: input.role
		})
		.returning()
		.get();
}

/**
 * Creates the first account, as admin. Refuses once any user exists, so the setup
 * page cannot be used later to make a second admin.
 */
export async function createFirstAdmin(
	db: Db,
	input: { username: string; displayName: string; password: string }
): Promise<User> {
	if (countUsers(db) > 0) throw new UserError('Setup has already been completed.');
	return createUser(db, { ...input, role: 'admin' });
}

/**
 * Checks a username and password. Returns the user, or null for a wrong password,
 * unknown username or disabled account (the page shows the same message for all three).
 */
export async function authenticate(
	db: Db,
	username: string,
	password: string
): Promise<User | null> {
	const user = db
		.select()
		.from(users)
		.where(eq(users.username, username.trim().toLowerCase()))
		.get();
	if (!user) {
		// Hash anyway so an unknown username takes as long as a wrong password.
		await verifyPassword(password, await getDummyHash());
		return null;
	}
	const ok = await verifyPassword(password, user.passwordHash);
	if (!ok || user.disabledAt) return null;
	return user;
}

/** A user changing their own password. Logs out their other browsers. */
export async function changeOwnPassword(
	db: Db,
	userId: string,
	currentPassword: string,
	newPassword: string,
	keepSessionToken: string
): Promise<void> {
	const user = getUser(db, userId);
	if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
		throw new UserError('Current password is not correct.', 'currentPassword');
	}
	const passwordHash = await hashPassword(newPassword);
	db.update(users).set({ passwordHash }).where(eq(users.id, userId)).run();
	deleteUserSessions(db, userId, keepSessionToken);
}

/** The admin sets a new password for someone; that person is logged out everywhere. */
export async function adminResetPassword(
	db: Db,
	userId: string,
	newPassword: string
): Promise<void> {
	const passwordHash = await hashPassword(newPassword);
	db.update(users).set({ passwordHash }).where(eq(users.id, userId)).run();
	deleteUserSessions(db, userId);
}

export function setUserDisabled(db: Db, actingUserId: string, userId: string, disabled: boolean) {
	if (userId === actingUserId) throw new UserError('You cannot disable your own account.');
	if (disabled) assertNotLastAdmin(db, userId);
	db.update(users)
		.set({ disabledAt: disabled ? nowUtc() : null })
		.where(eq(users.id, userId))
		.run();
	if (disabled) deleteUserSessions(db, userId);
}

export function setUserRole(db: Db, actingUserId: string, userId: string, role: 'admin' | 'user') {
	if (userId === actingUserId) throw new UserError('You cannot change your own role.');
	if (role === 'user') assertNotLastAdmin(db, userId);
	db.update(users).set({ role }).where(eq(users.id, userId)).run();
}

/**
 * Deletes a user. Their assets either move to another user (`transferTo`) or are
 * deleted with all their history and files. Shares and sessions go with the user.
 */
export function deleteUser(
	db: Db,
	dataDir: string,
	actingUserId: string,
	userId: string,
	options: { transferTo: string } | { deleteAssets: true }
): void {
	if (userId === actingUserId) throw new UserError('You cannot delete your own account.');
	assertNotLastAdmin(db, userId);

	const owned = db.select().from(assets).where(eq(assets.ownerId, userId)).all();
	if ('transferTo' in options) {
		const target = getUser(db, options.transferTo);
		if (!target || target.id === userId) throw new UserError('Pick someone to receive the assets.');
		db.transaction((tx) => {
			tx.update(assets).set({ ownerId: target.id }).where(eq(assets.ownerId, userId)).run();
			tx.delete(users).where(eq(users.id, userId)).run();
		});
	} else {
		for (const asset of owned) deleteAssetCompletely(db, dataDir, asset.id);
		db.delete(users).where(eq(users.id, userId)).run();
	}
}

function assertNotLastAdmin(db: Db, userId: string) {
	const user = getUser(db, userId);
	if (user?.role !== 'admin') return;
	const otherActiveAdmins =
		db
			.select({ n: count() })
			.from(users)
			.where(and(eq(users.role, 'admin'), ne(users.id, userId), isNull(users.disabledAt)))
			.get()?.n ?? 0;
	if (otherActiveAdmins === 0) {
		throw new UserError('There must always be at least one active admin.');
	}
}

export const preferencesSchema = z.object({
	displayName: displayNameField,
	prefDistanceUnit: z.enum(['mi', 'km']),
	prefVolumeUnit: z.enum(['gal_us', 'gal_uk', 'l']),
	prefCurrency: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z]{3}$/, 'Use a three-letter currency code such as USD or EUR.'),
	prefDateFormat: z.enum(['auto', 'iso', 'mdy', 'dmy'])
});

export function updatePreferences(
	db: Db,
	userId: string,
	prefs: z.infer<typeof preferencesSchema>
): void {
	db.update(users).set(prefs).where(eq(users.id, userId)).run();
}

export function updateTheme(db: Db, userId: string, theme: 'auto' | 'light' | 'dark'): void {
	db.update(users).set({ prefTheme: theme }).where(eq(users.id, userId)).run();
}
