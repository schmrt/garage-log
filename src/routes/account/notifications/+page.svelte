<!-- Notification channels: each Discord or generic webhook, shown only masked,
     with Send test, Make default and Delete; then the recent delivery log. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorFor = (name: string) => (form && 'errors' in form ? form.errors?.[name] : undefined);
	const KIND: Record<string, string> = {
		due_soon: 'Due soon',
		overdue: 'Overdue',
		overdue_repeat: 'Still overdue',
		stale_meter: 'Update mileage',
		digest: 'Weekly digest',
		test: 'Test'
	};
	const when = (iso: string) =>
		new Intl.DateTimeFormat(data.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
			new Date(iso)
		);
	let busy = $state<string | null>(null);
	// svelte-ignore state_referenced_locally
	let channelType = $state(
		form && 'values' in form && form.values?.type === 'webhook' ? 'webhook' : 'discord'
	);
</script>

<svelte:head><title>Notifications · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/account')}>‹ Account</a></p>
<h1 class="page-title">Notifications</h1>
<p class="muted">
	Reminders go to Discord, or as JSON to any web address (a generic webhook, for Home Assistant,
	Node-RED or your own script). The check runs daily at {data.notifyTime} ({data.timeZone}), and
	again whenever mileage or a service is saved.
</p>

{#if form && 'done' in form && form.done}<p class="muted" role="status">{form.done}</p>{/if}
{#if form && 'testError' in form && form.testError}<p class="form-message" role="alert">
		{form.testError}
	</p>{/if}

<h2 class="panel-heading">Channels</h2>
<section class="panel">
	{#each data.channels as c (c.id)}
		<div class="panel-row channel">
			<div>
				<div>
					{c.name}{#if c.isDefault}<span class="muted">&nbsp;· default</span>{/if}
				</div>
				<div class="hint">{c.type === 'webhook' ? 'Webhook' : 'Discord webhook'} {c.masked}</div>
			</div>
			<div class="button-row">
				<form
					method="POST"
					action="?/test"
					use:enhance={() => {
						busy = c.id;
						return async ({ update }) => {
							await update();
							busy = null;
						};
					}}
				>
					<input type="hidden" name="channelId" value={c.id} />
					<button class="button secondary" disabled={busy === c.id}>
						{busy === c.id ? 'Sending…' : 'Send test'}
					</button>
				</form>
				{#if !c.isDefault}
					<form method="POST" action="?/makeDefault" use:enhance>
						<input type="hidden" name="channelId" value={c.id} />
						<button class="link-button">Make default</button>
					</form>
				{/if}
				<form
					method="POST"
					action="?/delete"
					use:enhance={({ cancel }) => {
						if (!confirm(`Delete ${c.name}? Its delivery log goes too.`)) cancel();
					}}
				>
					<input type="hidden" name="channelId" value={c.id} />
					<button class="link-button danger-text">Delete</button>
				</form>
			</div>
		</div>
	{:else}
		<div class="panel-row muted">No channels yet. Add one below to get reminders.</div>
	{/each}
</section>

<h2 class="panel-heading">Add a channel</h2>
<section class="panel padded">
	<form method="POST" action="?/add" class="form" use:enhance>
		<label>
			Type
			<select name="type" bind:value={channelType}>
				<option value="discord">Discord</option>
				<option value="webhook">Generic webhook (JSON)</option>
			</select>
		</label>
		<label>
			Name
			<input
				name="name"
				maxlength="60"
				required
				placeholder="e.g. Garage"
				value={form && 'values' in form ? (form.values?.name ?? '') : ''}
			/>
			{#if errorFor('name')}<span class="field-error">{errorFor('name')}</span>{/if}
		</label>
		<label>
			Webhook URL
			<input
				name="url"
				type="url"
				required
				autocomplete="off"
				spellcheck="false"
				placeholder={channelType === 'discord'
					? 'https://discord.com/api/webhooks/…'
					: 'http://homeassistant.local:8123/api/webhook/…'}
			/>
			{#if errorFor('url')}<span class="field-error">{errorFor('url')}</span>{/if}
		</label>
		{#if channelType === 'discord'}
			<p class="hint">
				In Discord: Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. The
				URL works like a password; after saving, only its last few characters are shown.
			</p>
		{:else}
			<p class="hint">
				Each reminder is sent as a JSON POST with the title, severity ("overdue", "due_soon" or
				"info"), a link when BASE_URL is set, and one entry per item. The README shows an example.
				Treat the URL as a secret; after saving, only its host and last few characters are shown.
			</p>
		{/if}
		<div class="button-row"><button class="button">Add channel</button></div>
	</form>
</section>
{#if !data.hasBaseUrl}
	<p class="hint">
		Set BASE_URL in the server's .env file to include a link to the vehicle in each message.
	</p>
{/if}

<h2 class="panel-heading">Recent deliveries</h2>
<section class="panel">
	{#each data.deliveries as d (d.id)}
		<div class="panel-row delivery">
			<div class="main">
				<div class="summary">{d.summary}</div>
				<div class="hint">
					{KIND[d.kind] ?? d.kind} · {d.channelName} · {when(d.updatedAt)}
					{#if d.status === 'failed'}<br /><span class="status-overdue">Failed</span> after {d.attempts}
						{d.attempts === 1 ? 'try' : 'tries'}: {d.error}{/if}
				</div>
			</div>
			<span
				class={d.status === 'sent'
					? 'status-ok'
					: d.status === 'failed'
						? 'status-overdue'
						: 'muted'}
			>
				{d.status === 'sent' ? 'Sent' : d.status === 'failed' ? 'Failed' : 'Sending'}
			</span>
		</div>
	{:else}
		<div class="panel-row muted">Nothing sent yet.</div>
	{/each}
</section>
<p class="hint">Failed reminders are retried at the next check, up to 5 times.</p>

<style>
	.channel {
		flex-wrap: wrap;
	}
	.hint + h2 {
		margin-top: 1.5rem;
	}
	.danger-text {
		color: var(--status-overdue);
	}
	.delivery {
		align-items: flex-start;
	}
	.main {
		min-width: 0;
	}
	.summary {
		overflow-wrap: anywhere;
	}
</style>
