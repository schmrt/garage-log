// Your notification channels: add a Discord webhook, send a test, choose the default, delete.
// Also lists recent deliveries so failed ones are visible. Webhook URLs never leave the server.

import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { getConfig } from '#lib/server/config.ts';
import { today } from '#lib/server/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import { sendTestMessage } from '#lib/server/notify/check.ts';
import {
	addChannel,
	channelSchema,
	deleteChannel,
	getChannel,
	listChannels,
	recentDeliveries,
	setDefaultChannel
} from '#lib/server/notify/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const user = requireUser(locals);
	const db = getDb();
	const config = getConfig();
	return {
		channels: listChannels(db, user.id),
		deliveries: recentDeliveries(db, user.id),
		notifyTime: config.notifyTime,
		timeZone: config.timeZone,
		hasBaseUrl: Boolean(config.baseUrl)
	};
};

const idSchema = z.object({ channelId: z.string() });

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(channelSchema, formData);
		if (!parsed.ok) return parsed.failure;
		addChannel(getDb(), user.id, parsed.data);
		return { done: `Added ${parsed.data.name}. Send a test to check it works.` };
	},

	test: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(idSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		const db = getDb();
		const channel = getChannel(db, user.id, parsed.data.channelId);
		if (!channel) error(404, 'Not found');
		const result = await sendTestMessage(db, channel, today());
		return result.ok
			? { done: `Test sent to ${channel.name}. Check Discord.` }
			: { testError: `Test to ${channel.name} failed: ${result.error}` };
	},

	makeDefault: async ({ request, locals }) => {
		const user = requireUser(locals);
		const formData = await request.formData();
		const parsed = parseForm(idSchema, formData);
		if (!parsed.ok) return parsed.failure;
		try {
			setDefaultChannel(getDb(), user.id, parsed.data.channelId);
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Default channel changed.' };
	},

	delete: async ({ request, locals }) => {
		const user = requireUser(locals);
		const parsed = parseForm(idSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		deleteChannel(getDb(), user.id, parsed.data.channelId);
		return { done: 'Channel deleted.' };
	}
};
