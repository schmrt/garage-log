// Labels for recurring-expense frequencies, shared by pages and the server module.
// Kept outside src/lib/server so browser code can import it.

export const FREQUENCY_LABELS = {
	weekly: 'Every week',
	monthly: 'Every month',
	quarterly: 'Every 3 months',
	yearly: 'Every year'
} as const;
