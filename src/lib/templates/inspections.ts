// Built-in inspection checklists per asset type, stored as plain data like the maintenance
// templates. Users can add their own under Account → My templates.

import type { AssetType } from '../asset-types.ts';

export type InspectionStarter = { name: string; items: string[] };

const car: InspectionStarter[] = [
	{
		name: 'Pre-trip check',
		items: [
			'Tire pressures and tread',
			'Engine oil level',
			'Coolant level',
			'Washer fluid',
			'Lights and indicators',
			'Wipers',
			'Brakes feel normal',
			'No warning lights',
			'Spare tire and jack'
		]
	}
];

const motorcycle: InspectionStarter[] = [
	{
		name: 'Pre-ride check',
		items: [
			'Tires: pressure, tread, damage',
			'Controls: levers, cables, throttle',
			'Lights and horn',
			'Oil level',
			'Chain tension and lube',
			'Brakes: pads and fluid',
			'Stand and fasteners'
		]
	}
];

const bike: InspectionStarter[] = [
	{
		name: 'Pre-ride check',
		items: [
			'Tire pressure',
			'Wheels tight (axles or quick releases)',
			'Brakes bite and pads',
			'Chain clean and lubed',
			'Shifting',
			'Suspension pressures and sag',
			'Headset and bolts tight'
		]
	}
];

const generic: InspectionStarter[] = [
	{
		name: 'General check',
		items: ['Fluid levels', 'Tires or tracks', 'Lights', 'Leaks', 'Fasteners and guards']
	}
];

export const INSPECTION_STARTERS: Partial<Record<AssetType, InspectionStarter[]>> = {
	car,
	truck: car,
	motorcycle,
	atv: motorcycle,
	bicycle: bike,
	'e-bike': bike
};

export function inspectionStartersFor(type: AssetType): InspectionStarter[] {
	return INSPECTION_STARTERS[type] ?? generic;
}
