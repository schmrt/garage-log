// An error whose message is safe to show the user, e.g. "That username is taken".
// Form actions catch it and display the message; any other error is a bug and shows a 500.

export class UserError extends Error {
	/** Optional form field the message belongs to, so the page can show it next to that input. */
	field: string | undefined;

	constructor(message: string, field?: string) {
		super(message);
		this.name = 'UserError';
		this.field = field;
	}
}
