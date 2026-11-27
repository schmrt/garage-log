// The REST API's logic (version 1): plain functions that take the logged-in user and return
// JSON-ready objects. The /api/v1 routes only parse the request and call these.

import { z } from 'zod';
import { SERVICE_TYPES } from '../../schedule-types.ts';
import { requireAsset } from '../access.ts';
import { listGarage } from '../assets.ts';
import type { Db } from '../db/index.ts';
import { UserError } from '../errors.ts';
import { addReading, getMeter, listMeters } from '../meters.ts';
import { assetStatus, listScheduleWithDue, type ScheduleItemWithDue } from '../schedule.ts';
import { createServiceRecord } from '../service.ts';
import type { PublicUser } from '../users.ts';

const date = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2026-11-27')
	.refine((v) => !Number.isNaN(Date.parse(v)), 'must be a real date');

function assetSummary(
	db: Db,
	card: ReturnType<typeof listGarage>[number],
	today: string
): Record<string, unknown> {
	const status = assetStatus(db, card.asset.id, today);
	return {
		id: card.asset.id,
		name: card.asset.name,
		type: card.asset.type,
		year: card.asset.year,
		make: card.asset.make,
		model: card.asset.model,
		status: card.asset.status,
		role: card.role,
		meter: card.primaryMeter,
		/** "ok", "due_soon" or "overdue", with the most urgent item named. */
		due: status ? { state: status.state, item: status.itemName } : { state: 'ok', item: null }
	};
}

function itemJson(x: ScheduleItemWithDue) {
	return {
		id: x.item.id,
		name: x.item.name,
		category: x.item.category,
		state: x.due.state,
		meter: x.meter
			? {
					id: x.meter.id,
					name: x.meter.name,
					unit: x.meter.unit,
					dueAt: x.due.meter?.dueAt ?? null,
					remaining: x.due.meter?.remaining ?? null,
					estimatedDate: x.due.meter?.estimatedDate ?? null
				}
			: null,
		time: x.due.time
			? { dueDate: x.due.time.dueDate, daysRemaining: x.due.time.daysRemaining }
			: null,
		lastDone: x.due.lastDone
	};
}

/** GET /api/v1/assets: everything the user can see, in their garage order. */
export function listAssetsJson(db: Db, user: PublicUser, today: string, includeInactive: boolean) {
	const cards = [
		...listGarage(db, user.id, { show: 'active' }),
		...(includeInactive ? listGarage(db, user.id, { show: 'inactive' }) : [])
	];
	return { assets: cards.map((c) => assetSummary(db, c, today)) };
}

/** GET /api/v1/assets/{id}: one asset with its meters and full schedule. */
export function getAssetJson(db: Db, user: PublicUser, assetId: string, today: string) {
	const { asset, role } = requireAsset(db, user.id, assetId, 'viewer');
	const status = assetStatus(db, asset.id, today);
	return {
		id: asset.id,
		name: asset.name,
		type: asset.type,
		year: asset.year,
		make: asset.make,
		model: asset.model,
		status: asset.status,
		role,
		due: status ? { state: status.state, item: status.itemName } : { state: 'ok', item: null },
		meters: listMeters(db, asset.id).map((m) => ({
			id: m.id,
			name: m.name,
			unit: m.unit,
			primary: m.isPrimary,
			value: m.currentValue,
			lastReadingDate: m.lastReadingDate
		})),
		schedule: listScheduleWithDue(db, asset.id, today).map(itemJson)
	};
}

/**
 * GET /api/v1/due: items due soon or overdue on active assets, most urgent first, with counts.
 * A Home Assistant REST sensor can read `overdueCount` directly.
 */
export function listDueJson(db: Db, user: PublicUser, today: string) {
	const items = [];
	for (const card of listGarage(db, user.id, { show: 'active' })) {
		for (const x of listScheduleWithDue(db, card.asset.id, today)) {
			if (x.due.state === 'overdue' || x.due.state === 'due_soon')
				items.push({ asset: { id: card.asset.id, name: card.asset.name }, ...itemJson(x) });
		}
	}
	// Overdue first, then due soon, keeping each asset's own urgency order.
	items.sort((a, b) => Number(b.state === 'overdue') - Number(a.state === 'overdue'));
	return {
		overdueCount: items.filter((i) => i.state === 'overdue').length,
		dueSoonCount: items.filter((i) => i.state === 'due_soon').length,
		items
	};
}

