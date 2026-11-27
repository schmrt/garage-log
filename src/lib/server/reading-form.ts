// Shared handling for the "Update mileage" form, used on the asset Overview page.
// Checks the meter belongs to the asset, then saves the reading.

import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import type { Db } from './db/index.ts';
import { field, parseForm } from './forms.ts';
import { addReading, getMeter } from './meters.ts';
import { queueAssetCheck } from './notify/scheduler.ts';

export const readingSchema = z.object({
	meterId: z.string().min(1),
	value: field.number('Reading'),
	date: field.date('Date'),
	note: field.text(200)
});

export function saveReadingFromForm(db: Db, assetId: string, formData: FormData, today: string) {
	const parsed = parseForm(readingSchema, formData);
	if (!parsed.ok) return parsed.failure;
	const meter = getMeter(db, parsed.data.meterId);
	// A meter ID from another asset would let an editor of one asset write to another.
	if (!meter || meter.assetId !== assetId) {
		return fail(400, { errors: { meterId: 'Pick a meter.' }, values: {} });
	}
	if (parsed.data.date > today) {
		return fail(400, {
			errors: { date: 'That date is in the future.' },
			values: { value: String(parsed.data.value), date: parsed.data.date }
		});
	}
	const { warning } = addReading(db, meter.id, parsed.data);
	// A new reading can make something due, or end a "please update your mileage" nudge.
	queueAssetCheck(assetId);
	return { readingSaved: true, warning };
}
