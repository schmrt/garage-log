// A user's notification channels and per-asset reminder choices.
// Webhook URLs are secrets: pages only ever receive a masked version.

import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import { notificationChannels, notificationLog, notificationRoutes } from '../db/schema.ts';
import { UserError } from '../errors.ts';
import { field } from '../forms.ts';
import { isDiscordWebhookUrl, isWebhookUrl, maskSecret, maskWebhook } from './channels.ts';

export type ChannelRow = typeof notificationChannels.$inferSelect;
export type SafeChannel = {
	id: string;
	name: string;
	type: 'discord' | 'webhook';
	isDefault: boolean;
	masked: string;
};

/** A Discord webhook must be on Discord's own hosts; a generic webhook may be any http(s) URL. */
export const channelSchema = z
	.object({
		type: z.enum(['discord', 'webhook']).default('discord'),
		name: field.requiredText('Name', 60),
		url: z.string().trim().max(2000, 'That URL is too long.')
	})
	.superRefine((v, ctx) => {
		if (v.type === 'discord' && !isDiscordWebhookUrl(v.url))
			ctx.addIssue({
				code: 'custom',
				path: ['url'],
				message: 'Paste a Discord webhook URL (https://discord.com/api/webhooks/…).'
			});
		if (v.type === 'webhook' && !isWebhookUrl(v.url))
			ctx.addIssue({
				code: 'custom',
				path: ['url'],
				message: 'Enter an http:// or https:// address, without a user name or password in it.'
			});
	});

function toSafe(row: ChannelRow): SafeChannel {
	const { url } = JSON.parse(row.config) as { url: string };
	return {
		id: row.id,
		name: row.name,
		type: row.type,
		isDefault: row.isDefault,
		masked: row.type === 'webhook' ? maskWebhook(url) : maskSecret(url)
	};
}

export function listChannels(db: Db, userId: string): SafeChannel[] {
	return db
		.select()
		.from(notificationChannels)
		.where(eq(notificationChannels.userId, userId))
		.orderBy(desc(notificationChannels.isDefault), notificationChannels.name)
		.all()
		.map(toSafe);
}

/** The full row, including the secret, for sending. Only for the channel's own user. */
export function getChannel(db: Db, userId: string, channelId: string): ChannelRow | undefined {
	return db
		.select()
		.from(notificationChannels)
		.where(and(eq(notificationChannels.id, channelId), eq(notificationChannels.userId, userId)))
		.get();
}

/** Adds a Discord or webhook channel. A user's first channel becomes their default. */
export function addChannel(
	db: Db,
	userId: string,
	input: { type?: 'discord' | 'webhook'; name: string; url: string }
): ChannelRow {
	const isFirst = !db
		.select()
		.from(notificationChannels)
		.where(eq(notificationChannels.userId, userId))
		.get();
	return db
		.insert(notificationChannels)
		.values({
			userId,
			type: input.type ?? 'discord',
			name: input.name,
			config: JSON.stringify({ url: input.url }),
			isDefault: isFirst
		})
		.returning()
		.get();
}

export function setDefaultChannel(db: Db, userId: string, channelId: string): void {
	if (!getChannel(db, userId, channelId)) throw new UserError('Channel not found.');
	db.transaction((tx) => {
		tx.update(notificationChannels)
			.set({ isDefault: false })
			.where(eq(notificationChannels.userId, userId))
			.run();
		tx.update(notificationChannels)
			.set({ isDefault: true })
			.where(eq(notificationChannels.id, channelId))
			.run();
	});
}

/** Deletes a channel and its delivery log; routes that used it fall back to the default. */
export function deleteChannel(db: Db, userId: string, channelId: string): void {
	const row = getChannel(db, userId, channelId);
	if (!row) return;
	db.delete(notificationChannels).where(eq(notificationChannels.id, row.id)).run();
	if (row.isDefault) {
		const next = db
			.select()
			.from(notificationChannels)
			.where(eq(notificationChannels.userId, userId))
			.get();
		if (next)
			db.update(notificationChannels)
				.set({ isDefault: true })
				.where(eq(notificationChannels.id, next.id))
				.run();
	}
}

// ---------------------------------------------------------------- Per-asset choices

export type RouteSettings = {
	enabled: boolean;
	/** Null = the user's default channel. */
	channelId: string | null;
	dueSoon: boolean;
	overdue: boolean;
	overdueRepeat: boolean;
	staleMeter: boolean;
	weeklyDigest: boolean;
};

/** Spec defaults: everything on except the weekly digest. */
const DEFAULTS: Omit<RouteSettings, 'enabled' | 'channelId'> = {
	dueSoon: true,
	overdue: true,
	overdueRepeat: true,
	staleMeter: true,
	weeklyDigest: false
};

/**
 * A user's settings for an asset. Without a saved row, the owner gets reminders on their
 * default channel and someone it was shared with gets none until they switch them on.
 */
export function getRoute(
	db: Db,
	userId: string,
	assetId: string,
	isOwner: boolean
): RouteSettings & { saved: boolean } {
	const row = db
		.select()
		.from(notificationRoutes)
		.where(and(eq(notificationRoutes.userId, userId), eq(notificationRoutes.assetId, assetId)))
		.get();
	if (!row) return { enabled: isOwner, channelId: null, ...DEFAULTS, saved: false };
	return {
		enabled: row.enabled,
		channelId: row.channelId,
		dueSoon: row.dueSoon,
		overdue: row.overdue,
		overdueRepeat: row.overdueRepeat,
		staleMeter: row.staleMeter,
		weeklyDigest: row.weeklyDigest,
		saved: true
	};
}

export function saveRoute(db: Db, userId: string, assetId: string, settings: RouteSettings): void {
	if (settings.channelId && !getChannel(db, userId, settings.channelId))
		throw new UserError('Pick one of your channels.');
	db.insert(notificationRoutes)
		.values({ userId, assetId, ...settings })
		.onConflictDoUpdate({
			target: [notificationRoutes.userId, notificationRoutes.assetId],
			set: settings
		})
		.run();
}

/** The channel reminders for this asset go to, or null for none. */
export function channelForAsset(db: Db, userId: string, route: RouteSettings): ChannelRow | null {
	if (!route.enabled) return null;
	if (route.channelId) return getChannel(db, userId, route.channelId) ?? null;
	return (
		db
			.select()
			.from(notificationChannels)
			.where(and(eq(notificationChannels.userId, userId), eq(notificationChannels.isDefault, true)))
			.get() ?? null
	);
}

/** Recent deliveries on a user's channels, newest first, for the "what was sent" list. */
export function recentDeliveries(db: Db, userId: string, limit = 30) {
	return db
		.select({
			id: notificationLog.id,
			summary: notificationLog.summary,
			kind: notificationLog.kind,
			status: notificationLog.status,
			error: notificationLog.error,
			attempts: notificationLog.attempts,
			updatedAt: notificationLog.updatedAt,
			channelName: notificationChannels.name
		})
		.from(notificationLog)
		.innerJoin(notificationChannels, eq(notificationChannels.id, notificationLog.channelId))
		.where(eq(notificationChannels.userId, userId))
		.orderBy(desc(notificationLog.updatedAt))
		.limit(limit)
		.all();
}
