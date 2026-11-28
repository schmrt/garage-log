// Starter groups and labels for an asset's Specs tab, per asset type, stored as plain data.
// Values are always blank: the app never supplies spec values, the user enters them all.

import type { AssetType } from '../asset-types.ts';

export type SpecStarter = { group: string; labels: string[] }[];

const car: SpecStarter = [
	{
		group: 'Fluids and capacities',
		labels: ['Engine oil', 'Coolant', 'Transmission fluid', 'Brake fluid', 'Fuel tank']
	},
	{ group: 'Torque values', labels: ['Lug nuts', 'Oil drain plug'] },
	{
		group: 'Tires and pressures',
		labels: ['Tire size', 'Front pressure', 'Rear pressure', 'Spare']
	},
	{
		group: 'Filters and part numbers',
		labels: ['Oil filter', 'Engine air filter', 'Cabin air filter', 'Spark plugs']
	},
	{
		group: 'Bulbs and wipers',
		labels: ['Headlight bulb', 'Wiper blade (driver)', 'Wiper blade (passenger)']
	},
	{ group: 'Battery', labels: ['Battery size'] }
];

const motorcycle: SpecStarter = [
	{ group: 'Fluids and capacities', labels: ['Engine oil', 'Coolant', 'Brake fluid', 'Fuel tank'] },
	{ group: 'Torque values', labels: ['Axle nut', 'Oil drain plug'] },
	{
		group: 'Tires and pressures',
		labels: ['Front tire', 'Rear tire', 'Front pressure', 'Rear pressure']
	},
	{ group: 'Filters and part numbers', labels: ['Oil filter', 'Air filter', 'Spark plugs'] },
	{
		group: 'Chain and sprockets',
		labels: ['Chain', 'Front sprocket', 'Rear sprocket', 'Chain slack']
	},
	{ group: 'Battery', labels: ['Battery size'] }
];

const bike: SpecStarter = [
	{
		group: 'Bike setup',
		labels: ['Fork pressure', 'Fork rebound', 'Shock pressure', 'Shock rebound', 'Sag']
	},
	{
		group: 'Tires and pressures',
		labels: ['Front tire', 'Rear tire', 'Front pressure', 'Rear pressure']
	},
	{ group: 'Drivetrain', labels: ['Chain', 'Cassette', 'Chainring'] },
	{ group: 'Brakes', labels: ['Brake pads', 'Rotor size', 'Brake fluid'] },
	{ group: 'Torque values', labels: ['Stem', 'Handlebar clamp', 'Seat post clamp'] }
];

const generic: SpecStarter = [
	{ group: 'Fluids and capacities', labels: ['Engine oil', 'Fuel tank'] },
	{ group: 'Filters and part numbers', labels: ['Oil filter', 'Air filter', 'Spark plug'] },
	{ group: 'Tires and pressures', labels: ['Tire size', 'Pressure'] }
];

/** Starter groups per asset type; types not listed get the generic set. */
export const SPEC_STARTERS: Partial<Record<AssetType, SpecStarter>> = {
	car,
	truck: car,
	motorcycle,
	atv: motorcycle,
	bicycle: bike,
	'e-bike': bike
};

export function specStarterFor(type: AssetType): SpecStarter {
	return SPEC_STARTERS[type] ?? generic;
}
