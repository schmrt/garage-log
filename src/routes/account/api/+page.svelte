<!-- API tokens: create one (shown once, with ready-to-copy examples), list them with when each
     was last used, and revoke. A token can do exactly what you can, so keep it private. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const created = $derived(form && 'created' in form ? form.created : null);
	const when = (iso: string | null) =>
		iso
			? new Intl.DateTimeFormat(data.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
					new Date(iso)
				)
			: 'never';
	let copied = $state(false);
	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
	}
</script>

<svelte:head><title>API tokens · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/account')}>‹ Account</a></p>
<h1 class="page-title">API tokens</h1>
<p class="muted">
	For scripts and Home Assistant. A token can do everything you can on the vehicles you can see, so
	treat it like a password. The API is described at
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a class="wrap" href="{data.apiBase}/openapi.json">{data.apiBase}/openapi.json</a>.
</p>

{#if created}
	<section class="panel padded created" aria-live="polite">
		<p>
			<strong>Copy your new token for "{created.name}" now.</strong> It will not be shown again.
		</p>
		<div class="token-row">
			<code class="token">{created.token}</code>
			<button class="button secondary" onclick={() => copy(created.token)}>
				{copied ? 'Copied' : 'Copy'}
			</button>
		</div>
		<p class="hint">Overdue count, for a Home Assistant REST sensor:</p>
		<pre>{`sensor:
  - platform: rest
    name: Garage overdue
    resource: ${data.apiBase}/due
    headers:
      Authorization: Bearer ${created.token}
    value_template: "{{ value_json.overdueCount }}"`}</pre>
		<p class="hint">Post a mileage reading from a script (replace ASSET_ID):</p>
		<pre>{`curl -X POST ${data.apiBase}/assets/ASSET_ID/readings \\
  -H "Authorization: Bearer ${created.token}" \\
  -H "Content-Type: application/json" \\
  -d '{"value": 48250}'`}</pre>
	</section>
{/if}

<h2 class="panel-heading">Your tokens</h2>
<section class="panel">
	{#each data.tokens as t (t.id)}
		<div class="panel-row token-item">
			<div>
				<div>{t.name}</div>
				<div class="hint">
					{t.prefix}… · created {when(t.createdAt)} · last used {when(t.lastUsedAt)}
				</div>
			</div>
			<form
				method="POST"
				action="?/revoke"
				use:enhance={({ cancel }) => {
					if (!confirm(`Revoke ${t.name}? Anything using it stops working.`)) cancel();
				}}
			>
				<input type="hidden" name="tokenId" value={t.id} />
				<button class="link-button danger-text">Revoke</button>
			</form>
		</div>
	{:else}
		<div class="panel-row muted">No tokens yet.</div>
	{/each}
</section>

<h2 class="panel-heading">New token</h2>
<section class="panel padded">
	<form
		method="POST"
		action="?/create"
		class="form"
		use:enhance={() => {
			copied = false;
			return async ({ update }) => update();
		}}
	>
		<label>
			Name
			<input name="name" maxlength="60" required placeholder="e.g. Home Assistant" />
			{#if form && 'errors' in form && form.errors?.name}
				<span class="field-error">{form.errors.name}</span>
			{/if}
		</label>
		<div class="button-row"><button class="button">Create token</button></div>
	</form>
</section>

<style>
	/* A long address must wrap rather than make the page scroll sideways on a phone. */
	.wrap {
		overflow-wrap: anywhere;
	}
	.created {
		margin-bottom: 1rem;
	}
	.token-row {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.token {
		font-family: var(--font-mono);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
		flex: 1 1 14rem;
	}
	pre {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		overflow-x: auto;
		background: var(--page);
		padding: 0.75rem;
		border-radius: 8px;
		margin: 0 0 0.75rem;
	}
	.token-item {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
	}
</style>
