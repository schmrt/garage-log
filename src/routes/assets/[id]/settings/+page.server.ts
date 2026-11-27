// Settings tab (owner only): details, hero photo and focal point, meters, archive or sold,
// and delete. Every action checks the owner role on the server before doing anything.

import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { METER_UNITS } from '#lib/asset-types.ts';
import { requireAsset } from '#lib/server/access.ts';
import {
	assetDetailsSchema,
	deleteAssetCompletely,
	setAssetFeatures,
	setAssetStatus,
	setHero,
	setHeroFocus,
	updateAssetDetails
} from '#lib/server/assets.ts';
import { getConfig } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { failFromError, field, parseForm } from '#lib/server/forms.ts';
import { requireUser } from '#lib/server/guards.ts';
import {
	listShares,
	shareAsset,
	shareCandidates,
	transferOwnership,
	unshareAsset
} from '#lib/server/sharing.ts';
import { processHeroImage, removeHeroFiles, saveHeroFiles } from '#lib/server/images.ts';
import {
	addMeter,
	deleteMeter,
	getMeter,
	renameMeter,
	setPrimaryMeter
} from '#lib/server/meters.ts';
import type { Actions, PageServerLoad } from './$types';

/** Every action here is owner-only; this returns the asset after checking. */
function ownerAsset(locals: App.Locals, assetId: string) {
	const user = requireUser(locals);
	return requireAsset(getDb(), user.id, assetId, 'owner').asset;
}

export const load: PageServerLoad = ({ params, locals }) => {
	const asset = ownerAsset(locals, params.id);
	const db = getDb();
	return {
		shares: listShares(db, asset.id),
		candidates: shareCandidates(db, asset.id, asset.ownerId)
	};
};

/** A meter ID from the form, checked to belong to this asset. */
function meterOf(assetId: string, meterId: string) {
	const meter = getMeter(getDb(), meterId);
	if (!meter || meter.assetId !== assetId) error(404, 'Not found');
	return meter;
}

export const actions: Actions = {
	details: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(assetDetailsSchema, await request.formData());
		if (!parsed.ok) return parsed.failure;
		updateAssetDetails(getDb(), params.id, parsed.data);
		return { done: 'Details saved.' };
	},

	photo: async ({ request, params, locals }) => {
		const asset = ownerAsset(locals, params.id);
		const file = (await request.formData()).get('photo');
		if (!(file instanceof File) || file.size === 0) {
			return { photoError: 'Choose a photo first.' };
		}
		let processed;
		try {
			processed = await processHeroImage(Buffer.from(await file.arrayBuffer()));
		} catch (e) {
			const failure = failFromError(e);
			return { photoError: failure.data.errors.photo ?? failure.data.message };
		}
		const { dataDir } = getConfig();
		const imageId = saveHeroFiles(dataDir, asset.id, processed);
		setHero(getDb(), asset.id, imageId);
		if (asset.heroImage) removeHeroFiles(dataDir, asset.id, asset.heroImage);
		return { done: 'Photo updated. Tap the photo to choose what stays in frame.' };
	},

	removePhoto: ({ params, locals }) => {
		const asset = ownerAsset(locals, params.id);
		setHero(getDb(), asset.id, null);
		if (asset.heroImage) removeHeroFiles(getConfig().dataDir, asset.id, asset.heroImage);
		return { done: 'Photo removed.' };
	},

	focus: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(
			z.object({ x: z.coerce.number().min(0).max(100), y: z.coerce.number().min(0).max(100) }),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		setHeroFocus(getDb(), params.id, parsed.data.x, parsed.data.y);
		return { done: 'Focal point saved.' };
	},

	addMeter: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(
			z.object({ name: field.requiredText('Meter name', 40), unit: z.enum(METER_UNITS) }),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		addMeter(getDb(), params.id, parsed.data);
		return { done: `Added ${parsed.data.name}.` };
	},

	renameMeter: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(
			z.object({ meterId: z.string(), name: field.requiredText('Meter name', 40) }),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		renameMeter(getDb(), meterOf(params.id, parsed.data.meterId).id, parsed.data.name);
		return { done: 'Meter renamed.' };
	},

	primaryMeter: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(z.object({ meterId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		setPrimaryMeter(getDb(), params.id, meterOf(params.id, parsed.data.meterId).id);
		return { done: 'Main meter changed.' };
	},

	deleteMeter: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(z.object({ meterId: z.string() }), formData);
		if (!parsed.ok) return parsed.failure;
		try {
			deleteMeter(getDb(), params.id, meterOf(params.id, parsed.data.meterId).id);
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Meter deleted.' };
	},

	status: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(
			z.object({ status: z.enum(['active', 'archived', 'sold']) }),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		setAssetStatus(getDb(), params.id, parsed.data.status);
		return { done: parsed.data.status === 'active' ? 'Back in the garage.' : 'Status updated.' };
	},

	features: async ({ request, params, locals }) => {
		ownerAsset(locals, params.id);
		const parsed = parseForm(z.object({ fuelEnabled: field.checkbox() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		setAssetFeatures(getDb(), params.id, parsed.data);
		return { done: parsed.data.fuelEnabled ? 'Fuel log switched on.' : 'Fuel log switched off.' };
	},

	share: async ({ request, params, locals }) => {
		const asset = ownerAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(
			z.object({ userId: z.string().min(1, 'Pick someone.'), role: z.enum(['viewer', 'editor']) }),
			formData
		);
		if (!parsed.ok) return parsed.failure;
		try {
			shareAsset(getDb(), asset.id, asset.ownerId, parsed.data.userId, parsed.data.role);
		} catch (e) {
			return failFromError(e, formData);
		}
		return { done: 'Shared.' };
	},

	unshare: async ({ request, params, locals }) => {
		const asset = ownerAsset(locals, params.id);
		const parsed = parseForm(z.object({ userId: z.string() }), await request.formData());
		if (!parsed.ok) return parsed.failure;
		unshareAsset(getDb(), asset.id, parsed.data.userId);
		return { done: 'No longer shared with them.' };
	},

	transfer: async ({ request, params, locals }) => {
		const asset = ownerAsset(locals, params.id);
		const formData = await request.formData();
		const parsed = parseForm(
			z.object({
				toUserId: z.string().min(1, 'Pick someone.'),
				confirm: z.string().refine((v) => v.trim() === asset.name, {
					message: `Type the name exactly: ${asset.name}`
				})
			}),
			formData
		);
		if (!parsed.ok) return parsed.failure;
		try {
			transferOwnership(getDb(), asset.id, asset.ownerId, parsed.data.toUserId);
		} catch (e) {
			return failFromError(e, formData);
		}
		// You are an editor now, so the owner-only Settings page is no longer yours.
		redirect(303, `/assets/${asset.id}`);
	},

	delete: async ({ request, params, locals }) => {
		const asset = ownerAsset(locals, params.id);
		const parsed = parseForm(
			z.object({
				confirm: z.string().refine((v) => v.trim() === asset.name, {
					message: `Type the name exactly: ${asset.name}`
				})
			}),
			await request.formData()
		);
		if (!parsed.ok) return parsed.failure;
		deleteAssetCompletely(getDb(), getConfig().dataDir, asset.id);
		redirect(303, '/');
	}
};
