// Delivery channels behind one small interface, so new kinds (ntfy, email) can be added
// without touching the reminder logic. Two kinds so far: Discord, and a generic JSON webhook.

import { APP_NAME, APP_VERSION } from '../../app-info.ts';

/** What the reminder logic hands to a channel. Channels decide how to present it. */
export type Message = {
	/** e.g. the asset name. */
	title: string;
	/** Link to open the asset; only when BASE_URL is set. */
	url?: string;
	severity: 'overdue' | 'due_soon' | 'info';
	/** One line per item, e.g. { label: 'Oil change', text: '312 mi or 18 days left' }. */
	lines: { label: string; text: string }[];
	footer?: string;
};

export type SendResult = { ok: true } | { ok: false; error: string; permanent: boolean };

export interface Channel {
	send(message: Message): Promise<SendResult>;
}

// ---------------------------------------------------------------- Discord

const DISCORD_HOSTS = ['discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'];
const WEBHOOK_PATH = /^\/api(\/v\d+)?\/webhooks\/\d+\/[\w-]+\/?$/;

/**
 * True for a Discord webhook URL. Only Discord's own hosts are allowed, so a saved URL can
 * never make the server call some other address on the network.
 */
export function isDiscordWebhookUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			url.protocol === 'https:' &&
			DISCORD_HOSTS.includes(url.hostname) &&
			WEBHOOK_PATH.test(url.pathname) &&
			!url.username
		);
	} catch {
		return false;
	}
}

/** "…wxyz": enough to recognise a saved webhook, nothing that would let anyone use it. */
export function maskSecret(url: string): string {
	return `…${url.replace(/\/+$/, '').slice(-4)}`;
}

const COLOURS: Record<Message['severity'], number> = {
	overdue: 0xc4271c,
	due_soon: 0xa35a00,
	info: 0x5b6b80
};

/** Builds Discord's JSON body, keeping inside its size limits. Exported for tests. */
export function discordPayload(message: Message) {
	const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
	// Discord renders **bold**; strip characters that would change the formatting of user text.
	const plain = (s: string) => s.replace(/[*_~`|>]/g, '');
	const description = clip(
		message.lines.map((l) => `**${plain(l.label)}**: ${plain(l.text)}`).join('\n'),
		3500
	);
	return {
		username: APP_NAME,
		// Nothing in a reminder may ping anyone.
		allowed_mentions: { parse: [] as string[] },
		embeds: [
			{
				title: clip(plain(message.title), 200),
				...(message.url ? { url: message.url } : {}),
				description,
				color: COLOURS[message.severity],
				footer: { text: clip(message.footer ?? APP_NAME, 200) }
			}
		]
	};
}

type Fetch = typeof fetch;
type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class DiscordChannel implements Channel {
	constructor(
		private url: string,
		private http: Fetch = fetch,
		private sleep: Sleep = realSleep
	) {}

	async send(message: Message): Promise<SendResult> {
		const body = JSON.stringify(discordPayload(message));
		// A few attempts, waiting as long as Discord asks when it rate-limits us.
		for (let attempt = 1; attempt <= 3; attempt++) {
			let response: Response;
			try {
				response = await this.http(`${this.url}?wait=true`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body,
					signal: AbortSignal.timeout(10_000)
				});
			} catch (e) {
				// Network errors never include the URL here, so the webhook token is not exposed.
				const reason =
					e instanceof Error && e.name === 'TimeoutError' ? 'timed out' : 'could not connect';
				return { ok: false, error: `Discord ${reason}.`, permanent: false };
			}
			if (response.ok) return { ok: true };
			if (response.status === 429) {
				const data = (await response.json().catch(() => ({}))) as { retry_after?: number };
				const seconds = data.retry_after ?? Number(response.headers.get('retry-after') ?? 1);
				if (seconds > 60)
					return {
						ok: false,
						error: 'Discord is rate-limiting; will retry later.',
						permanent: false
					};
				await this.sleep(Math.ceil(seconds * 1000) + 100);
				continue;
			}
			// 401/403/404: the webhook was deleted or the URL is wrong; retrying will not help.
			if ([401, 403, 404].includes(response.status)) {
				return {
					ok: false,
					error: `Discord rejected the webhook (HTTP ${response.status}). Check or replace it.`,
					permanent: true
				};
			}
			return {
				ok: false,
				error: `Discord returned HTTP ${response.status}.`,
				permanent: response.status === 400
			};
		}
		return { ok: false, error: 'Discord kept rate-limiting; will retry later.', permanent: false };
	}
}

// ---------------------------------------------------------------- Generic webhook

/**
 * True for an http(s) URL without a user name or password in it. Any host is allowed, including
 * addresses on your own network (Home Assistant, Node-RED), since that is what this is for.
 */
export function isWebhookUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			(url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
		);
	} catch {
		return false;
	}
}

/** "homeassistant.local …wxyz": the host is useful to see; the path may hold a secret. */
export function maskWebhook(value: string): string {
	try {
		return `${new URL(value).host} ${maskSecret(value)}`;
	} catch {
		return maskSecret(value);
	}
}

/** The JSON a generic webhook receives. Documented in the README; exported for tests. */
export function webhookPayload(message: Message, now = new Date()) {
	return {
		app: APP_NAME,
		version: APP_VERSION,
		sentAt: now.toISOString(),
		title: message.title,
		url: message.url ?? null,
		severity: message.severity,
		items: message.lines.map((l) => ({ label: l.label, text: l.text })),
		footer: message.footer ?? null
	};
}

export class WebhookChannel implements Channel {
	constructor(
		private url: string,
		private http: Fetch = fetch,
		private sleep: Sleep = realSleep
	) {}

	async send(message: Message): Promise<SendResult> {
		const body = JSON.stringify(webhookPayload(message));
		for (let attempt = 1; attempt <= 3; attempt++) {
			let response: Response;
			try {
				response = await this.http(this.url, {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						'user-agent': `${APP_NAME}/${APP_VERSION}`
					},
					body,
					// Never follow a redirect: the saved URL is the only address we call.
					redirect: 'manual',
					signal: AbortSignal.timeout(10_000)
				});
			} catch (e) {
				const reason =
					e instanceof Error && e.name === 'TimeoutError' ? 'timed out' : 'could not connect';
				return { ok: false, error: `The webhook ${reason}.`, permanent: false };
			}
			if (response.ok) return { ok: true };
			if (response.status === 429 && attempt < 3) {
				const seconds = Number(response.headers.get('retry-after') ?? 1);
				if (!Number.isFinite(seconds) || seconds > 60)
					return {
						ok: false,
						error: 'The webhook is rate-limiting; will retry later.',
						permanent: false
					};
				await this.sleep(Math.ceil(seconds * 1000) + 100);
				continue;
			}
			// Other 4xx answers mean the request itself is wrong; trying again will not help.
			const permanent = response.status >= 400 && response.status < 500 && response.status !== 408;
			return { ok: false, error: `The webhook returned HTTP ${response.status}.`, permanent };
		}
		return {
			ok: false,
			error: 'The webhook kept rate-limiting; will retry later.',
			permanent: false
		};
	}
}

/** Turns a saved channel row into something that can send. */
export function channelFor(
	row: { type: 'discord' | 'webhook'; config: string },
	http?: Fetch,
	sleep?: Sleep
): Channel {
	const config = JSON.parse(row.config) as { url: string };
	return row.type === 'webhook'
		? new WebhookChannel(config.url, http, sleep)
		: new DiscordChannel(config.url, http, sleep);
}
