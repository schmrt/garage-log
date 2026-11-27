// Fuel economy from a list of fill-ups: pure functions, used by the Fuel tab and the API.
// Economy is only measured between two full tanks; partial fills in between add their volume.

export type VolumeUnit = 'gal_us' | 'gal_uk' | 'l';
export type DistanceUnit = 'mi' | 'km';
/** How economy is shown: miles per US or UK gallon, or litres per 100 km. */
export type EconomyUnit = 'mpg_us' | 'mpg_uk' | 'l_100km';

export const VOLUME_LABELS: Record<VolumeUnit, string> = {
	gal_us: 'gal',
	gal_uk: 'gal (UK)',
	l: 'L'
};
export const ECONOMY_LABELS: Record<EconomyUnit, string> = {
	mpg_us: 'mpg',
	mpg_uk: 'mpg (UK)',
	l_100km: 'L/100 km'
};

const LITRES: Record<VolumeUnit, number> = { gal_us: 3.785411784, gal_uk: 4.54609, l: 1 };
const KM_PER_MILE = 1.609344;

/** The economy unit that matches a user's volume preference. */
export function economyUnitFor(volumeUnit: VolumeUnit): EconomyUnit {
	return volumeUnit === 'l' ? 'l_100km' : volumeUnit === 'gal_uk' ? 'mpg_uk' : 'mpg_us';
}

export type FillUp = {
	id: string;
	date: string;
	odometer: number;
	volume: number;
	volumeUnit: VolumeUnit;
	fullTank: boolean;
	missedPrevious: boolean;
};

/**
 * Economy for a stretch of driving, converted for display only (stored values never change).
 * Null when it cannot be worked out (no distance, or an hours meter).
 */
export function economy(
	distance: number,
	distanceUnit: DistanceUnit,
	litres: number,
	unit: EconomyUnit
): number | null {
	if (distance <= 0 || litres <= 0) return null;
	const km = distanceUnit === 'km' ? distance : distance * KM_PER_MILE;
	if (unit === 'l_100km') return (litres / km) * 100;
	const miles = km / KM_PER_MILE;
	return miles / (litres / LITRES[unit === 'mpg_uk' ? 'gal_uk' : 'gal_us']);
}

export type EconomyRow = { id: string; distance: number | null; economy: number | null };

/**
 * Works out each fill-up's economy. A full fill-up measures the distance since the previous
 * full one, using all fuel put in since then (including partial fills). A fill-up marked
 * "missed the previous one" breaks the chain, since the fuel in between is unknown.
 * Rows are matched by ID; the input may be in any order.
 */
export function economyByFillUp(
	fillUps: FillUp[],
	distanceUnit: DistanceUnit,
	unit: EconomyUnit
): { rows: Map<string, EconomyRow>; average: number | null } {
	const sorted = [...fillUps].sort((a, b) =>
		a.odometer !== b.odometer ? a.odometer - b.odometer : a.date < b.date ? -1 : 1
	);
	const rows = new Map<string, EconomyRow>();
	let lastFull: FillUp | null = null;
	let litresSince = 0;
	let broken = false;
	let totalDistance = 0;
	let totalLitres = 0;
	for (const f of sorted) {
		const litres = f.volume * LITRES[f.volumeUnit];
		if (f.missedPrevious) broken = true;
		litresSince += litres;
		let row: EconomyRow = { id: f.id, distance: null, economy: null };
		if (f.fullTank) {
			if (lastFull && !broken) {
				const distance = f.odometer - lastFull.odometer;
				const value = economy(distance, distanceUnit, litresSince, unit);
				row = { id: f.id, distance, economy: value };
				if (value != null) {
					totalDistance += distance;
					totalLitres += litresSince;
				}
			}
			lastFull = f;
			litresSince = 0;
			broken = false;
		}
		rows.set(f.id, row);
	}
	return { rows, average: economy(totalDistance, distanceUnit, totalLitres, unit) };
}
