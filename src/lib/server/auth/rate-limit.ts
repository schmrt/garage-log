// Slows down password guessing: after too many failed logins, further attempts are refused
// for a while. Kept in memory, which is fine for one server process; a restart clears it.

const WINDOW_MS = 15 * 60 * 1000;
/** Failures allowed for one username from one address within the window. */
const MAX_PER_ACCOUNT = 5;
/** Failures allowed from one address across all usernames within the window. */
const MAX_PER_ADDRESS = 20;

export class LoginRateLimiter {
	private failures = new Map<string, number[]>();

	constructor(private now: () => number = Date.now) {}

	/** Minutes until another attempt is allowed, or 0 when the attempt may go ahead. */
	minutesUntilAllowed(address: string, username: string): number {
		const waits = [
			this.wait(`a:${address}|${username.toLowerCase()}`, MAX_PER_ACCOUNT),
			this.wait(`a:${address}`, MAX_PER_ADDRESS)
		];
		return Math.ceil(Math.max(...waits) / 60_000);
	}

	recordFailure(address: string, username: string): void {
		const time = this.now();
		for (const key of [`a:${address}|${username.toLowerCase()}`, `a:${address}`]) {
			const list = this.recent(key);
			list.push(time);
			this.failures.set(key, list);
		}
	}

	/** A successful login clears that account's failures from that address. */
	recordSuccess(address: string, username: string): void {
		this.failures.delete(`a:${address}|${username.toLowerCase()}`);
	}

	private wait(key: string, max: number): number {
		const list = this.recent(key);
		if (list.length < max) return 0;
		// Blocked until the oldest failure that counts falls out of the window.
		return list[list.length - max] + WINDOW_MS - this.now();
	}

	private recent(key: string): number[] {
		const cutoff = this.now() - WINDOW_MS;
		const list = (this.failures.get(key) ?? []).filter((time) => time > cutoff);
		if (list.length === 0) this.failures.delete(key);
		return list;
	}
}

/** The one limiter the login page uses. */
export const loginRateLimiter = new LoginRateLimiter();
