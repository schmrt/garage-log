<!-- Reminder settings for this vehicle: where they go and which kinds are on.
     Individual schedule items can also be muted from their own page. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const r = $derived(data.route);
	const target = $derived(!r.enabled ? 'off' : (r.channelId ?? 'default'));
	const defaultName = $derived(data.channels.find((c) => c.isDefault)?.name);
	const toggles = [
		['dueSoon', 'When an item becomes due soon'],
		['overdue', 'When an item becomes overdue'],
		['overdueRepeat', 'Every 7 days while still overdue'],
		['staleMeter', 'Nudge when mileage has not been updated for 30 days'],
		['weeklyDigest', 'Weekly digest on Mondays']
	] as const;
</script>

<svelte:head><title>Reminders · {data.asset.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Reminders</h1>

{#if data.channels.length === 0}
	<section class="panel padded">
		<p>You have no notification channels yet.</p>
		<a class="button" href={resolve('/account/notifications')}>Add a Discord channel</a>
	</section>
{:else}
	{#if form && 'done' in form && form.done}<p class="muted" role="status">{form.done}</p>{/if}
	{#if form && 'message' in form && form.message}<p class="form-message">{form.message}</p>{/if}
	{#if !r.saved && data.role !== 'owner'}
		<p class="hint">
			This vehicle is shared with you, so its reminders are off until you switch them on.
		</p>
	{/if}
	<form
		method="POST"
		class="form"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<section class="panel padded form">
			<label>
				Send reminders for {data.asset.name} to
				<select name="target" value={target}>
					<option value="default">
						My default channel{defaultName ? ` (${defaultName})` : ''}
					</option>
					{#each data.channels as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
					<option value="off">Nowhere (off)</option>
				</select>
			</label>
			{#each toggles as [name, label] (name)}
				<label class="check">
					<input type="checkbox" {name} checked={r[name]} />
					{label}
				</label>
			{/each}
		</section>
		<div class="button-row"><button class="button">Save</button></div>
	</form>
	<p class="hint">
		Archived and sold vehicles never send reminders. To silence one item, open it on the
		<a href={resolve('/assets/[id]/schedule', { id: data.asset.id })}>Schedule</a> tab and mute it.
	</p>
{/if}

<style>
	.form .check {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: var(--tap);
		color: var(--text);
		font-size: 1rem;
	}
	.check input {
		width: 1.2rem;
		height: 1.2rem;
		flex-shrink: 0;
	}
</style>
