// Lists used by maintenance schedules and service records, with display labels.
// Shared by the database schema, server logic and pages.

export const SCHEDULE_CATEGORIES = [
	'engine',
	'fluids',
	'filters',
	'brakes',
	'tires',
	'drivetrain',
	'suspension',
	'electrical',
	'body',
	'paperwork',
	'other'
] as const;
export type ScheduleCategory = (typeof SCHEDULE_CATEGORIES)[number];

export const SCHEDULE_CATEGORY_LABELS: Record<ScheduleCategory, string> = {
	engine: 'Engine',
	fluids: 'Fluids',
	filters: 'Filters',
	brakes: 'Brakes',
	tires: 'Tyres and wheels',
	drivetrain: 'Drivetrain',
	suspension: 'Suspension',
	electrical: 'Electrical',
	body: 'Body and interior',
	paperwork: 'Registration and paperwork',
	other: 'Other'
};

export const TIME_UNITS = ['days', 'months'] as const;
export type TimeUnit = (typeof TIME_UNITS)[number];

export const SCHEDULE_EVENT_KINDS = ['skip', 'snooze'] as const;

/** Every service line item has a type, so costs can separate upkeep from repairs and upgrades. */
export const SERVICE_TYPES = ['service', 'repair', 'upgrade'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
	service: 'Service',
	repair: 'Repair',
	upgrade: 'Upgrade'
};

/** Built-in expense categories. Users can add their own names on top of these. */
export const DEFAULT_EXPENSE_CATEGORIES = [
	'Maintenance',
	'Repair',
	'Fuel',
	'Insurance',
	'Registration and tax',
	'Parts and upgrades',
	'Other'
] as const;

/** The category a service cost goes under by default, from the kind of work done. */
export const CATEGORY_FOR_TYPE: Record<ServiceType, string> = {
	service: 'Maintenance',
	repair: 'Repair',
	upgrade: 'Parts and upgrades'
};
