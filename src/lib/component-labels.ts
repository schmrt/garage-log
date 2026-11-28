// Display names for component types, shared by pages (kept out of src/lib/server so the
// browser code can import it).

export const COMPONENT_TYPE_LABELS = {
	tires: 'Tires',
	wheelset: 'Wheelset',
	chain: 'Chain',
	battery: 'Battery',
	brake_pads: 'Brake pads',
	fork: 'Fork',
	shock: 'Shock',
	other: 'Other'
} as const;