export const readingBody = z.object({
	value: z.number().min(0).max(1e9),
	/** Defaults to today. */
	date: date.optional(),
	/** Defaults to the asset's primary meter. */
	meterId: z.string().optional(),
	note: z.string().max(200).optional()
});

/** POST /api/v1/assets/{id}/readings: adds a meter reading (editors and owners). */
export function addReadingJson(
	db: Db,
	user: PublicUser,
	assetId: string,
	body: z.infer<typeof readingBody>,
	today: string
) {
	requireAsset(db, user.id, assetId, 'editor');
	const meterId = body.meterId ?? listMeters(db, assetId)[0]?.id;
	const meter = meterId ? getMeter(db, meterId) : undefined;
	if (!meter || meter.assetId !== assetId) throw new UserError('Unknown meterId for this asset.');
	const day = body.date ?? today;
	if (day > today) throw new UserError('date is in the future.');
	const { reading, warning } = addReading(db, meter.id, {
		date: day,
		value: body.value,
		note: body.note ?? '',
		source: 'api'
	});
	return {
		reading: {
			id: reading.id,
			meterId: meter.id,
			date: reading.date,
			value: reading.value,
			unit: meter.unit
		},
		warning
	};
}

export const serviceBody = z.object({
	date: date.optional(),
	performedBy: z.enum(['self', 'shop']).default('self'),
	shopName: z.string().max(100).default(''),
	notes: z.string().max(5000).default(''),
	/** Total cost as a decimal amount in your currency, e.g. 89.95. */
	cost: z.number().min(0).max(10_000_000).optional(),
	/** Meter values at the service, e.g. { "<meterId>": 48250 }. */
	readings: z.record(z.string(), z.number().min(0).max(1e9)).default({}),
	items: z
		.array(
			z.object({
				/** Completes this schedule item; leave out for unplanned work. */
				scheduleItemId: z.string().optional(),
				/** Defaults to the schedule item's name. */
				description: z.string().max(200).optional(),
				type: z.enum(SERVICE_TYPES).default('service'),
				parts: z.string().max(500).default('')
			})
		)
		.min(1)
		.max(50)
});

/** POST /api/v1/assets/{id}/service: logs a service record (editors and owners). */
export function addServiceJson(
	db: Db,
	user: PublicUser,
	assetId: string,
	body: z.infer<typeof serviceBody>,
	today: string
) {
	requireAsset(db, user.id, assetId, 'editor');
	const day = body.date ?? today;
	if (day > today) throw new UserError('date is in the future.');
	const assetMeters = listMeters(db, assetId);
	const items = new Map(listScheduleWithDue(db, assetId, today).map((x) => [x.item.id, x.item]));
	const readings = Object.entries(body.readings).map(([meterId, value]) => {
		if (!assetMeters.some((m) => m.id === meterId))
			throw new UserError(`Unknown meter ${meterId} for this asset.`);
		return { meterId, value };
	});
	const lines = body.items.map((line) => {
		const item = line.scheduleItemId ? items.get(line.scheduleItemId) : undefined;
		if (line.scheduleItemId && !item)
			throw new UserError(`Unknown or paused schedule item ${line.scheduleItemId}.`);
		const description = (line.description ?? item?.name ?? '').trim();
		if (!description) throw new UserError('Each item needs a description or a scheduleItemId.');
		return { scheduleItemId: item?.id ?? null, description, type: line.type, parts: line.parts };
	});
	const { record, warnings } = createServiceRecord(
		db,
		assetId,
		{
			date: day,
			performedBy: body.performedBy,
			shopName: body.shopName,
			notes: body.notes,
			tags: '',
			costCents: body.cost == null ? null : Math.round(body.cost * 100),
			readings,
			lines
		},
		user.prefCurrency
	);
	return { serviceRecord: { id: record.id, date: record.date }, warnings };
}
