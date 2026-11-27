// The kinds of assets and meters the app knows about, with display labels.
// Shared by the database schema, server logic and pages, so lists stay in sync.

export const ASSET_TYPES = [
	'car',
	'truck',
	'motorcycle',
	'bicycle',
	'e-bike',
	'atv',
	'boat',
	'trailer',
	'equipment',
	'other'
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
	car: 'Car',
	truck: 'Truck',
	motorcycle: 'Motorcycle',
	bicycle: 'Bicycle',
	'e-bike': 'E-bike',
	atv: 'ATV',
	boat: 'Boat',
	trailer: 'Trailer',
	equipment: 'Equipment',
	other: 'Other'
};

export const ASSET_STATUSES = ['active', 'archived', 'sold'] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const METER_UNITS = ['mi', 'km', 'h'] as const;
export type MeterUnit = (typeof METER_UNITS)[number];

export const METER_UNIT_LABELS: Record<MeterUnit, string> = {
	mi: 'miles',
	km: 'kilometres',
	h: 'hours'
};

/** The unit a new asset is tracked in by default: hours for boats and equipment, else distance. */
export function defaultUnitFor(type: AssetType, distanceUnit: 'mi' | 'km'): MeterUnit {
	return type === 'boat' || type === 'equipment' ? 'h' : distanceUnit;
}

/** A sensible name for an asset's first meter, e.g. "Odometer" or "Engine hours". */
export function meterNameFor(type: AssetType, unit: MeterUnit): string {
	if (unit !== 'h') return 'Odometer';
	return type === 'bicycle' || type === 'e-bike' ? 'Ride hours' : 'Engine hours';
}
