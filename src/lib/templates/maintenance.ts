// Starter maintenance schedules offered when an asset is added, stored as plain data.
// To add an item or a new asset type, edit the lists below. No other code needs to change.
//
// These are common rules of thumb, NOT manufacturer figures. The app tells users to check
// their owner's manual. Distances are in miles; they are converted for kilometre meters.

import type { AssetType } from '../asset-types.ts';
import type { ScheduleCategory } from '../schedule-types.ts';

export type TemplateItem = {
	name: string;
	category: ScheduleCategory;
	/** Every N miles (converted for km meters). */
	miles?: number;
	/** Every N kilometres; used by templates saved from a km asset (converted for mile meters). */
	km?: number;
	/** Every N hours, measured on an hours meter (engine or ride hours). */
	hours?: number;
	/** Every N months. */
	months?: number;
	/** Saved templates also carry the item's parts spec and notes. */
	partsSpec?: string;
	notes?: string;
};

const carAndTruck: TemplateItem[] = [
	{ name: 'Engine oil and filter', category: 'engine', miles: 5000, months: 6 },
	{ name: 'Tire rotation', category: 'tires', miles: 5000, months: 6 },
	{ name: 'Cabin air filter', category: 'filters', miles: 15_000, months: 12 },
	{ name: 'Engine air filter', category: 'filters', miles: 30_000, months: 36 },
	{ name: 'Brake inspection', category: 'brakes', miles: 15_000, months: 12 },
	{ name: 'Brake fluid', category: 'fluids', months: 36 },
	{ name: 'Transmission fluid', category: 'fluids', miles: 60_000 },
	{ name: 'Coolant', category: 'fluids', miles: 100_000, months: 60 },
	{ name: 'Spark plugs', category: 'engine', miles: 100_000 },
	{ name: 'Wiper blades', category: 'body', months: 12 },
	{ name: 'Registration / inspection', category: 'paperwork', months: 12 }
];

const motorcycle: TemplateItem[] = [
	{ name: 'Engine oil and filter', category: 'engine', miles: 4000, months: 12 },
	{ name: 'Chain clean and lube', category: 'drivetrain', miles: 500 },
	{ name: 'Chain and sprocket inspection', category: 'drivetrain', miles: 4000 },
	{ name: 'Air filter', category: 'filters', miles: 12_000 },
	{ name: 'Brake fluid', category: 'fluids', months: 24 },
	{ name: 'Coolant', category: 'fluids', months: 24 },
	{ name: 'Valve clearance check', category: 'engine', miles: 16_000 }
];

const mountainBike: TemplateItem[] = [
	{ name: 'Chain lube', category: 'drivetrain', miles: 100 },
	{ name: 'Chain wear check', category: 'drivetrain', miles: 500 },
	{ name: 'Brake pad inspection', category: 'brakes', miles: 300 },
	{ name: 'Tubeless sealant refresh', category: 'tires', months: 3 },
	{ name: 'Fork lower-leg service', category: 'suspension', hours: 50 },
	{ name: 'Shock air-can service', category: 'suspension', hours: 50 },
	{ name: 'Full suspension service', category: 'suspension', hours: 200, months: 12 },
	{ name: 'Brake bleed', category: 'brakes', months: 12 },
	{ name: 'Pivot and bearing check', category: 'suspension', months: 12 }
];

/** Starter items per asset type. Types not listed start with an empty schedule. */
export const STARTER_TEMPLATES: Partial<Record<AssetType, TemplateItem[]>> = {
	car: carAndTruck,
	truck: carAndTruck,
	motorcycle,
	bicycle: mountainBike,
	'e-bike': mountainBike
};

const KM_PER_MILE = 1.609344;

/**
 * Converts a template distance in miles to a tidy kilometre figure: 5,000 mi becomes
 * 8,000 km, not 8,046.72. Only template defaults are converted; stored values never are.
 */
export function milesToTidyKm(miles: number): number {
	const km = miles * KM_PER_MILE;
	const step = km >= 10_000 ? 1000 : km >= 1000 ? 500 : 10;
	return Math.round(km / step) * step;
}

/** The reverse, for templates saved in kilometres used on a miles meter: 8,000 km → 5,000 mi. */
export function kmToTidyMiles(km: number): number {
	const miles = km / KM_PER_MILE;
	const step = miles >= 10_000 ? 1000 : miles >= 1000 ? 500 : 10;
	return Math.max(step, Math.round(miles / step) * step);
}
