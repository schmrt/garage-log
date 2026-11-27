// Builds the starting values for the service form: for a new record (optionally with
// schedule items pre-ticked), from a saved record, or from a submitted form that failed.

import type { getServiceRecord } from './service.ts';

export type ServiceFormInitial = {
	date: string;
	performedBy: 'self' | 'shop';
	shopName: string;
	notes: string;
	tags: string;
	/** Cost as typed, e.g. "89.99"; empty for none. */
	cost: string;
	done: string[];
	parts: Record<string, string>;
	types: Record<string, string>;
	other: { description: string; type: string; parts: string }[];
	readings: Record<string, string>;
};

const EMPTY_OTHER = { description: '', type: 'service', parts: '' };

/** A new record dated today, with the given items ticked and their parts spec filled in. */
export function initialForNew(
	today: string,
	tickedIds: string[],
	items: { id: string; partsSpec: string }[],
	meters: { id: string; currentValue: number | null }[]
): ServiceFormInitial {
	const ticked = items.filter((i) => tickedIds.includes(i.id));
	return {
		date: today,
		performedBy: 'self',
		shopName: '',
		notes: '',
		tags: '',
		cost: '',
		done: ticked.map((i) => i.id),
		parts: Object.fromEntries(ticked.map((i) => [i.id, i.partsSpec])),
		types: {},
		other: ticked.length > 0 ? [] : [{ ...EMPTY_OTHER }],
		readings: Object.fromEntries(
			meters.map((m) => [m.id, m.currentValue == null ? '' : String(m.currentValue)])
		)
	};
}

export function initialFromRecord(
	details: NonNullable<ReturnType<typeof getServiceRecord>>,
	costCents: number | null
): ServiceFormInitial {
	const linked = details.lines.filter((l) => l.scheduleItemId);
	return {
		date: details.record.date,
		performedBy: details.record.performedBy,
		shopName: details.record.shopName,
		notes: details.record.notes,
		tags: details.record.tags,
		cost: costCents == null ? '' : (costCents / 100).toFixed(2),
		done: linked.map((l) => l.scheduleItemId!),
		parts: Object.fromEntries(linked.map((l) => [l.scheduleItemId!, l.parts])),
		types: Object.fromEntries(linked.map((l) => [l.scheduleItemId!, l.type])),
		other: details.lines
			.filter((l) => !l.scheduleItemId)
			.map((l) => ({ description: l.description, type: l.type, parts: l.parts })),
		readings: Object.fromEntries(details.readings.map((r) => [r.meterId, String(r.value)]))
	};
}

/** What the user typed, so a form with a mistake comes back filled in. */
export function initialFromForm(formData: FormData): ServiceFormInitial {
	const text = (name: string) => {
		const v = formData.get(name);
		return typeof v === 'string' ? v : '';
	};
	const all = (name: string) => formData.getAll(name).map((v) => (typeof v === 'string' ? v : ''));
	const done = all('done');
	const parts: Record<string, string> = {};
	const types: Record<string, string> = {};
	const readings: Record<string, string> = {};
	for (const [key, value] of formData.entries()) {
		if (typeof value !== 'string') continue;
		if (key.startsWith('parts_')) parts[key.slice(6)] = value;
		if (key.startsWith('type_')) types[key.slice(5)] = value;
		if (key.startsWith('reading_')) readings[key.slice(8)] = value;
	}
	const descriptions = all('otherDescription');
	const otherTypes = all('otherType');
	const otherParts = all('otherParts');
	return {
		date: text('date'),
		performedBy: text('performedBy') === 'shop' ? 'shop' : 'self',
		shopName: text('shopName'),
		notes: text('notes'),
		tags: text('tags'),
		cost: text('cost'),
		done,
		parts,
		types,
		other: descriptions.map((description, i) => ({
			description,
			type: otherTypes[i] ?? 'service',
			parts: otherParts[i] ?? ''
		})),
		readings
	};
}
