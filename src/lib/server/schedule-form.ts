// Helpers for the schedule item pages: turning a saved item back into form values,
// and the shared editor-only guard for schedule actions.

import { requireAsset } from './access.ts';
import { getDb } from './db/index.ts';
import { requireUser } from './guards.ts';
import type { ScheduleItem } from './schedule.ts';

/** Editors and owners may change the schedule; viewers may not. */
export function editableAsset(locals: App.Locals, assetId: string) {
	const user = requireUser(locals);
	return requireAsset(getDb(), user.id, assetId, 'editor').asset;
}

/** A saved item as the text values the form expects. */
export function itemToFormValues(item: ScheduleItem): Record<string, string> {
	const s = (v: number | string | null) => (v == null ? '' : String(v));
	return {
		name: item.name,
		category: item.category,
		meterId: item.meterId ?? '',
		componentId: item.componentId ?? '',
		oneOff: item.oneOff ? 'on' : '',
		meterInterval: s(item.meterInterval),
		timeInterval: s(item.timeInterval),
		timeUnit: item.timeUnit,
		dueDate: s(item.dueDate),
		dueMeter: s(item.dueMeter),
		leadMeter: s(item.leadMeter),
		leadDays: s(item.leadDays),
		// The saved baseline is shown as a known "last done" so editing keeps it.
		lastDone: 'known',
		lastDoneDate: item.baselineDate,
		lastDoneMeter: s(item.baselineMeter),
		notes: item.notes,
		partsSpec: item.partsSpec
	};
}
